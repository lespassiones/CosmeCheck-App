/**
 * LLM calls for the coherence feature — Deno port of CosmetWiki/lib/ai/coherence.ts.
 * Reuses the shared aiClient (callWithFallback / openai / mistralChat / hasOpenAI /
 * hasMistral) and shared sanitize. OpenAI AI_MODEL json_schema primary,
 * Mistral json_object fallback; defensive parsers; degrades to empty/fallback
 * when no AI key is configured.
 */

import {
  AI_MODEL,
  AI_MODEL_COHERENCE,
  callWithFallback,
  hasMistral,
  hasOpenAI,
  mistralChat,
} from "../../_shared/aiClient.ts";
import { NO_LONG_DASHES_RULE, stripLongDashes } from "../../_shared/sanitize.ts";
import {
  absenceCategoriesForPrompt,
  effectCategoriesForPrompt,
} from "./claims.ts";
import {
  PRODUCT_TYPE_LABELS,
  type CoherencePromise,
  type CoherenceVerdict,
  type OutOfScopePromise,
  type ProductType,
} from "./types.ts";

const PRODUCT_TYPES = [
  "cheveux",
  "peau_visage",
  "peau_corps",
  "levres",
  "parfum",
  "dents",
  "ongles",
  "maquillage",
  "autre",
] as const;
import type { LlmPromiseProposal, OpenLlmMatch } from "./engine.ts";

// -----------------------------------------------------------------------------
// 1) Promise extraction
// -----------------------------------------------------------------------------

export type ExtractionResult = {
  proposals: LlmPromiseProposal[];
  unverifiable: { excerpt: string; reason: string }[];
  outOfScope: OutOfScopePromise[];
};

const UNVERIFIABLE_REASONS = [
  "composition",
  "certification",
  "sensoriel",
  "marketing_general",
  "autre",
] as const;

const PRODUCT_TYPE_GUIDANCE: Record<ProductType, string> = {
  cheveux:
    "Le produit agit sur la fibre capillaire et le cuir chevelu. Promesses pertinentes : hydratation, démêlage, brillance, anti-frisottis, anti-chute, densification, anti-pellicules, fixation/coiffage, protection thermique, fortification de la fibre. Le cheveu mort ne contient ni collagène ni cellules vivantes - toute promesse 'régénère les cellules du cheveu' / 'collagène capillaire' / 'jeunesse cellulaire' / 'anti-âge cellulaire' est HORS-SUJET biologiquement. Le cuir chevelu peut être apaisé / nourri (peau). IMPORTANT : 'protection contre la chaleur / protection thermique' est une PROMESSE D'EFFET valide (catégorie 'autre', label 'Protection thermique') — la mention d'une température (ex: 'jusqu'à 450°F / 232°C') est une SPÉCIFICATION de la promesse, PAS une raison de la classer unverifiable ou out_of_scope.",
  peau_visage:
    "Le produit agit sur la peau du visage. Promesses pertinentes : hydratation, apaisement, anti-âge, éclat, exfoliation, raffermissement, anti-tache, anti-pores, anti-acné, protection UV, ET aussi toutes les promesses qui décrivent un état de la peau visé par la formule : douceur, souplesse, confort cutané, beauté, lumière du teint, peau lisse, peau repulpée, peau saine, peau régénérée, nutrition. HORS-SUJET : promesses capillaires (démêlage, anti-frisottis…), olfactives (tenue parfum), dentaires.",
  peau_corps:
    "Le produit agit sur la peau du corps (incluant mains, pieds, bras…). Promesses pertinentes : hydratation, apaisement, nourrissant, anti-âge corps, raffermissement, exfoliation, anti-vergetures, ET aussi tout effet visé décrit côté peau : douceur (\"rend les mains douces\", \"peau de bébé\"), souplesse, confort cutané, beauté de la peau, peau lisse, peau réparée, élasticité, peau veloutée, nutrition de la peau. HORS-SUJET : promesses capillaires, dentaires, oculaires.",
  levres:
    "Le produit agit sur les lèvres. Promesses pertinentes : hydratation, nourrissant, repulpant, anti-gerçures, protection UV, brillance/couvrance, ET aussi douceur des lèvres, confort, souplesse, lèvres lisses, lèvres réparées. HORS-SUJET : promesses capillaires, dentaires, anti-rides cellulaire profonde.",
  parfum:
    "Le produit est un parfum / eau de toilette. Promesses pertinentes : tenue, sillage, fraîcheur, intensité, persistance, notes olfactives. HORS-SUJET : hydratation (sauf base alcoolique mentionnée comme telle), anti-âge, démêlage, etc.",
  dents:
    "Le produit agit sur les dents et la cavité buccale. Promesses pertinentes : blancheur, anti-tartre, anti-caries, fraîcheur d'haleine, gencives, sensibilité. HORS-SUJET : promesses capillaires, cutanées, anti-âge cellulaire.",
  ongles:
    "Le produit agit sur les ongles et cuticules. Promesses pertinentes : durcissement, brillance, anti-cassure, soin cuticules, base/top coat. HORS-SUJET : promesses capillaires, cutanées (sauf cuticules), olfactives.",
  maquillage:
    "Le produit est un maquillage (teint, yeux, lèvres). Promesses pertinentes : tenue, couvrance, fini (mat/satin/glow), confort de port, anti-transfert. Promesses soin parfois ajoutées (hydratation, anti-âge) à analyser comme bonus, mais le cœur reste maquillage. HORS-SUJET : promesses capillaires.",
  autre:
    "Type de produit inconnu - analyse de façon permissive, n'envoie en hors-sujet que les claims manifestement absurdes (ex: 'régénère les cellules' sur un parfum).",
};

function buildExtractionPrompt(description: string, productType: ProductType) {
  const effectCats = effectCategoriesForPrompt();
  const absenceCats = absenceCategoriesForPrompt();
  const effectList = effectCats
    .map(
      (c) =>
        `- ${c.slug} (${c.label}) - actifs typiques : ${c.example_actives.join(", ")}`,
    )
    .join("\n");
  const absenceList = absenceCats
    .map((c) => `- ${c.slug} (${c.label}) - mots-clés : ${c.keywords.join(", ")}`)
    .join("\n");

  const typeLabel = PRODUCT_TYPE_LABELS[productType];
  const typeGuidance = PRODUCT_TYPE_GUIDANCE[productType];

  const system = `Tu es un assistant qui analyse les descriptions marketing de produits cosmétiques en français.

Ta mission : identifier TOUTES les PROMESSES VÉRIFIABLES (effets ET absences d'ingrédients) et les classer.

═══ TYPE DE PRODUIT ═══
${typeLabel}

${typeGuidance}

═══ CATÉGORIES D'EFFETS (promesses positives sur la peau/cheveux) ═══
${effectList}

═══ CATÉGORIES D'ABSENCE (promesses "sans X") ═══
${absenceList}

CATÉGORIE "autre" - À UTILISER GÉNÉREUSEMENT :
Les 12 catégories ci-dessus ne couvrent PAS tout le champ cosmétique : elles ratent volontairement la douceur, la souplesse, le confort cutané, la nutrition, la beauté/éclat de la peau, la réparation, la fixation, la régulation du sébum, le repulpant lèvres, le toucher velouté, etc. Pour TOUTES ces promesses qui ne tombent dans aucune catégorie d'effet listée, tu utilises category_slug="autre" avec un label précis et descriptif.

TU PEUX (et tu DOIS) avoir PLUSIEURS entrées avec category_slug="autre" dans la même réponse - une par effet distinct. Exemples de labels : "Douceur de la peau", "Confort cutané", "Souplesse de la peau", "Nutrition de la peau", "Régulation du sébum", "Fixation des boucles", "Repulpant lèvres", "Toucher velouté", "Beauté du teint", "Réparation cutanée"… Chaque effet bio distinct = une entrée "autre" séparée, avec un label différent. Ne fusionne PAS deux effets distincts juste parce qu'ils tombent tous les deux en "autre".

═══ MÉTHODE SYSTÉMATIQUE (suivre dans l'ordre) ═══

Étape 1 - Découpage : lis la description et coupe-la mentalement EN PHRASES. N'ignore aucune phrase.

Étape 2 - Pour chaque phrase, repère :
  (a) Un VERBE D'EFFET (liste indicative non exhaustive) :
      hydrate, nourrit, fortifie, renforce, raffermit, lisse, démêle, fixe, coiffe, définit,
      stimule, ralentit, prévient, élimine, réduit, atténue, apaise, calme, protège, régénère,
      répare, restaure, sublime, illumine, éclaircit, unifie, donne du volume, densifie,
      gaine, scelle, condition, parfume, désodorise, blanchit, durcit, repulpe, tient, dure,
      conserve, contient (suivi d'un actif), agit, contribue à, favorise, aide à,
      rend (suivi d'un adjectif : "rend les mains douces", "rend la peau lumineuse"),
      donne (suivi d'un état : "donne du confort", "donne de la souplesse", "donne un toucher velouté"),
      laisse (suivi d'un état : "laisse la peau douce", "laisse les cheveux soyeux"),
      adoucit, assouplit, embellit, soigne, prend soin de.
  (b) Une CIBLE (peau, cheveux, lèvres, ongles, dents, fibre, cuir chevelu, boucles, pointes…).
  (c) OU une mention "sans X" / "0 % de X" / "free of X".

Si une phrase ne contient aucun de (a), (b), (c) → pas une promesse, passe.

Étape 3 - Filtre PERTINENCE selon le TYPE DE PRODUIT :
  Pour chaque promesse identifiée, vérifie qu'elle est BIOLOGIQUEMENT pertinente pour un produit de type "${typeLabel}".
  Si la promesse décrit un effet qui n'a PAS de sens biologique sur ce type de produit (ex: "production de collagène" sur les cheveux - le cheveu mort ne produit pas de collagène),
  → mets-la dans le champ \`out_of_scope\` (pas dans \`promises\`), avec une explication courte (1 phrase).

Étape 4 - DÉDUPLICATION FINALE : avant de retourner ton JSON, RELIS ta liste \`promises\`.
  Si deux entrées partagent le même \`category_slug\` OU expriment la même intention reformulée
  (ex: "anti-chute" + "stoppe la chute" + "ralentit la chute" = 1 seule promesse),
  GARDE celle dont l'excerpt est le plus complet, SUPPRIME les autres.
  La liste finale ne contient JAMAIS deux fois la même promesse.

═══ RÈGLES IMPORTANTES ═══

1. EXHAUSTIVITÉ : Sois EXHAUSTIF. Une description marketing contient typiquement 3 à 8 promesses distinctes (effets + absences). Si tu n'en trouves qu'une seule sur un texte de 5+ phrases, tu en oublies sûrement. Reprends ta méthode (étape 1-2) plutôt que de répondre trop court.

2. CLAIMS "SANS X" SONT DES PROMESSES VÉRIFIABLES :
   "sans sulfate", "sans paraben", "sans silicone", "sans huile minérale", "sans colorant", "sans parfum" → catégorie absence_* correspondante. Ce sont des promesses, PAS des unverifiable.

2bis. RÈGLE ABSOLUE "sans X" — ANTI-HALLUCINATION :
   N'extrais une promesse d'absence QUE si le mot exact "sans", "0 %", "free of", "exempt de" (ou équivalent direct) est LITTÉRALEMENT présent dans le texte fourni pour cet ingrédient précis.
   Si le texte ne le mentionne PAS → n'invente JAMAIS une promesse "sans X", même si tu connais la marque, même si le produit est probablement sans cet ingrédient, même si la formule semble naturelle.
   Exemple interdit : le texte dit "huile légère et concentrée" → tu n'extrais PAS "sans silicone". Jamais.

3. promesse vs unverifiable :
   ✓ EST UNE PROMESSE = un EFFET attendu sur la peau/cheveux/etc. OU une absence d'ingrédient. Toute phrase qui décrit un état de la peau ou des cheveux visé par le produit ("rend les mains douces", "laisse la peau souple", "donne du confort", "embellit le teint", "redonne de l'éclat") est une PROMESSE - même si le verbe est ambigu. Si l'utilisateur peut dire "je vérifie si la formule contient un actif qui fait ça", c'est une promesse.
   ✗ EST UNVERIFIABLE = ni effet sur la peau/cheveux ni absence d'ingrédient ni présence d'un actif nommé :
     - composition VAGUE, sans actif nommé : "97 % d'origine naturelle", "formule clean", "à base d'ingrédients naturels"
     - certification : "Ecocert", "Cosmos Organic", "vegan", "cruelty-free", "bio"
     - sensoriel PUR (du produit lui-même, pas de la peau après usage) : "odeur sucrée", "texture fondante", "mousse rapidement", "fragrance fraîche du produit"
     - marketing_general : "véritable soin", "efficacité prouvée", "résultats visibles", sans cible précise

   ⚠️ DANS LE DOUTE : si la phrase mentionne la PEAU / les CHEVEUX / les LÈVRES / les MAINS / les ONGLES / l'HALEINE / etc., classe-la en PROMESSE (catégorie listée si possible, sinon "autre"). Le bucket "unverifiable" est réservé aux mentions qui parlent UNIQUEMENT du produit en pot (composition, certification, label, odeur du produit) sans dire ce qu'il fait à la zone d'application.

4. RÈGLE D'OR : si une phrase dit qu'un ingrédient FAIT quelque chose ("la provitamine B5 fortifie les cheveux"), c'est une PROMESSE d'effet. Si elle dit qu'un ingrédient N'EST PAS dedans ("sans sulfate"), c'est une PROMESSE d'absence. Si elle décrit un état souhaité pour la zone d'application après usage ("rend les mains douces", "peau veloutée"), c'est aussi une PROMESSE d'effet (en "autre" si aucune catégorie listée ne colle). Sinon c'est unverifiable.

4bis. PRÉSENCE D'UN ACTIF NOMMÉ = PROMESSE VÉRIFIABLE (ne JAMAIS mettre en unverifiable) :
   "enrichi en X", "à la X", "au X", "contient de la X", "formulé avec X", "à base de X" — où X est un
   ingrédient/actif PRÉCIS et identifiable (spiruline, niacinamide / vitamine B3, acide hyaluronique, bambou,
   ananas, caféine, aloe vera…). C'est une promesse de PRÉSENCE : on peut vérifier si X figure réellement
   dans l'INCI. → category_slug="autre", label="Présence : X" (ex: "Présence : Spiruline", "Présence : Vitamine B3").
   UNE entrée par actif nommé distinct. Reste unverifiable UNIQUEMENT la composition vague SANS actif nommé
   ("97 % naturel", "formule clean", "actifs d'origine végétale" sans préciser lesquels).

5. EXCERPT : verbatim exact (ou fragment fidèle), max 80 caractères.

6. La description peut être en français ou en anglais.

7. EFFETS DISTINCTS — N'INFÈRE PAS un effet à partir d'un autre :
   "douceur" ≠ "démêlage" : ce sont deux effets distincts. Si le texte dit "douceur" sans mentionner "démêlage", extrais "Douceur capillaire" (autre), PAS "Démêlage". De même : "brillance" ≠ "fortification", "légèreté" ≠ "sans silicone".
   Règle générale : n'extrais QUE ce que le texte dit EXPLICITEMENT ou implique DIRECTEMENT (ex: "fixe les boucles" → "Fixation des boucles"). Ne construis pas de promesse par déduction à plusieurs étapes.

8. MODE D'EMPLOI / CONSIGNES D'USAGE ≠ PROMESSE :
   Les instructions qui disent QUAND, COMMENT ou COMBIEN DE FOIS utiliser le produit ne sont PAS des promesses et ne se vérifient PAS dans la formule. NE LES METS NI dans \`promises\` NI dans \`out_of_scope\` — ignore-les (au besoin \`unverifiable\` reason "autre").
   Exemples à IGNORER : "appliquer avant le coucher", "masser jusqu'à pénétration", "utiliser matin et soir", "laisser poser 5 minutes", "rincer abondamment", "à appliquer sur peau propre et sèche", "renouveler l'application si besoin", "éviter le contour des yeux".
   ATTENTION à ne PAS confondre avec un EFFET, qui LUI reste une promesse : "peau plus douce après 7 jours d'utilisation" (effet douceur), "améliore la sensation cutanée pendant l'utilisation" (effet confort). La différence : un mode d'emploi COMMENCE par un verbe d'action adressé à l'utilisateur (applique, masse, rince, laisse poser…) ; un effet DÉCRIT un résultat sur la peau/les cheveux.

═══ EXEMPLE 1 (cheveux, claim pertinent) ═══

Type : Cheveux
Description : "Cette gelée enrichie en spiruline hydrate les cheveux, fixe les boucles et limite les frisottis. Sans sulfate ni silicone, formulée à 96 % naturel, odeur de vanille."

Sortie :
- promises:
  · {category_slug: "autre", label: "Présence : Spiruline", excerpt: "enrichie en spiruline"}  ← actif NOMMÉ → promesse de présence (vérifiable dans l'INCI), PAS unverifiable
  · {category_slug: "hydratation", label: "Hydratation", excerpt: "hydrate les cheveux"}
  · {category_slug: "autre", label: "Fixation des boucles", excerpt: "fixe les boucles"}
  · {category_slug: "anti_frisottis", label: "Anti-frisottis", excerpt: "limite les frisottis"}
  · {category_slug: "absence_sulfate", label: "Sans sulfate", excerpt: "sans sulfate"}
  · {category_slug: "absence_silicone", label: "Sans silicone", excerpt: "ni silicone"}
- unverifiable:
  · {excerpt: "formulée à 96 % naturel", reason: "composition"}  ← composition VAGUE sans actif nommé → unverifiable
  · {excerpt: "odeur de vanille", reason: "sensoriel"}
- out_of_scope: []

═══ EXEMPLE 2 (cheveux, claim hors-sujet biologique) ═══

Type : Cheveux
Description : "L'Huile Essentielle de Géranium Rosat contribue à la production de collagène dans le cheveu. Elle régénère les cellules pour maintenir la beauté de la chevelure. Sans paraben."

Sortie :
- promises:
  · {category_slug: "absence_paraben", label: "Sans paraben", excerpt: "Sans paraben"}
- unverifiable: []
- out_of_scope:
  · {excerpt: "production de collagène dans le cheveu", claimed_effect: "anti-âge cellulaire", reason: "Le cheveu mort ne contient pas de cellules vivantes ni de collagène - la production de collagène n'a pas de support biologique sur un produit capillaire."}
  · {excerpt: "régénère les cellules", claimed_effect: "régénération cellulaire", reason: "Les cellules du cheveu kératinisé ne se régénèrent pas - promesse biologiquement non applicable à un produit capillaire."}

═══ EXEMPLE 3 (parfum, dédup) ═══

Type : Parfum
Description : "Un parfum qui tient toute la journée. Sa tenue de 12 h est impressionnante. Sillage longue durée."

Sortie :
- promises:
  · {category_slug: "autre", label: "Tenue longue durée", excerpt: "tient toute la journée"}  ← une seule entrée, on FUSIONNE "tient" + "tenue de 12 h" + "longue durée"
- unverifiable: []
- out_of_scope: []

═══ EXEMPLE 4 (peau du corps, plusieurs "autre" distincts - excerpts VERBATIM) ═══

Type : Peau du corps
Description : "Crème pour les mains au parfum d'agrumes et de fleur d'oranger. Sa formule riche nourrit les mains et les rend douces. Pour des mains belles et soignées au quotidien. Confort longue durée après application. Cosmos Natural."

Sortie :
- promises:
  · {category_slug: "hydratation", label: "Hydratation", excerpt: "nourrit les mains"}  ← "nourrit" implique apport hydratant/lipidique
  · {category_slug: "autre", label: "Douceur de la peau", excerpt: "les rend douces"}  ← effet "douceur" - non listé dans les 12 catégories, va en "autre" avec label propre. NOTE : l'excerpt est verbatim ("les rend douces" est dans le texte).
  · {category_slug: "autre", label: "Beauté de la peau", excerpt: "mains belles et soignées"}  ← effet "beauté" - encore "autre" avec un label différent. Excerpt verbatim.
  · {category_slug: "autre", label: "Confort cutané", excerpt: "Confort longue durée après application"}  ← 3e "autre", label distinct
- unverifiable:
  · {excerpt: "parfum d'agrumes et de fleur d'oranger", reason: "sensoriel"}  ← odeur du produit, pas un effet sur la peau
  · {excerpt: "Cosmos Natural", reason: "certification"}
- out_of_scope: []

(Note : 3 entrées "autre" coexistent avec 3 labels différents. Chaque effet biologique distinct mérite sa propre ligne. TOUS les excerpts sont des fragments VERBATIM de la description, jamais reformulés.)`;

  const user = `Description du produit (type: ${typeLabel}) à analyser :
"""
${description.trim().slice(0, 6000)}
"""

Retourne le JSON.`;

  return { system, user };
}

const EXTRACTION_SCHEMA = {
  name: "promise_extraction",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      promises: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            category_slug: { type: "string" },
            label: { type: "string" },
            excerpt: { type: "string" },
          },
          required: ["category_slug", "label", "excerpt"],
        },
      },
      unverifiable: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            excerpt: { type: "string" },
            reason: { type: "string", enum: [...UNVERIFIABLE_REASONS] },
          },
          required: ["excerpt", "reason"],
        },
      },
      out_of_scope: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            excerpt: { type: "string" },
            claimed_effect: { type: "string" },
            reason: { type: "string" },
          },
          required: ["excerpt", "claimed_effect", "reason"],
        },
      },
    },
    required: ["promises", "unverifiable", "out_of_scope"],
  },
} as const;

function safeParseExtraction(raw: string): ExtractionResult | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const obj = parsed as Record<string, unknown>;
    const promises = Array.isArray(obj.promises) ? obj.promises : [];
    const unverifiable = Array.isArray(obj.unverifiable) ? obj.unverifiable : [];
    const outOfScope = Array.isArray(obj.out_of_scope) ? obj.out_of_scope : [];
    return {
      proposals: promises
        .map((p) => p as Record<string, unknown>)
        .filter(
          (p): p is { category_slug: string; label: string; excerpt: string } =>
            typeof p.category_slug === "string" &&
            typeof p.label === "string" &&
            typeof p.excerpt === "string",
        )
        .map((p) => ({
          category_slug: p.category_slug,
          label: p.label,
          excerpt: p.excerpt.slice(0, 200),
        })),
      unverifiable: unverifiable
        .map((u) => u as Record<string, unknown>)
        .filter(
          (u): u is { excerpt: string; reason: string } =>
            typeof u.excerpt === "string" && typeof u.reason === "string",
        )
        .map((u) => ({
          excerpt: u.excerpt.slice(0, 200),
          reason: UNVERIFIABLE_REASONS.includes(
            u.reason as (typeof UNVERIFIABLE_REASONS)[number],
          )
            ? u.reason
            : "autre",
        })),
      outOfScope: outOfScope
        .map((o) => o as Record<string, unknown>)
        .filter(
          (o): o is { excerpt: string; claimed_effect: string; reason: string } =>
            typeof o.excerpt === "string" &&
            typeof o.claimed_effect === "string" &&
            typeof o.reason === "string",
        )
        .map((o) => ({
          excerpt: o.excerpt.slice(0, 200),
          claimed_effect: o.claimed_effect.slice(0, 80),
          reason: o.reason.slice(0, 280),
        })),
    };
  } catch {
    return null;
  }
}

async function mistralExtract(
  description: string,
  productType: ProductType,
): Promise<ExtractionResult | null> {
  if (!hasMistral()) return null;
  const { system, user } = buildExtractionPrompt(description, productType);
  try {
    const raw = await mistralChat({
      temperature: 0.1,
      maxTokens: 2000,
      responseFormat: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        {
          role: "user",
          content: `${user}\n\nFormat strict :\n{ "promises": [{"category_slug","label","excerpt"}], "unverifiable": [{"excerpt","reason"}], "out_of_scope": [{"excerpt","claimed_effect","reason"}] }`,
        },
      ],
    });
    if (!raw) return null;
    return safeParseExtraction(raw);
  } catch {
    return null;
  }
}

export async function extractPromisesFromDescription(
  description: string,
  productType: ProductType,
  userId?: string | null,
): Promise<ExtractionResult> {
  if (!hasOpenAI() && !hasMistral()) {
    return { proposals: [], unverifiable: [], outOfScope: [] };
  }

  const { system, user } = buildExtractionPrompt(description, productType);

  try {
    const result = await callWithFallback<ExtractionResult | null>({
      feature: "categorize",
      userId: userId ?? null,
      personnel: false,
      timeoutMs: 30_000,
      primary: async (ia) => {
        if (!hasOpenAI()) throw new Error("openai disabled");
        const resp = await ia.chat.completions.create({
          model: AI_MODEL,
          temperature: 0.1,
          max_tokens: 2000,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          response_format: {
            type: "json_schema",
            json_schema: EXTRACTION_SCHEMA,
          },
        });
        const raw = resp.choices?.[0]?.message?.content ?? null;
        const value = raw ? safeParseExtraction(raw) : null;
        return {
          value,
          tokensIn: resp.usage?.prompt_tokens,
          tokensOut: resp.usage?.completion_tokens,
        };
      },
      fallback: async () => ({
        value: await mistralExtract(description, productType),
        provider: "mistral",
      }),
    });
    return result ?? { proposals: [], unverifiable: [], outOfScope: [] };
  } catch {
    return { proposals: [], unverifiable: [], outOfScope: [] };
  }
}

// -----------------------------------------------------------------------------
// Product type detection
// -----------------------------------------------------------------------------

const PRODUCT_TYPE_SCHEMA = {
  name: "product_type_detection",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      product_type: {
        type: "string",
        enum: [
          "cheveux",
          "peau_visage",
          "peau_corps",
          "levres",
          "parfum",
          "dents",
          "ongles",
          "maquillage",
          "autre",
        ],
      },
      confidence: { type: "number" },
      hint: { type: "string" },
    },
    required: ["product_type", "confidence", "hint"],
  },
} as const;

function isProductType(s: string): s is ProductType {
  return (
    s === "cheveux" ||
    s === "peau_visage" ||
    s === "peau_corps" ||
    s === "levres" ||
    s === "parfum" ||
    s === "dents" ||
    s === "ongles" ||
    s === "maquillage" ||
    s === "autre"
  );
}

export async function detectProductType(
  description: string,
  hint?: string | null,
  userId?: string | null,
): Promise<ProductType> {
  if (!hasOpenAI() && !hasMistral()) return "autre";

  const system = `Tu classifies un texte marketing cosmétique en UN type de produit.

Types disponibles :
- cheveux           → shampoings, après-shampoings, masques, sérums, huiles capillaires, gels, mousses coiffantes
- peau_visage       → crèmes visage, sérums visage, contour des yeux, masques visage, nettoyants visage, démaquillants
- peau_corps        → laits, baumes, huiles corps, gommages corps, gels douche soin
- levres            → baumes à lèvres, gloss soin (pas maquillage couvrant)
- parfum            → eaux de parfum, eaux de toilette, brumes parfumées, déodorants parfumés
- dents             → dentifrices, bains de bouche, soins gencives
- ongles            → vernis, soins ongles, bases / top coats
- maquillage        → fonds de teint, mascaras, rouges à lèvres couvrants, fards, blushs, eyeliners
- autre             → si vraiment impossible à classer (déodorant non parfumé, hygiène intime, etc.)

Règles :
1. Choisis UN seul type, le plus probable.
2. Confidence ∈ [0,1] : 1.0 = certain, &lt;0.5 = ambigu.
3. Si la description mentionne explicitement le type (ex: "shampoing"), confidence ≥ 0.9.
4. Si ambigu mais une zone d'application est citée ("cheveux", "visage"), suis-la.
5. Si vraiment indécidable, "autre" avec confidence = 0.5.

Retourne JSON strict.`;

  const userMsg = `${hint ? `Indice externe : ${hint}\n\n` : ""}Texte :\n"""\n${description.trim().slice(0, 1500)}\n"""`;

  try {
    const detected = await callWithFallback<ProductType | null>({
      feature: "categorize",
      userId: userId ?? null,
      personnel: false,
      timeoutMs: 10_000,
      primary: async (ia) => {
        if (!hasOpenAI()) throw new Error("openai disabled");
        const resp = await ia.chat.completions.create({
          model: AI_MODEL,
          temperature: 0,
          max_tokens: 80,
          messages: [
            { role: "system", content: system },
            { role: "user", content: userMsg },
          ],
          response_format: {
            type: "json_schema",
            json_schema: PRODUCT_TYPE_SCHEMA,
          },
        });
        const raw = resp.choices?.[0]?.message?.content ?? null;
        let value: ProductType | null = null;
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as { product_type?: string };
            if (parsed.product_type && isProductType(parsed.product_type)) {
              value = parsed.product_type;
            }
          } catch {
            // fallthrough
          }
        }
        return {
          value,
          tokensIn: resp.usage?.prompt_tokens,
          tokensOut: resp.usage?.completion_tokens,
        };
      },
      fallback: async () => {
        if (!hasMistral()) return { value: null, provider: "mistral" as const };
        try {
          const raw = await mistralChat({
            temperature: 0,
            maxTokens: 80,
            responseFormat: { type: "json_object" },
            messages: [
              { role: "system", content: system },
              { role: "user", content: `${userMsg}\n\nFormat: { "product_type": "...", "confidence": 0.9, "hint": "..." }` },
            ],
          });
          let value: ProductType | null = null;
          if (raw) {
            try {
              const parsed = JSON.parse(raw) as { product_type?: string };
              if (parsed.product_type && isProductType(parsed.product_type)) {
                value = parsed.product_type;
              }
            } catch {
              // fallthrough
            }
          }
          return { value, provider: "mistral" as const };
        } catch {
          return { value: null, provider: "mistral" as const };
        }
      },
    });
    return detected ?? "autre";
  } catch {
    return "autre";
  }
}

// -----------------------------------------------------------------------------
// 1.5) Open-promise exploration
// -----------------------------------------------------------------------------

export type FormulaItemForLlm = {
  slug: string;
  name: string;
  primaryFunction: string | null;
};

export type OpenPromiseExploration = {
  matches: OpenLlmMatch[];
  missing: string[];
};

const OPEN_PROMISE_SCHEMA = {
  name: "open_promise_exploration",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      matches: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            item_slug: { type: "string" },
            item_name: { type: "string" },
            evidence: {
              type: "string",
              enum: ["documented", "supportive", "marketing"],
            },
            reason: { type: "string" },
          },
          required: ["item_slug", "item_name", "evidence", "reason"],
        },
      },
      missing: { type: "array", items: { type: "string" } },
    },
    required: ["matches", "missing"],
  },
} as const;

function buildOpenPromisePrompt(
  promiseLabel: string,
  promiseExcerpt: string,
  items: FormulaItemForLlm[],
) {
  const itemsList = items
    .slice(0, 60)
    .map(
      (it, i) =>
        `${i + 1}. ${it.name} (slug: ${it.slug})${
          it.primaryFunction ? ` - ${it.primaryFunction}` : ""
        }`,
    )
    .join("\n");

  const system = `Tu es chimiste cosmétique. On te donne une promesse marketing extraite d'un produit, et la liste réelle des ingrédients de ce produit. Tu dois identifier QUELS ingrédients de la liste soutiennent biologiquement cette promesse.

RÈGLES STRICTES (anti-hallucination) :
1. Tu ne peux citer QUE les ingrédients de la liste fournie. Le champ item_slug DOIT être un slug exact présent dans la liste. JAMAIS d'ingrédient inventé.
2. Pour chaque ingrédient pertinent, choisis un niveau d'évidence :
   - "documented" : actif biologiquement reconnu pour cette promesse, à des doses cosmétiques usuelles (ex: caféine pour anti-chute, niacinamide pour pores)
   - "supportive" : contribue indirectement (ex: panthénol pour confort général)
   - "marketing" : effet visuel/sensoriel uniquement, pas biologique (ex: silicones qui donnent un toucher "lisse")
3. Si AUCUN ingrédient de la liste ne soutient la promesse, retourne matches: [].
4. Sois conservateur. Mieux vaut sous-citer que sur-citer. Si tu n'es pas sûr, ne cite pas.
5. Pas plus de 6 matches au total.
6. Tu peux aussi lister jusqu'à 5 actifs documentés qui auraient typiquement été utilisés pour cette promesse mais qui ne sont PAS dans la liste (champ "missing"). Noms en français de préférence.
7. PROMESSE DE PRÉSENCE ("Présence : X") : la promesse affirme simplement que l'actif X est dans le produit. Avant de conclure à une absence, TRADUIS X vers son (ou ses) nom(s) INCI probable(s), PUIS cherche-le dans la liste. Trois traductions à tenter systématiquement :
   a) Nom courant / vitamine → INCI : "spiruline" → "Spirulina Maxima/Platensis Extract", "vitamine B3" → "Niacinamide", "acide hyaluronique" → "Sodium Hyaluronate", "provitamine B5" → "Panthenol".
   b) Nom BOTANIQUE français → binôme latin INCI : "huile d'abyssinie" → "Crambe Abyssinica Seed Oil", "beurre de karité" → "Butyrospermum Parkii Butter", "huile de ricin" → "Ricinus Communis Seed Oil", "huile de jojoba" → "Simmondsia Chinensis Seed Oil", "nigelle" → "Nigella Sativa Seed Oil". Règle générale : "huile/beurre/extrait de <plante>" = "<Genre Espèce> Oil/Butter/Extract" en latin.
   c) Nom BREVETÉ / marque déposée → sa source INCI réelle. Un actif breveté est presque toujours un extrait végétal ou une molécule dont le nom INCI diffère du nom commercial. Ex : "Viniférine" (Caudalie) → dérivé de vigne, cherche "Vitis Vinifera ... Extract" OU "Palmitoyl Grapevine Shoot Extract" ; "Pro-Xylane" → "Hydroxypropyl Tetrahydropyrantriol". Si tu connais la source botanique/chimique de l'actif breveté, cherche CETTE source dans la liste.
   S'il y est sous l'un quelconque de ces noms → 1 match "documented" sur cet ingrédient. S'il N'y est VRAIMENT PAS après avoir essayé les équivalents INCI → matches: [] (présence non confirmée). Ne mets JAMAIS X dans "missing".`;

  const user = `Promesse à vérifier : "${promiseLabel}"
Phrase exacte de la description : "${promiseExcerpt}"

Liste des ingrédients du produit (slug INCI + fonction principale) :
${itemsList}

Retourne le JSON.`;

  return { system, user };
}

function safeParseOpenPromise(raw: string): OpenPromiseExploration | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const obj = parsed as Record<string, unknown>;
    const matches = Array.isArray(obj.matches) ? obj.matches : [];
    const missing = Array.isArray(obj.missing) ? obj.missing : [];
    return {
      matches: matches
        .map((m) => m as Record<string, unknown>)
        .filter(
          (
            m,
          ): m is {
            item_slug: string;
            item_name: string;
            evidence: "documented" | "supportive" | "marketing";
            reason: string;
          } =>
            typeof m.item_slug === "string" &&
            typeof m.item_name === "string" &&
            typeof m.reason === "string" &&
            (m.evidence === "documented" ||
              m.evidence === "supportive" ||
              m.evidence === "marketing"),
        )
        .slice(0, 6)
        .map((m) => ({
          item_slug: m.item_slug,
          item_name: m.item_name,
          evidence: m.evidence,
          reason: m.reason.slice(0, 200),
        })),
      missing: missing
        .filter((s): s is string => typeof s === "string")
        .map((s) => s.slice(0, 80))
        .slice(0, 5),
    };
  } catch {
    return null;
  }
}

async function mistralExploreOpen(
  promiseLabel: string,
  promiseExcerpt: string,
  items: FormulaItemForLlm[],
): Promise<OpenPromiseExploration | null> {
  if (!hasMistral()) return null;
  const { system, user } = buildOpenPromisePrompt(promiseLabel, promiseExcerpt, items);
  try {
    const raw = await mistralChat({
      temperature: 0.2,
      maxTokens: 1200,
      responseFormat: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        {
          role: "user",
          content: `${user}\n\nFormat strict :\n{ "matches": [{"item_slug","item_name","evidence","reason"}], "missing": ["string"] }`,
        },
      ],
    });
    if (!raw) return null;
    return safeParseOpenPromise(raw);
  } catch {
    return null;
  }
}

export async function exploreOpenPromise(
  promiseLabel: string,
  promiseExcerpt: string,
  items: FormulaItemForLlm[],
  userId?: string | null,
): Promise<OpenPromiseExploration> {
  if (items.length === 0) return { matches: [], missing: [] };
  if (!hasOpenAI() && !hasMistral()) return { matches: [], missing: [] };

  const { system, user } = buildOpenPromisePrompt(promiseLabel, promiseExcerpt, items);

  try {
    const result = await callWithFallback<OpenPromiseExploration | null>({
      feature: "categorize",
      userId: userId ?? null,
      personnel: false,
      timeoutMs: 20_000,
      primary: async (ia) => {
        if (!hasOpenAI()) throw new Error("openai disabled");
        const resp = await ia.chat.completions.create({
          model: AI_MODEL,
          temperature: 0.2,
          max_tokens: 1200,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          response_format: {
            type: "json_schema",
            json_schema: OPEN_PROMISE_SCHEMA,
          },
        });
        const raw = resp.choices?.[0]?.message?.content ?? null;
        const value = raw ? safeParseOpenPromise(raw) : null;
        return {
          value,
          tokensIn: resp.usage?.prompt_tokens,
          tokensOut: resp.usage?.completion_tokens,
        };
      },
      fallback: async () => ({
        value: await mistralExploreOpen(promiseLabel, promiseExcerpt, items),
        provider: "mistral",
      }),
    });
    return result ?? { matches: [], missing: [] };
  } catch {
    return { matches: [], missing: [] };
  }
}

// -----------------------------------------------------------------------------
// 2) Conclusion sentence
// -----------------------------------------------------------------------------

function buildConclusionPrompt(
  promises: CoherencePromise[],
  productLabel: string | null,
  profileBlock?: string | null,
  restrictionsBlock?: string | null,
) {
  const tenue = promises.filter((p) => p.verdict === "tenue").map((p) => p.label);
  const partielle = promises.filter((p) => p.verdict === "partielle").map((p) => p.label);
  const marketing = promises.filter((p) => p.verdict === "marketing").map((p) => p.label);
  const non = promises.filter((p) => p.verdict === "non_demontree").map((p) => p.label);
  const contredite = promises.filter((p) => p.verdict === "contredite").map((p) => p.label);

  const baseSystem = `Tu rédiges UNE phrase de conclusion (50-120 mots maximum) pour une analyse de cohérence entre les promesses d'un produit cosmétique et sa composition.

Vocabulaire : dis « composition », JAMAIS « formule » (on connaît la liste des ingrédients, pas leurs dosages).

Style : direct, factuel, accessible à un consommateur français lambda. Pas de jugement moral, pas d'emoji, pas de marketing inversé ("trompeur"). Tu décris ce que la composition fait probablement vs ce qui est promis.

Si des promesses sont CONTREDITES (le produit dit "sans X" mais contient X), mentionne-les en priorité - c'est l'info la plus actionnable pour l'utilisateur.

Structure attendue : "[ce que la composition tient] mais [ce qu'elle ne tient pas / ce qui est contredit]. Effet attendu : [ce que l'utilisateur peut réellement ressentir]."

NE CITE QUE LES VERDICTS QUE JE TE DONNE. N'invente jamais d'ingrédient ni de verdict.

${NO_LONG_DASHES_RULE}`;
  let system = baseSystem;
  if (profileBlock) {
    system += `\n\n${profileBlock}\n\nIMPORTANT — Personnalisation :
1. Repère les promesses NON TENUES, PARTIELLES ou CONTREDITES qui correspondent DIRECTEMENT à une préoccupation du profil ci-dessus (ex : profil "cheveux secs, longueur affectée" + promesse "hydratation" non tenue, OU profil "rougeurs / sensibilité" + promesse "apaisant" non démontrée, OU une allergie listée présente dans la composition).
2. Si tu en trouves une, AJOUTE EN FIN DE CONCLUSION une phrase courte de rappel doux à la 2e personne : "Sachant que tu cherches X, cette promesse de Y n'est pas vraiment tenue ici." (adapte au profil et au verdict).
3. Reste factuel : tu signales, tu ne juges pas le produit en bloc. PAS de "à éviter", "déconseillé", "pas pour toi" — préfère "ne répond pas à ton besoin de Y", "ne couvre pas ta préoccupation Z".
4. Si AUCUNE promesse négative ne touche le profil, n'ajoute RIEN. Ne fabrique pas un lien forcé.
5. Si une promesse TENUE répond exactement à une préoccupation, tu peux le souligner en positif au lieu : "Bon point pour toi : la promesse de Y est tenue, ce qui correspond à ce que tu cherches."`;
  }
  if (restrictionsBlock) {
    system += `\n\n${restrictionsBlock}\n\nSi la composition de ce produit contient un ingrédient présent dans les restrictions ci-dessus, signale-le clairement en fin de conclusion à la 2e personne, en une phrase courte (ex : "À noter, ce produit contient X que tu as choisi d'éviter.").`;
  }

  const user = `${productLabel ? `Produit : ${productLabel}\n\n` : ""}Verdicts (déjà calculés mécaniquement) :
- Promesses TENUES : ${tenue.length ? tenue.join(", ") : "(aucune)"}
- Cohérence PARTIELLE : ${partielle.length ? partielle.join(", ") : "(aucune)"}
- Effet MARKETING uniquement : ${marketing.length ? marketing.join(", ") : "(aucun)"}
- Promesses NON DÉMONTRÉES : ${non.length ? non.join(", ") : "(aucune)"}
- Promesses CONTREDITES par la composition : ${contredite.length ? contredite.join(", ") : "(aucune)"}

Écris la phrase de conclusion. Pas de préambule, juste la phrase.`;

  return { system, user };
}

async function mistralConclusion(
  promises: CoherencePromise[],
  productLabel: string | null,
  profileBlock?: string | null,
  restrictionsBlock?: string | null,
): Promise<string | null> {
  if (!hasMistral()) return null;
  const { system, user } = buildConclusionPrompt(promises, productLabel, profileBlock, restrictionsBlock);
  try {
    const raw = await mistralChat({
      temperature: 0.3,
      maxTokens: 250,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    });
    return raw?.trim() ?? null;
  } catch {
    return null;
  }
}

function fallbackConclusion(promises: CoherencePromise[]): string {
  const tenue = promises.filter((p) => p.verdict === "tenue").length;
  const total = promises.length;
  if (total === 0) {
    return "Aucune promesse d'effet n'a été détectée dans la description fournie.";
  }
  if (tenue === total) {
    return "Toutes les promesses détectées sont soutenues par des actifs documentés dans la composition.";
  }
  if (tenue === 0) {
    return "Aucune des promesses détectées n'est soutenue par un actif documenté dans la composition.";
  }
  return `${tenue} promesse${tenue > 1 ? "s sont tenues" : " est tenue"} sur ${total}, les autres manquent d'actifs documentés dans la composition.`;
}

export async function generateConclusion(
  promises: CoherencePromise[],
  productLabel: string | null,
  userId?: string | null,
  profileBlock?: string | null,
  restrictionsBlock?: string | null,
): Promise<string> {
  if (!hasOpenAI() && !hasMistral()) return fallbackConclusion(promises);

  const { system, user } = buildConclusionPrompt(promises, productLabel, profileBlock, restrictionsBlock);

  try {
    const text = await callWithFallback<string | null>({
      feature: "synthesis",
      userId: userId ?? null,
      personnel: Boolean(profileBlock || restrictionsBlock),
      timeoutMs: 15_000,
      primary: async (ia) => {
        if (!hasOpenAI()) throw new Error("openai disabled");
        const resp = await ia.chat.completions.create({
          model: AI_MODEL,
          temperature: 0.3,
          max_tokens: 250,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        });
        const raw = resp.choices?.[0]?.message?.content?.trim() ?? null;
        const value = raw ? stripLongDashes(raw) : null;
        return {
          value,
          tokensIn: resp.usage?.prompt_tokens,
          tokensOut: resp.usage?.completion_tokens,
        };
      },
      fallback: async () => {
        const raw = await mistralConclusion(promises, productLabel, profileBlock, restrictionsBlock);
        return {
          value: raw ? stripLongDashes(raw) : null,
          provider: "mistral" as const,
        };
      },
    });
    return text ?? fallbackConclusion(promises);
  } catch {
    return fallbackConclusion(promises);
  }
}

// -----------------------------------------------------------------------------
// 3) Analyse combinée — UNE seule passe : le LLM reçoit la description + l'INCI
//    réel et décide lui-même quelles promesses sont vérifiables par des
//    ingrédients, leur verdict, et QUELS ingrédients réels les soutiennent.
//    Remplace détection type + extraction + exploration + moteur déterministe.
// -----------------------------------------------------------------------------

/** Niveau de preuve d'un ingrédient cité pour une promesse. Réintroduit le
 *  8 sept 2026 : il alimente le barème déterministe `gradeEffect` (un actif
 *  supportif seul ne vaut pas un actif documenté). */
export type LlmEvidence = "documented" | "supportive" | "marketing";

export type CoherenceLlmPromise = {
  label: string;
  excerpt: string;
  verdict: CoherenceVerdict;
  /** Score BRUT du LLM. Purement indicatif : le score affiché est recalculé
   *  par `gradeEffect` (position + niveau de preuve). Voir index.ts. */
  score: number;
  found: { slug: string; evidence: LlmEvidence }[];
  missing: string[];
  /** Promesse d'absence ("sans X") : un verdict tenu SANS ingrédient cité est
   *  normal (on prouve une absence). La garde anti-hallucination l'épargne. */
  isAbsence: boolean;
};

export type CoherenceAnalysis = {
  productType: ProductType;
  promises: CoherenceLlmPromise[];
  unverifiable: { excerpt: string; reason: string }[];
};

const COHERENCE_SCHEMA = {
  name: "coherence_analysis",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      product_type: { type: "string", enum: [...PRODUCT_TYPES] },
      promises: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            label: { type: "string" },
            excerpt: { type: "string" },
            verdict: {
              type: "string",
              enum: ["tenue", "partielle", "non_demontree", "contredite"],
            },
            score: { type: "number" },
            found: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                properties: {
                  slug: { type: "string" },
                  evidence: {
                    type: "string",
                    enum: ["documented", "supportive", "marketing"],
                  },
                },
                required: ["slug", "evidence"],
              },
            },
            missing: { type: "array", items: { type: "string" } },
            is_absence: { type: "boolean" },
          },
          required: ["label", "excerpt", "verdict", "score", "found", "missing", "is_absence"],
        },
      },
      unverifiable: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            excerpt: { type: "string" },
            reason: { type: "string", enum: [...UNVERIFIABLE_REASONS] },
          },
          required: ["excerpt", "reason"],
        },
      },
    },
    required: ["product_type", "promises", "unverifiable"],
  },
} as const;

const COHERENCE_SYSTEM = `Tu es chimiste cosmétique. On te donne la DESCRIPTION marketing d'un produit et sa liste INCI réelle (slug, nom, fonction). Objectif : extraire les VRAIES promesses du texte et dire, pour chacune, si la formule la soutient.

DEUX PRINCIPES ABSOLUS :
A. NE JAMAIS INVENTER. Tu n'extrais QUE ce qui est écrit noir sur blanc dans la description. Tu n'ajoutes jamais une promesse "probable" pour la marque, même si la formule s'y prête.
B. CHERCHER HONNÊTEMENT. Pour chaque vraie promesse d'effet, tu cherches réellement dans la liste INCI l'ingrédient qui la soutient (en traduisant les noms courants / botaniques / brevetés en INCI) AVANT de conclure qu'il n'y en a pas.

═══ CE QUI EST UNE PROMESSE (dans "promises") ═══
Une phrase VÉRIFIABLE par un ingrédient : soit un EFFET sur la zone d'application (peau, cheveux, lèvres, ongles, dents, cuir chevelu…), soit la PRÉSENCE ou l'ABSENCE d'un ingrédient précis.
Ex : "hydrate 24h", "apaise les rougeurs", "nourrit", "raffermit", "anti-frisottis", "enrichi en niacinamide" (présence), "aux huiles d'argan et de jojoba" (présence, à vérifier même si une seule des deux est dans la liste), "sans sulfate" (absence). Sois EXHAUSTIF : n'en oublie aucune, ne les fusionne pas à tort (voir doublons).

═══ CE QUI N'EST PAS UNE PROMESSE (dans "unverifiable") ═══
Tout ce qu'AUCUN ingrédient ne peut confirmer ni infirmer :
- PÉRIMÈTRE / OÙ l'appliquer : "utilisable sur le visage et le corps", "s'utilise sur le corps, le visage et les cheveux", "soin corps & mains". (La formule ne prouve pas OÙ on applique.)
- PUBLIC : "convient à toute la famille", "dès 3 ans", "convient à tous types de peau".
- TEXTURE / SENSORIEL : "texture fondante", "fini non gras et non collant", "parfum frais", "odeur de vanille", "sensation de fraîcheur".
- USAGE : "appliquer matin et soir", "laisser poser 5 min", "masser jusqu'à pénétration".
- TOLÉRANCE : "non comédogène", "non photosensibilisant", "hypoallergénique", "testé dermatologiquement" (jamais dans "promises", même si aucun ingrédient ne les contredit).
- DÉLAI seul : "résultat visible en 4 semaines", "dès 14 jours".
- CERTIF / MARKETING VAGUE : "vegan", "bio", "99 % d'origine naturelle", "efficacité prouvée", "innovant", "longue durée" seul.
reason ∈ {sensoriel, composition, certification, marketing_general, autre}. Ces claims NE SONT NI des promesses ratées NI "non_demontree" : ils vont en "unverifiable" et n'ont jamais d'"actif manquant".

═══ ANTI-INVENTION DES ABSENCES ("sans X") ═══
Une absence (is_absence=true) ne s'extrait QUE si un marqueur de négation est LITTÉRALEMENT collé à l'ingrédient : "sans", "0 %", "exempt de", "sans ajout de", "free of".
CONTRE-EXEMPLE OBLIGATOIRE : si le texte dit « son parfum frais et délicat » ou « parfumé », le produit A un parfum → tu n'extrais JAMAIS "sans parfum". Une mention POSITIVE d'un parfum n'est PAS une absence. De même "100 % d'origine naturelle" ne signifie PAS "sans X".
Une absence n'est jamais "non_demontree" : "tenue" (X vraiment absent de l'INCI) ou "contredite" (X présent dans l'INCI).

═══ NE PAS DÉDOUBLER ═══
Le même effet formulé plusieurs fois = UNE seule promesse. Une version chiffrée/clinique et une version simple du MÊME effet sont la même promesse.
CONTRE-EXEMPLE : "hydrate intensément" et "effet hydratant mesuré par cornéométrie : +36,8 %" = UNE promesse d'hydratation (garde la mieux soutenue), surtout PAS une "tenue" + une "non_demontree".

═══ VERDICT (chaque promesse mesurable) ═══
found = UNIQUEMENT des slugs présents dans la liste fournie (jamais inventés), chacun avec son NIVEAU DE PREUVE :
- "documented" : actif biologiquement reconnu POUR CETTE promesse, aux doses cosmétiques usuelles (caféine → anti-chute, niacinamide → pores, xylitol → santé bucco-dentaire).
- "supportive" : contribue indirectement, sans être l'actif de référence (panthénol pour le confort général, un émollient pour "nourrit").
- "marketing" : effet visuel ou sensoriel seulement, pas biologique (silicone qui donne un toucher "lisse", pigment qui donne un "éclat" optique).
Sois CONSERVATEUR : mieux vaut "supportive" qu'un "documented" généreux. Dans le doute, descends d'un niveau. Maximum 6 ingrédients par promesse.
- "tenue" : ≥1 ingrédient pertinent soutient la promesse.
- "partielle" : soutien faible (un seul actif secondaire).
- "non_demontree" : vraie promesse d'EFFET qui devrait correspondre à un type d'actif connu mais qu'AUCUN ingrédient ne soutient → found vide + 1 à 3 actifs attendus dans "missing".
- "contredite" : UNIQUEMENT une absence, "sans X" alors que X est présent dans la liste. Un ingrédient annoncé mais introuvable dans la liste ("au rétinol", "à l'acide hyaluronique") est "non_demontree", JAMAIS "contredite".
score 0-100 : donne ton estimation, elle est INDICATIVE. Le score final est recalculé par le moteur à partir du niveau de preuve et de la POSITION réelle de chaque ingrédient dans l'INCI. Ne cherche pas à la deviner : concentre-toi sur le bon "evidence" et les bons slugs.

═══ RETROUVER L'INGRÉDIENT (avant tout non_demontree) ═══
Traduis en INCI puis cherche : vitamine B3→Niacinamide ; vitamine C→Ascorbic/Ascorbyl ; acide hyaluronique→Sodium Hyaluronate ; provitamine B5→Panthenol ; "huile/beurre de X"→"<Genre espèce> Oil/Butter" (karité→Butyrospermum Parkii) ; actif breveté→sa source (algue rouge→Gelidium/Chondrus/rhodophyta ; Viniférine→Vitis Vinifera/Grapevine).
CONTRE-EXEMPLE : promesse "grâce à l'extrait d'algue rouge" + la liste contient "gelidium-sesquipedale-extract" → "tenue" en citant CE slug, PAS non_demontree.

Raisonne pour le TYPE de produit (product_type) : n'attends que des ingrédients qui ont un sens pour ce type (un dentifrice → fluor, xylitol… ; jamais aloe/calendula pour une allégation dentaire). MAQUILLAGE (fond de teint, blush, rouge à lèvres, mascara, poudre…) : la COULEUR, la COUVRANCE et la PIGMENTATION revendiquées SONT des promesses vérifiables par les pigments de l'INCI (oxydes de fer CI 77491/77492/77499, titanium dioxide CI 77891, mica, autres CI…) → tenue si ces pigments sont présents ; ne classe JAMAIS la couleur/couvrance d'un maquillage en sensoriel/marketing.
excerpt = fragment VERBATIM du texte (max 80 caractères).
${NO_LONG_DASHES_RULE}
Retourne UNIQUEMENT le JSON.`;

// Passe 2 — CRITIQUE IA (le garde-fou demandé, fait par l'IA et non par une
// regex figée). Un second appel relit la passe 1 : a-t-elle inventé ? oublié
// de vraies promesses ? chaque promesse est-elle bien MESURABLE par un
// ingrédient ? le mapping/verdict est-il correct ? Renvoie la version corrigée.
const COHERENCE_REVIEW_SYSTEM = `Tu es un chimiste cosmétique SENIOR qui RELIT le travail d'un collègue. On te donne : la DESCRIPTION marketing, la liste INCI réelle, et une PREMIÈRE analyse (promesses + verdicts + unverifiable). Corrige-la et renvoie la version FINALE, dans le MÊME format JSON.

Vérifie dans l'ordre :
1. INVENTION : chaque promesse doit correspondre à une phrase RÉELLE de la description (excerpt quasi-verbatim). Toute promesse absente du texte → SUPPRIME-la. Une absence "sans X" n'est valide que si "sans / 0 % / exempt de / sans ajout de" est écrit près de X ; sinon supprime (ex : le texte dit « son parfum frais » → il y a un parfum → PAS de "sans parfum" ; si la 1re analyse l'a mise en "contredite", c'est une INVENTION → supprime).
2. OUBLIS : relis toute la description. Toute VRAIE promesse d'effet ou d'absence ratée par la 1re analyse → AJOUTE-la avec le bon verdict et les bons "found".
3. MESURABLE : chaque entrée de "promises" doit être vérifiable par un ingrédient (effet sur la zone d'application, ou présence/absence d'un ingrédient). Sinon (PÉRIMÈTRE "utilisable sur le visage et le corps", PUBLIC "toute la famille", TEXTURE, SENSORIEL, USAGE, TOLÉRANCE "non comédogène/hypoallergénique", CERTIFICATION, MARKETING vague) → DÉPLACE-la dans "unverifiable". Ce n'est PAS une promesse ratée : ne lui laisse jamais un verdict "non_demontree" ni un "actif manquant". EXCEPTION MAQUILLAGE : la couleur, la couvrance et la pigmentation d'un maquillage SONT mesurables via les pigments CI de l'INCI → garde-les en "promises" (tenue), ne les déplace PAS en unverifiable.
4. MAPPING : pour chaque promesse mesurable, re-vérifie "found" (uniquement des slugs de la liste, avec leur niveau de preuve) et le verdict. Traduis les noms courants/botaniques/brevetés en INCI et cherche VRAIMENT avant de conclure à l'absence (ex : "algue rouge" → un slug gelidium/chondrus dans la liste → tenue). Corrige un "non_demontree" injustifié en "tenue/partielle" en citant le slug réel ; corrige un "tenue" sans aucun ingrédient réel en "non_demontree".
5. DOUBLONS : fusionne les promesses qui expriment le MÊME effet (y compris une version chiffrée/clinique et une version simple), en gardant la mieux soutenue.

RÈGLE D'OR : en cas de doute, GARDE la promesse (ne réduis pas l'analyse). Tu ne supprimes QUE l'inventé, tu ne déplaces en "unverifiable" QUE le vraiment-non-mesurable, et tu n'inventes JAMAIS rien.
${NO_LONG_DASHES_RULE}
Retourne UNIQUEMENT le JSON (product_type, promises[...], unverifiable[...]).`;

function itemsBlock(items: FormulaItemForLlm[]): string {
  // Numerotes : le rang dans l'INCI est un signal de dosage (ordre decroissant
  // obligatoire au-dessus de 1 %). L'ancien prompt le donnait, le refactor de
  // juillet 2026 l'avait perdu. Le score final ne s'appuie PAS dessus (le
  // moteur lit la vraie position via thresholdContext), mais ca evite au LLM de
  // citer un conservateur de fin de liste comme actif principal.
  return items
    .slice(0, 80)
    .map((it, i) => `${i + 1}. ${it.slug} — ${it.name}${it.primaryFunction ? ` — ${it.primaryFunction}` : ""}`)
    .join("\n");
}

function safeParseCoherence(raw: string, knownSlugs: Set<string>): CoherenceAnalysis | null {
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    if (!obj || typeof obj !== "object") return null;
    const pt = obj.product_type;
    const productType: ProductType =
      typeof pt === "string" && (PRODUCT_TYPES as readonly string[]).includes(pt)
        ? (pt as ProductType)
        : "autre";
    // Sans la liste demandée, ce n'est pas « aucune promesse » : c'est une réponse ratée.
    if (!Array.isArray(obj.promises)) return null;
    const rawPromises = obj.promises;
    const rawUnver = Array.isArray(obj.unverifiable) ? obj.unverifiable : [];
    const verdicts = ["tenue", "partielle", "non_demontree", "contredite"];
    const lu: CoherenceAnalysis = {
      productType,
      promises: rawPromises
        .map((p) => p as Record<string, unknown>)
        .filter(
          (p) =>
            typeof p.label === "string" &&
            typeof p.excerpt === "string" &&
            typeof p.verdict === "string" &&
            verdicts.includes(p.verdict as string),
        )
        .map((p) => {
          const EVIDENCES: LlmEvidence[] = ["documented", "supportive", "marketing"];
          const seenFound = new Set<string>();
          const found = (Array.isArray(p.found) ? p.found : [])
            .map((f) => f as Record<string, unknown>)
            .flatMap((f) => {
              const slug = typeof f.slug === "string" ? f.slug : null;
              // Slug inconnu (halluciné) ou doublon -> ecarte, comme avant.
              if (!slug || !knownSlugs.has(slug) || seenFound.has(slug)) return [];
              seenFound.add(slug);
              const ev = EVIDENCES.includes(f.evidence as LlmEvidence)
                ? (f.evidence as LlmEvidence)
                // Niveau absent ou hors enum -> "supportive" (prudent : on ne
                // donne pas le credit d'un actif documente par defaut).
                : ("supportive" as LlmEvidence);
              return [{ slug, evidence: ev }];
            })
            .slice(0, 6);
          const score = typeof p.score === "number" ? Math.max(0, Math.min(100, p.score)) : 0;
          return {
            label: String(p.label).slice(0, 120),
            excerpt: String(p.excerpt).slice(0, 200),
            verdict: p.verdict as CoherenceVerdict,
            score,
            found,
            missing: (Array.isArray(p.missing) ? p.missing : [])
              .filter((s): s is string => typeof s === "string")
              .map((s) => s.slice(0, 80))
              .slice(0, 3),
            isAbsence: p.is_absence === true,
          };
        }),
      unverifiable: rawUnver
        .map((u) => u as Record<string, unknown>)
        .filter((u) => typeof u.excerpt === "string" && typeof u.reason === "string")
        .map((u) => ({
          excerpt: String(u.excerpt).slice(0, 200),
          reason: UNVERIFIABLE_REASONS.includes(u.reason as (typeof UNVERIFIABLE_REASONS)[number])
            ? (u.reason as string)
            : "autre",
        })),
    };
    // Des promesses rendues mais toutes illisibles : ratée aussi.
    return rawPromises.length + rawUnver.length > 0 && lu.promises.length + lu.unverifiable.length === 0 ? null : lu;
  } catch {
    return null;
  }
}

async function mistralAnalyze(
  description: string,
  items: FormulaItemForLlm[],
  knownSlugs: Set<string>,
): Promise<CoherenceAnalysis | null> {
  if (!hasMistral()) return null;
  const user = `DESCRIPTION :\n"""\n${description.trim().slice(0, 6000)}\n"""\n\nINGRÉDIENTS (slug — nom — fonction) :\n${itemsBlock(items)}\n\nRetourne le JSON.`;
  try {
    const raw = await mistralChat({
      temperature: 0.1,
      maxTokens: 2000,
      responseFormat: { type: "json_object" },
      messages: [
        { role: "system", content: COHERENCE_SYSTEM },
        {
          role: "user",
          content: `${user}\n\nFormat : { "product_type": "...", "promises": [{"label","excerpt","verdict","score","found":[{"slug","evidence":"documented|supportive|marketing"}],"missing":[],"is_absence":false}], "unverifiable": [{"excerpt","reason"}] }`,
        },
      ],
    });
    return raw ? safeParseCoherence(raw, knownSlugs) : null;
  } catch {
    return null;
  }
}

function coherenceUserMsg(description: string, items: FormulaItemForLlm[]): string {
  return `DESCRIPTION :\n"""\n${description.trim().slice(0, 6000)}\n"""\n\nINGRÉDIENTS (slug — nom — fonction) :\n${itemsBlock(items)}\n\nRetourne le JSON.`;
}

/** Passe 1 : extraction + mapping (OpenAI, fallback Mistral). */
async function runExtractionPass(
  description: string,
  items: FormulaItemForLlm[],
  knownSlugs: Set<string>,
  userId?: string | null,
): Promise<CoherenceAnalysis | null> {
  const user = coherenceUserMsg(description, items);
  try {
    return await callWithFallback<CoherenceAnalysis | null>({
      feature: "coherence",
      userId: userId ?? null,
      personnel: false,
      model: AI_MODEL_COHERENCE,
      timeoutMs: 30_000,
      primary: async (ia) => {
        if (!hasOpenAI()) throw new Error("openai disabled");
        const resp = await ia.chat.completions.create({
          model: AI_MODEL_COHERENCE,
          temperature: 0.1,
          max_tokens: 2000,
          messages: [
            { role: "system", content: COHERENCE_SYSTEM },
            { role: "user", content: user },
          ],
          response_format: { type: "json_schema", json_schema: COHERENCE_SCHEMA },
        });
        const raw = resp.choices?.[0]?.message?.content ?? null;
        return {
          value: raw ? safeParseCoherence(raw, knownSlugs) : null,
          tokensIn: resp.usage?.prompt_tokens,
          tokensOut: resp.usage?.completion_tokens,
        };
      },
      fallback: async () => ({
        value: await mistralAnalyze(description, items, knownSlugs),
        provider: "mistral",
      }),
    });
  } catch {
    return null;
  }
}

/** Passe 2 : critique IA. Relit la passe 1 et renvoie la version corrigée. */
async function reviewCoherencePass(
  description: string,
  items: FormulaItemForLlm[],
  pass1: CoherenceAnalysis,
  knownSlugs: Set<string>,
  userId?: string | null,
): Promise<CoherenceAnalysis | null> {
  const priorJson = JSON.stringify({
    product_type: pass1.productType,
    promises: pass1.promises.map((p) => ({
      label: p.label,
      excerpt: p.excerpt,
      verdict: p.verdict,
      score: p.score,
      found: p.found,
      missing: p.missing,
      is_absence: p.isAbsence,
    })),
    unverifiable: pass1.unverifiable,
  });
  const user = `${coherenceUserMsg(description, items)}\n\nPREMIÈRE ANALYSE À RELIRE ET CORRIGER :\n${priorJson}`;
  try {
    return await callWithFallback<CoherenceAnalysis | null>({
      feature: "coherence",
      userId: userId ?? null,
      personnel: false,
      model: AI_MODEL_COHERENCE,
      timeoutMs: 25_000,
      primary: async (ia) => {
        if (!hasOpenAI()) throw new Error("openai disabled");
        const resp = await ia.chat.completions.create({
          model: AI_MODEL_COHERENCE,
          temperature: 0,
          max_tokens: 2000,
          messages: [
            { role: "system", content: COHERENCE_REVIEW_SYSTEM },
            { role: "user", content: user },
          ],
          response_format: { type: "json_schema", json_schema: COHERENCE_SCHEMA },
        });
        const raw = resp.choices?.[0]?.message?.content ?? null;
        return {
          value: raw ? safeParseCoherence(raw, knownSlugs) : null,
          tokensIn: resp.usage?.prompt_tokens,
          tokensOut: resp.usage?.completion_tokens,
        };
      },
    });
  } catch {
    // OpenAI KO sur la critique → l'appelant garde la passe 1 (`?? pass1`).
    return null;
  }
}

/**
 * Analyse en DEUX passes IA : extraction+mapping (passe 1) puis CRITIQUE qui
 * relit et corrige (passe 2). Le tout sur AI_MODEL_COHERENCE. La
 * critique est best-effort : si elle échoue, on garde la passe 1.
 */
export async function analyzeCoherence(
  description: string,
  items: FormulaItemForLlm[],
  userId?: string | null,
): Promise<CoherenceAnalysis | null> {
  if (!hasOpenAI() && !hasMistral()) return null;
  const knownSlugs = new Set(items.map((it) => it.slug));
  // PASSE UNIQUE gpt-4.1. La 2e passe critique a été RETIRÉE : elle doublait la
  // latence (jusqu'à 25 s), ce qui faisait sauter la limite de 25 s de la route
  // web /api/coherence → 504. Et l'éval sur 20 produits a montré qu'elle ne
  // changeait rien vs la passe 1 (gpt-4.1 est déjà fiable). Toutes les règles
  // (anti-invention, mesurable, dédup, mapping honnête) sont dans le prompt de
  // la passe 1. reviewCoherencePass/COHERENCE_REVIEW_SYSTEM restent définis mais
  // ne sont plus appelés (réactivables si un jour on veut un check rapide).
  // null = l'IA n'a pas répondu. Avant le 01/01/2027, cela rendait « aucune promesse » : un
  // faux résultat, payé, enregistré, et servi ensuite à tout le monde par le cache.
  return await runExtractionPass(description, items, knownSlugs, userId);
}
