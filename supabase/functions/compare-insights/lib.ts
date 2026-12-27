/**
 * Compare insights — port de `CosmetWiki/lib/ai/compare.ts` +
 * `CosmetWiki/lib/text/shortenProductName.ts` vers Deno.
 *
 * Génère de courts portraits humains de deux produits + un "comment choisir ?".
 * Ne dit JAMAIS "A est mieux que B" : le lecteur déduit lui-même le bon choix.
 *
 * Caché par hash de la paire (ordonnée) de listes d'ingrédients dans
 * cosme_check.ai_cache. PROMPT_VERSION 4 (vrais noms produits, plus "A"/"B").
 */
import {
  AI_MODEL,
  callWithFallback,
  getCached,
  hasMistral,
  hasOpenAI,
  mistralChat,
  setCached,
  sha256Hex,
} from "../_shared/aiClient.ts";
import { NO_LONG_DASHES_RULE, stripLongDashes } from "../_shared/sanitize.ts";

/** Sous-ensemble de AnalyseResponse réellement lu ici. */
export type AnalyseResultLike = {
  score: number;
  scoreLabel: string;
  counts: { vert: number; jaune: number; orange: number; rouge: number; matched: number };
  items: {
    position: number;
    input: string;
    name: string | null;
    colorRating: "Vert" | "Jaune" | "Orange" | "Rouge" | null;
    primaryFunction: string | null;
  }[];
};

export type CompareSideInput = {
  name: string;
  result: AnalyseResultLike;
};

export type CompareInsights = {
  portraitA: string;
  portraitB: string;
  common: string;
  howToChoose: string;
  /** Produit le plus adapté d'après « comment choisir » (badge vert). Optionnel :
   *  les entrées cache antérieures à v8 n'en ont pas → le client retombe sur le
   *  score. */
  winner?: "A" | "B";
};

// v9 : RÈGLE DE PERTINENCE du profil — l'IA n'applique le type de peau / les
// préoccupations cutanées QUE si le produit s'applique sur la peau du visage/
// corps (fini « peau grasse » pour un dentifrice). v8 : ajout du champ `winner`
// (produit conseillé → badge vert). v7 : détection DÉTERMINISTE des restrictions.
const PROMPT_VERSION = 9;

type ProfileOpts = {
  profileBlock?: string | null;
  restrictionsBlock?: string | null;
  firstName?: string | null;
  /** Restrictions RÉELLEMENT détectées (déterministe) dans chaque produit. */
  detectedA?: string[];
  detectedB?: string[];
};

// ── shortenProductName (port verbatim du web) ───────────────────────────────

const LOW_SIGNAL_WORDS = new Set<string>([
  "professionnel",
  "professional",
  "pro",
  "anti-casse",
  "anti-buildup",
  "anti-frizz",
  "anti-frisottis",
  "anti-chute",
  "anti-age",
  "anti-âge",
  "thermo-protecteur",
  "thermoprotector",
  "réparateur",
  "reparateur",
  "repair",
  "jelly",
  "cleansing",
  "shampoo",
  "shampooing",
  "spray",
  "230°c",
  "expression",
  "fusion",
  "care",
]);

function dropRepeatedPrefix(words: string[]): string[] {
  if (words.length >= 2 && words[0].toLowerCase() === words[1].toLowerCase()) {
    return words.slice(1);
  }
  return words;
}

function joinedLen(words: string[]): number {
  if (words.length === 0) return 0;
  return words.reduce((sum, w) => sum + w.length, 0) + (words.length - 1);
}

export function shortenProductName(raw: string, maxLen = 30): string {
  const name = raw.trim();
  if (!name) return name;
  if (name.length <= maxLen) return name;

  let words = dropRepeatedPrefix(name.split(/\s+/));

  const front: string[] = [];
  for (const w of words) {
    if (joinedLen([...front, w]) <= maxLen) front.push(w);
    else break;
  }
  if (front.length >= 2) return front.join(" ");

  words = words.filter((w) => !LOW_SIGNAL_WORDS.has(w.toLowerCase()));
  const front2: string[] = [];
  for (const w of words) {
    if (joinedLen([...front2, w]) <= maxLen) front2.push(w);
    else break;
  }
  if (front2.length >= 2) return front2.join(" ");
  if (front2.length === 1) return front2[0];

  return name.slice(0, maxLen - 1).trimEnd() + "…";
}

// ── Cache key (sha256 de la paire ordonnée) ─────────────────────────────────

function fingerprint(side: CompareSideInput): string {
  return side.result.items
    .map((i) => `${(i.name ?? i.input).trim().toUpperCase()}:${i.colorRating ?? "?"}`)
    .join("|");
}

async function makeCacheKey(
  a: CompareSideInput,
  b: CompareSideInput,
  profileFingerprint?: string,
): Promise<string> {
  const profileSuffix = profileFingerprint ? `|profile:${profileFingerprint}` : "";
  const raw = `${fingerprint(a)}<>${fingerprint(b)}|v=${PROMPT_VERSION}${profileSuffix}`;
  const hash = (await sha256Hex(raw)).slice(0, 32);
  return `compare:${hash}`;
}

// ── Prompt ──────────────────────────────────────────────────────────────────

function topIngredients(side: CompareSideInput, max: number): string[] {
  return side.result.items
    .slice()
    .sort((x, y) => x.position - y.position)
    .slice(0, max)
    .map((i) => `${i.name ?? i.input}${i.primaryFunction ? ` (${i.primaryFunction})` : ""}`);
}

function flagged(
  side: CompareSideInput,
  color: "Rouge" | "Orange" | "Jaune",
  max: number,
): string[] {
  return side.result.items
    .filter((i) => i.colorRating === color)
    .slice(0, max)
    .map((i) => `${i.name ?? i.input}${i.primaryFunction ? ` (${i.primaryFunction})` : ""}`);
}

function buildPrompt(
  a: CompareSideInput,
  b: CompareSideInput,
  opts: ProfileOpts = {},
): { system: string; user: string } {
  const sideBlock = (label: string, side: CompareSideInput) => {
    const c = side.result.counts;
    return [
      `${label} : "${side.name}"`,
      `  Note : ${side.result.score.toFixed(1)}/20 (${side.result.scoreLabel})`,
      `  Comptes, vert: ${c.vert}, jaune: ${c.jaune}, orange: ${c.orange}, rouge: ${c.rouge} (sur ${c.matched} reconnus)`,
      `  3 premiers ingrédients : ${topIngredients(side, 3).join(" • ") || "(n.c.)"}`,
      `  Rouges : ${flagged(side, "Rouge", 4).join(" • ") || "(aucun)"}`,
      `  Oranges : ${flagged(side, "Orange", 4).join(" • ") || "(aucun)"}`,
      `  Jaunes : ${flagged(side, "Jaune", 5).join(" • ") || "(aucun)"}`,
    ].join("\n");
  };

  const firstName = opts.firstName ?? null;
  const profileSection = [opts.profileBlock, opts.restrictionsBlock].filter(Boolean).join("\n\n");

  // Vérité terrain déterministe : quelles restrictions de l'utilisateur chaque
  // produit contient RÉELLEMENT (mêmes règles que les fiches). L'IA DOIT s'y
  // tenir et ne jamais inventer « aucun ingrédient interdit ».
  const detA = opts.detectedA ?? [];
  const detB = opts.detectedB ?? [];
  const restrictionTruth = opts.restrictionsBlock
    ? [
        "RESTRICTIONS DE L'UTILISATEUR RÉELLEMENT PRÉSENTES (détection déterministe = VÉRITÉ ABSOLUE, ne la contredis JAMAIS) :",
        `- ${a.name} : ${detA.length ? detA.join(", ") : "aucune de ses restrictions"}`,
        `- ${b.name} : ${detB.length ? detB.join(", ") : "aucune de ses restrictions"}`,
        "RÈGLE : pour toute mention d'ingrédient interdit / de restriction de l'utilisateur, base-toi UNIQUEMENT sur cette liste. N'écris JAMAIS qu'un produit « ne contient aucun ingrédient interdit dans votre liste » (ni équivalent) s'il apparaît ci-dessus avec des restrictions. Quand un produit contient des restrictions, mentionne-le clairement en langage courant.",
      ].join("\n")
    : "";

  const system =
    "Tu es un conseiller cosmétique bienveillant qui s'adresse directement à l'utilisateur. " +
    "Vocabulaire accessible à tous, de 15 à 80 ans — zéro jargon scientifique. " +
    "INTERDIT dans portraitA et portraitB : les noms d'ingrédients INCI en majuscules " +
    "(ALUMINUM CHLOROHYDRATE, DIMETHICONE, PARFUM, etc.). Traduis toujours en français courant : " +
    "'anti-transpirant puissant', 'silicone', 'parfum de synthèse', 'conservateur'. " +
    "INTERDIT partout : 'à tester', 'à utiliser avec précaution', 'recommandé', 'déconseillé', " +
    "'il vaut mieux', 'on vous conseille'. Tu informes UNIQUEMENT avec 'peut + conséquence' " +
    "(ex : 'peut irriter', 'peut boucher les pores', 'peut provoquer des rougeurs'). " +
    "Tu n'écris JAMAIS \"X est mieux que Y\" ou \"X est meilleur\". " +
    "Tu utilises TOUJOURS les vrais noms des produits, JAMAIS \"produit A\" / \"produit B\". " +
    "RÈGLE DE PERTINENCE (capitale) : déduis d'abord le TYPE de produit d'après son nom et ses ingrédients. " +
    "N'utilise le type de peau et les préoccupations cutanées (peau grasse, sèche, sensible, acné, points noirs…) " +
    "QUE pour un produit qui s'applique sur la peau du visage ou du corps (soin, crème, nettoyant visage, sérum, maquillage…). " +
    "Pour un produit qui ne s'applique PAS sur la peau du visage/corps (dentifrice, bain de bouche, produit capillaire, déodorant, etc.), " +
    "IGNORE totalement le type de peau et l'acné : raisonne UNIQUEMENT sur les critères propres à ce produit " +
    "(ex : dentifrice → fluor, sensibilité dentaire, blancheur, caractère abrasif ; shampoing → type de cheveux, cuir chevelu). " +
    "Une allergie/restriction de l'utilisateur ne compte QUE si un ingrédient réellement concerné est présent dans le produit. " +
    "Ne force jamais un critère de profil qui n'a aucun rapport avec le produit comparé. " +
    NO_LONG_DASHES_RULE + " " +
    "Pas de marketing, pas d'emoji, pas de conseil médical. " +
    "Tu retournes UNIQUEMENT un objet JSON valide, sans markdown, sans texte autour.";

  const namePrefix = firstName ? `${firstName}, ` : "";

  const portraitInstruction = (productName: string) =>
    `1 à 2 phrases. Commence par "${namePrefix}${productName}" (utilise le vrai nom). ` +
    `Décris ce que fait concrètement ce produit (son rôle : protège, nettoie, hydrate…) ` +
    `puis cite son principal point d'attention en langage courant avec 'peut + conséquence'. ` +
    (profileSection
      ? `Si le produit contient un ingrédient réellement problématique pour le profil fourni ET pertinent pour ce type de produit, dis-le explicitement ; sinon n'évoque pas le profil.`
      : `Reste général ; ne mentionne le type de peau que si le produit s'applique sur la peau.`);

  const commonInstruction =
    `1 à 2 phrases. Mentionne UN point positif ET UN point négatif que les deux produits partagent. ` +
    `Utilise 'peut + conséquence' pour les points négatifs. En langage courant, ` +
    `pas de noms INCI. Tu peux écrire "les deux" ou citer les noms.`;

  const howToChooseInstruction = profileSection
    ? `1 à 2 phrases${firstName ? ` pour ${firstName}` : ""} qui expliquent quel produit lui correspond le mieux et pourquoi. ` +
      `APPLIQUE LA RÈGLE DE PERTINENCE : n'invoque le type de peau / les préoccupations cutanées (peau grasse, acné…) QUE si le produit s'applique sur la peau du visage/corps ; ` +
      `sinon (dentifrice, bain de bouche, capillaire…) choisis sur des critères propres à ce produit et n'évoque NI le type de peau NI l'acné. ` +
      `Ne cite une allergie/restriction que si un ingrédient concerné est réellement présent. ` +
      `Utilise 'peut + conséquence'. JAMAIS 'meilleur', 'recommandé', 'à éviter'. Toujours les vrais noms.`
    : `1 à 2 phrases qui expliquent à qui s'adresse chacun des deux produits (type d'usage). ` +
      `N'évoque le type de peau que si le produit s'applique sur la peau. ` +
      `Ex : 'Si tu transpires beaucoup, ${a.name} bloque plus efficacement.' JAMAIS 'meilleur'. Toujours les vrais noms.`;

  const user = `Voici les données de deux produits à comparer. Rédige 4 champs courts.

${sideBlock("PRODUIT 1", a)}

${sideBlock("PRODUIT 2", b)}

NOMS À UTILISER DANS LE TEXTE (verbatim) :
- Produit 1 : "${a.name}"
- Produit 2 : "${b.name}"
${firstName ? `\nPRÉNOM DE L'UTILISATEUR : ${firstName}\n` : ""}${profileSection ? `\n${profileSection}\n` : ""}${restrictionTruth ? `\n${restrictionTruth}\n` : ""}
JSON avec exactement ces 5 clés :

{
  "portraitA": "${portraitInstruction(a.name)}",
  "portraitB": "${portraitInstruction(b.name)}",
  "common": "${commonInstruction}",
  "howToChoose": "${howToChooseInstruction}",
  "winner": "UNIQUEMENT la lettre A ou B (rien d'autre) : le produit qui correspond globalement le mieux à cet utilisateur d'après ton 'howToChoose'. Tu DOIS choisir A ou B, jamais vide, jamais 'égalité'. A = ${a.name}. B = ${b.name}. Ce champ est une donnée machine, pas une phrase, et n'apparaîtra jamais tel quel à l'utilisateur."
}

CONTRAINTES ABSOLUES
- JSON valide uniquement, rien d'autre.
- 1 à 2 phrases max par champ texte, jamais de liste à puces.
- Zéro nom INCI en majuscules dans portraitA et portraitB.
- Zéro 'à tester', 'à utiliser avec précaution', 'recommandé', 'déconseillé' dans les champs texte.
- Zéro 'produit A' / 'produit B' / 'A' / 'B' comme étiquette dans les champs texte (le champ 'winner' est la SEULE exception, il vaut exactement "A" ou "B").
- Ne cite pas les notes /20, ne mentionne pas 'score' ou 'note'.
- Restrictions : n'affirme JAMAIS « aucun ingrédient interdit dans votre liste » (ni équivalent) si la liste 'RESTRICTIONS RÉELLEMENT PRÉSENTES' montre des restrictions pour un produit ; reflète fidèlement cette liste.`;

  return { system, user };
}

function tryParse(raw: string): CompareInsights | null {
  if (!raw) return null;
  let s = raw.trim();
  if (s.startsWith("```")) {
    s = s.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  }
  try {
    const obj = JSON.parse(s) as Partial<CompareInsights>;
    if (
      typeof obj.portraitA === "string" &&
      typeof obj.portraitB === "string" &&
      typeof obj.common === "string" &&
      typeof obj.howToChoose === "string"
    ) {
      return {
        portraitA: stripLongDashes(obj.portraitA),
        portraitB: stripLongDashes(obj.portraitB),
        common: stripLongDashes(obj.common),
        howToChoose: stripLongDashes(obj.howToChoose),
        winner: obj.winner === "A" || obj.winner === "B" ? obj.winner : undefined,
      };
    }
  } catch {
    // fallthrough
  }
  return null;
}

async function callMistralFallback(
  a: CompareSideInput,
  b: CompareSideInput,
  profileOpts: ProfileOpts = {},
): Promise<CompareInsights | null> {
  if (!hasMistral()) return null;
  const { system, user } = buildPrompt(a, b, profileOpts);
  const content = await mistralChat({
    temperature: 0.5,
    maxTokens: 700,
    responseFormat: { type: "json_object" },
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  });
  return tryParse(content);
}

export async function generateCompareInsights(
  a: CompareSideInput,
  b: CompareSideInput,
  opts: { userId?: string | null } & ProfileOpts = {},
): Promise<CompareInsights | null> {
  const profileOpts: ProfileOpts = {
    profileBlock: opts.profileBlock ?? null,
    restrictionsBlock: opts.restrictionsBlock ?? null,
    firstName: opts.firstName ?? null,
    detectedA: opts.detectedA ?? [],
    detectedB: opts.detectedB ?? [],
  };

  // Cache user-specific quand un profil est présent, global sinon. On inclut la
  // détection déterministe des restrictions → une détection différente (donc un
  // texte différent) ne réutilise pas un ancien cache.
  let profileFingerprint: string | undefined;
  if (profileOpts.profileBlock || profileOpts.restrictionsBlock) {
    const raw =
      (profileOpts.profileBlock ?? "") + "|" + (profileOpts.restrictionsBlock ?? "") +
      "|A:" + (profileOpts.detectedA ?? []).join(",") + "|B:" + (profileOpts.detectedB ?? []).join(",");
    profileFingerprint = (await sha256Hex(raw)).slice(0, 16);
  }
  const cacheKey = await makeCacheKey(a, b, profileFingerprint);

  const cached = await getCached<CompareInsights>(cacheKey);
  if (cached?.portraitA && cached?.portraitB) return cached;

  if (!hasOpenAI() && !hasMistral()) return null;

  const { system, user } = buildPrompt(a, b, profileOpts);

  try {
    const result = await callWithFallback<CompareInsights | null>({
      feature: "compare",
      userId: opts.userId ?? null,
      personnel: Boolean(profileOpts.profileBlock || profileOpts.restrictionsBlock || profileOpts.firstName) ||
        Boolean(profileOpts.detectedA?.length || profileOpts.detectedB?.length),
      timeoutMs: 18_000,
      primary: async (ia) => {
        if (!hasOpenAI()) throw new Error("openai disabled");
        const resp = await ia.chat.completions.create({
          model: AI_MODEL,
          temperature: 0.5,
          max_tokens: 700,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        });
        return {
          value: tryParse(resp.choices?.[0]?.message?.content ?? ""),
          tokensIn: resp.usage?.prompt_tokens,
          tokensOut: resp.usage?.completion_tokens,
        };
      },
      fallback: async () => ({
        value: await callMistralFallback(a, b, profileOpts),
        provider: "mistral",
      }),
    });

    if (result) {
      void setCached(cacheKey, result);
    }
    return result;
  } catch {
    return null;
  }
}
