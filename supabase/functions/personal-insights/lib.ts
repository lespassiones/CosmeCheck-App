/**
 * personal-insights/lib.ts : génère 3 encarts PERSONNALISÉS (titre + description
 * + ton couleur) à partir d'une analyse INCI et du PROFIL complet de
 * l'utilisateur (objectifs, préoccupations, type de peau, allergies,
 * restrictions). Remplace l'ancienne « synthèse » par 3 blocs courts et
 * actionnables.
 *
 * Réutilise l'infra de la fonction `synthesis` (profil + restrictions +
 * checkRestrictions) et le client IA mutualisé (_shared/aiClient).
 *
 * Sortie : JSON STRICT { goals, skin, watch }, chaque bloc =
 *   { title: string, description: string, tone: "vert"|"ambre"|"rouge"|"neutre" }
 *
 * DÉGRADE GRACIEUSEMENT : sans clé IA → renvoie null (l'appelant gère).
 */
import {
  AI_MODEL,
  callWithFallback,
  getCached,
  hasMistral,
  hasOpenAI,
  mistralChat,
  MISTRAL_MODEL,
  setCached,
  sha256Hex,
} from "../_shared/aiClient.ts";
import { stripLongDashes } from "../_shared/sanitize.ts";
import { buildPrompt, PERSONAL_PROMPT_VERSION, type PersonalInput } from "./prompt.ts";
import {
  alignWatchWithBreakdown,
  majorityByIngredient,
  negativeSubtitle,
  plainAgainstName,
  sameAgainst,
  type CompatBreakdown,
  type CompatTone,
} from "./compat.ts";
import { CALCUL, type Score } from "./score.ts";
import { type ZoneContextLike, zoneKey } from "./productContext.ts";
import { accorderLiens, direPrecisions, type Lien, lireLiens, precisionsDuProfil } from "./precisions.ts";
import { againstFitsUsage, needFitsZone } from "./relevance.ts";

// buildPrompt / PersonalInput / PERSONAL_PROMPT_VERSION vivent dans prompt.ts
// (pur, sans dépendance Deno) pour être testables en Jest. Ré-exportés ici pour
// conserver l'API historique du module.
export { buildPrompt, PERSONAL_PROMPT_VERSION } from "./prompt.ts";
export type { PersonalInput } from "./prompt.ts";

export type Tone = "vert" | "ambre" | "rouge" | "neutre";
export type Block = { title: string; description: string; tone: Tone };
export type PersonalBlocks = { goals: Block; skin: Block; watch: Block };

// ─── Score de compatibilité (juil 2026) ──────────────────────────────────────
// Les fonctions PURES (labels, tons, plafonds) vivent dans ./compat.ts (testable
// Jest). Ici : les types de sortie + le glue LLM (coerce + subtitle).
export type Compatibility = {
  score: number; // 0-100, entier
  label: string; // 1 des 10 paliers (dérivé du score → déterministe)
  tone: CompatTone; // couleur de l'anneau (dérivée du score)
  subtitle: string; // phrase IA affichée sous le score
  relevance: "personal" | "product_only";
  /** Détail affichable (base qualité + lignes signées). Absent sur l'ancien persisté. */
  breakdown?: CompatBreakdown;
};
export type PersonalResult = { blocks: PersonalBlocks; compatibility: Compatibility | null };

// Ce que l'IA dit de la compatibilité : des mots, jamais un point (`score.ts`). Ses
// contre-indications servent au bloc « à surveiller ».
type RawAgainst = { ingredient: string; need: string };
type RawCompat = {
  against: RawAgainst[];
  subtitle: string;
  relevance: "personal" | "product_only";
};

/**
 * Clé de cache : ingrédients + profil + restrictions + ZONE/USAGE + catégorie +
 * version de prompt + version du calcul. Sans la zone, un même INCI rangé en shampooing puis en gel
 * douche aurait partagé les mêmes blocs (et les mêmes règles de peau).
 */
export async function makePersonalCacheKey(input: PersonalInput): Promise<string> {
  const list = input.enriched
    .map((r) => `${(r.name ?? r.input_raw).trim().toUpperCase()}:${r.color_rating ?? "?"}${r.restriction_reason ? ":R" : ""}`)
    .join("|");
  const profileKey = input.profileBlock ? `|prof=${(await sha256Hex(input.profileBlock)).slice(0, 12)}` : "";
  const resKey = input.restrictionsBlock ? `|res=${(await sha256Hex(input.restrictionsBlock)).slice(0, 12)}` : "";
  const zone = `|zone=${zoneKey(input.productContext)}|cat=${(input.category ?? "").trim().toLowerCase()}|po=${input.productOnly ? 1 : 0}`;
  const hash = (await sha256Hex(`${list}${profileKey}${resKey}${zone}|v=${PERSONAL_PROMPT_VERSION}|calcul=${CALCUL}`)).slice(0, 32);
  return `personal-insights:${hash}`;
}

/**
 * Clé profil (persistée sur la ligne) : régénère (GRATUITEMENT, cf. index.ts) si
 * le profil de la zone, les restrictions, la zone/l'usage résolus ou la version
 * de prompt changent.
 */
export async function profileSignature(
  profileBlock: string | null,
  restrictionsBlock: string | null,
  productContext?: ZoneContextLike | null,
): Promise<string> {
  const p = profileBlock ? await sha256Hex(profileBlock) : "noprofile";
  const r = restrictionsBlock ? await sha256Hex(restrictionsBlock) : "norestr";
  return `v${PERSONAL_PROMPT_VERSION}:${p.slice(0, 12)}:${r.slice(0, 12)}:${zoneKey(productContext)}`;
}

const TONES: Tone[] = ["vert", "ambre", "rouge", "neutre"];

/**
 * Filet de sécurité « langage grand public » : remplace les noms INCI courants
 * que le LLM pourrait recopier par des catégories compréhensibles. Best-effort.
 */
function plainifyIngredientNames(s: string): string {
  return s
    .replace(/\bglycerine?\b/gi, "glycérine")
    .replace(/\baqua\b/gi, "eau")
    .replace(/salix\s+alba(\s+bark)?(\s+extract)?/gi, "extrait de saule")
    .replace(/butyrospermum\s+parkii(\s+butter)?/gi, "beurre de karité")
    .replace(/sodium\s+hyaluronate|hyaluronic\s+acid/gi, "acide hyaluronique")
    .replace(/niacinamide/gi, "niacinamide")
    .replace(/aloe\s+barbadensis(\s+leaf)?(\s+juice|\s+extract)?/gi, "aloe vera")
    .replace(/sodium\s+(laureth|lauryl)\s+sulfate/gi, "agent lavant sulfaté")
    .replace(/\b(methyl|propyl|butyl|ethyl)paraben\b/gi, "conservateur (parabène)")
    .replace(/(methylchloroiso|methyliso)thiazolinone|phenoxyethanol/gi, "conservateur")
    .replace(/cetearyl\s+alcohol|behentrimonium\s*\w*/gi, "agent adoucissant")
    .replace(/zinc\s+pca/gi, "zinc")
    .replace(/\bpca\b/gi, "")
    .replace(/panthenol/gi, "agent apaisant")
    .replace(/tocopherol/gi, "vitamine E")
    .replace(/dimethicone/gi, "silicone")
    .replace(/glyceryl\s+\w+/gi, "émollient")
    // anti-survente déterministe (« idéal/parfait » → « adapté/très bon »)
    .replace(/\bidéales\b/gi, "adaptées")
    .replace(/\bidéaux\b/gi, "adaptés")
    .replace(/\bidéale\b/gi, "adaptée")
    .replace(/\bidéal\b/gi, "adapté")
    .replace(/\bparfaites\b/gi, "très bonnes")
    .replace(/\bparfaits\b/gi, "très bons")
    .replace(/\bparfaite\b/gi, "très bonne")
    .replace(/\bparfait\b/gi, "très bon")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([.,;:])/g, "$1")
    .trim();
}

function coerceBlock(raw: unknown, fallbackTitle: string): Block | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const title = typeof o.title === "string" ? plainifyIngredientNames(stripLongDashes(o.title)).slice(0, 60) : "";
  const description = typeof o.description === "string" ? plainifyIngredientNames(stripLongDashes(o.description)).slice(0, 200) : "";
  let tone = typeof o.tone === "string" ? (o.tone.trim().toLowerCase() as Tone) : "neutre";
  if (!TONES.includes(tone)) tone = "neutre";
  if (!title && !description) return null;
  return { title: title || fallbackTitle, description, tone };
}

/**
 * Invariants DURS appliqués côté code (le LLM est stochastique) :
 *  - watch ne peut JAMAIS être « rien à surveiller » s'il y a orange/rouge/restriction ;
 *    tone watch = rouge (rouge|restriction), ambre (orange seul), vert (rien).
 *  - tone goals borné par les couleurs : rouge si (rouge|>=3 orange), jamais vert si orange/rouge.
 */
function enforceInvariants(
  blocks: PersonalBlocks,
  ctx: {
    orange: number;
    red: number;
    restrictionHit: boolean;
    signalCats: string[];
    scoreTone?: string | null;
  },
): PersonalBlocks {
  const { orange, red, restrictionHit, signalCats, scoreTone } = ctx;
  const concerns = red > 0 || orange > 0 || restrictionHit;

  blocks.watch.tone = red > 0 || restrictionHit ? "rouge" : orange > 0 ? "ambre" : "vert";
  if (
    concerns &&
    /rien\s+à\s+surveiller|aucun\s+ingrédient|rien\s+à\s+signaler/i.test(
      `${blocks.watch.title} ${blocks.watch.description}`,
    )
  ) {
    blocks.watch.title = "Ingrédients à surveiller";
    blocks.watch.description = signalCats.length
      ? `Surveille : ${signalCats.join(", ")}.`
      : `Surveille ${orange + red} ingrédient(s) de cette composition.`;
  }

  if (red > 0 || orange >= 3) blocks.goals.tone = "rouge";
  else if (orange > 0 && blocks.goals.tone === "vert") blocks.goals.tone = "ambre";
  // Ancrage note globale : produit BIEN noté (vert) sans orange ni rouge -> goals
  // ne peut pas rester gris/ambre (contredirait la pastille verte). Un jaune seul
  // ne dégrade pas. Le prompt garantit déjà un TEXTE positif dans ce cas.
  else if (scoreTone === "green" && orange === 0 && red === 0 && blocks.goals.tone !== "vert") {
    blocks.goals.tone = "vert";
  }

  // description watch jamais vide
  if (!blocks.watch.description || !blocks.watch.description.trim()) {
    blocks.watch.description = concerns
      ? signalCats.length
        ? `Surveille : ${signalCats.join(", ")}.`
        : "Garde un œil sur certains ingrédients de cette composition."
      : "Rien d'inquiétant pour toi dans cette composition.";
  }
  return blocks;
}

/** Valide/normalise l'objet compatibility renvoyé par le LLM. */
function coerceCompatibility(raw: unknown): RawCompat | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const relevance = o.relevance === "product_only" ? "product_only" : "personal";
  const subtitle = typeof o.subtitle === "string"
    ? plainifyIngredientNames(stripLongDashes(o.subtitle)).replace(/[.\s]+$/, "").slice(0, 90)
    : "";
  const cleanShort = (s: unknown, max: number): string =>
    typeof s === "string" ? plainifyIngredientNames(stripLongDashes(s)).trim().slice(0, max) : "";
  const against: RawAgainst[] = Array.isArray(o.against)
    ? (o.against as unknown[])
      .map((m): RawAgainst | null => {
        if (!m || typeof m !== "object") return null;
        const mm = m as Record<string, unknown>;
        const ingredient = cleanShort(mm.ingredient, 40);
        const need = cleanShort(mm.need, 60);
        if (!ingredient || !need) return null;
        return { ingredient, need };
      })
      .filter((m): m is RawAgainst => m !== null)
      .slice(0, 15)
    : [];
  return { against, subtitle, relevance };
}

/**
 * Le score du code (`score.ts`), et la phrase écrite dessous : celle de l'IA, ou la nôtre
 * quand elle dirait du bien d'un produit qui ne va pas.
 */
export function habiller(calcul: Score, phrase: string, ctx: {
  productOnly: boolean;
  orange: number;
  red: number;
  /** Avant le tri avec ce qu'elle évite : une allergie se dit toujours. */
  forcedAgainst?: { name: string; need: string }[];
}): Compatibility {
  const { score, label, tone, breakdown, contre } = calcul;
  const relevance = ctx.productOnly ? "product_only" : "personal";
  // Score < 60 → sous-titre NÉGATIF déterministe (jamais un bénéfice sous un
  // score faible). Sinon : sous-titre IA (avec repli neutre).
  const negative = negativeSubtitle({
    score,
    restrictionLabels: calcul.restrictionLabels,
    inferredCount: calcul.inferredLabels.length,
    against: contre,
    orange: ctx.orange,
    red: ctx.red,
    productOnly: ctx.productOnly,
  });
  const qualite = "d'après la qualité de la composition";
  let subtitle = negative ?? (phrase.trim() ? phrase : ctx.productOnly ? qualite : "d'après ton profil");
  // FILET product_only : l'IA n'a pas le droit d'attribuer un besoin personnel
  // à un produit hors profil (« ton besoin d'hydratation buccale » sur profil
  // vide, vu en campagne E2E). Le sous-titre négatif (<60), lui, est légitime.
  if (!negative && ctx.productOnly && /\b(ton|ta|tes)\b/i.test(subtitle)) subtitle = qualite;
  // FILET allergie : si une contre-indication forcée vient d'une allergie
  // déclarée, elle PRIME sur un sous-titre IA positif (même à score ≥ 60). Aussi
  // quand l'ingrédient est déjà compté parmi ce qu'elle évite.
  const allergyHit = (ctx.forcedAgainst ?? []).find((f) => f.need.startsWith("ton allergie"));
  if (!negative && allergyHit) {
    subtitle = `${plainAgainstName(allergyHit.name).toLowerCase()} présent malgré ${allergyHit.need}`;
  }
  return { score, label, tone, subtitle, relevance, breakdown };
}

/**
 * Ce que l'IA déconseille en plus du calcul (« rétinol, pour ta grossesse ») : dit dans le
 * bloc « à surveiller », sans retirer de points. Ni hors de la zone, ni ce qui est déjà
 * compté, ni le contraire d'un bon point écrit dans le détail.
 */
export function aussiASurveiller(against: readonly RawAgainst[], calcul: Score, zone: ZoneContextLike | null): RawAgainst[] {
  const dits = [...calcul.contre.map((c) => c.name), ...calcul.restrictionLabels, ...calcul.inferredLabels];
  const bons = calcul.breakdown.lines.filter((l) => l.points > 0).map((l) => l.label.toLowerCase());
  return against
    .filter((a) => !/restriction/i.test(a.need))
    .filter((a) => !zone || (needFitsZone(a.need, zone) && againstFitsUsage(a.ingredient, zone)))
    .filter((a) => !dits.some((d) => sameAgainst(d, a.ingredient)) && !bons.some((b) => b.includes(a.ingredient.toLowerCase())));
}

type Lecture = { blocks: PersonalBlocks; compat: RawCompat | null; liens: Lien[] };

function parsePersonal(raw: string | null): Lecture | null {
  if (!raw) return null;
  let jsonText = raw.trim();
  // Robustesse : extraire le 1er objet JSON si le modèle a ajouté du texte.
  const first = jsonText.indexOf("{");
  const last = jsonText.lastIndexOf("}");
  if (first > 0 || last < jsonText.length - 1) {
    if (first >= 0 && last > first) jsonText = jsonText.slice(first, last + 1);
  }
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(jsonText) as Record<string, unknown>;
  } catch {
    return null;
  }
  const goals = coerceBlock(obj.goals, "Tes objectifs");
  const skin = coerceBlock(obj.skin, "À quoi ça sert");
  const watch = coerceBlock(obj.watch, "À surveiller pour toi");
  if (!goals || !skin || !watch) return null;
  return { blocks: { goals, skin, watch }, compat: coerceCompatibility(obj.compatibility), liens: lireLiens(obj.precisions) };
}

export async function generatePersonalBlocks(input: PersonalInput): Promise<PersonalResult | null> {
  const cacheKey = await makePersonalCacheKey(input);
  const cached = await getCached<PersonalResult>(cacheKey);
  if (cached?.blocks?.goals && cached.blocks.skin && cached.blocks.watch) return cached;

  if (!hasOpenAI() && !hasMistral()) return null;

  const { system, user } = buildPrompt(input);

  try {
    const parsed = await callWithFallback<Lecture | null>({
      feature: "personal-insights",
      userId: input.userId ?? null,
      personnel: true,
      timeoutMs: 25_000,
      primary: async (ia) => {
        if (!hasOpenAI()) throw new Error("openai disabled");
        // SELF-CONSISTENCY (assurance user) : 3 appels EN PARALLÈLE (seeds
        // distincts, température basse mais non nulle pour que le vote serve),
        // puis consensus MAJORITAIRE 2/3 sur against. Les blocs
        // texte viennent du premier run valide. Coût ×3 à
        // la PREMIÈRE génération uniquement (le cache fige le consensus).
        const callOnce = (seed: number) =>
          ia.chat.completions.create({
            model: AI_MODEL,
            temperature: 0.2,
            seed,
            max_tokens: 900,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
          });
        const settled = await Promise.allSettled(
          // Au relais (Claude), une seule lecture : pas de vote, trois fois moins cher.
          (ia.relais ? [11] : [11, 23, 37]).map(callOnce),
        );
        let tokensIn = 0;
        let tokensOut = 0;
        const runs: Lecture[] = [];
        for (const s of settled) {
          if (s.status !== "fulfilled") continue;
          tokensIn += s.value.usage?.prompt_tokens ?? 0;
          tokensOut += s.value.usage?.completion_tokens ?? 0;
          const p = parsePersonal(s.value.choices?.[0]?.message?.content ?? null);
          if (p) runs.push(p);
        }
        // Tous les appels OpenAI ont échoué (ex. quota 429) → on THROW pour que
        // callWithFallback bascule sur le FALLBACK MISTRAL. Auparavant on renvoyait
        // `null` (une « réussite » vide) → le fallback était shunté → 503. (fix 27 juil 2026)
        // On relance la vraie erreur : elle dit si OpenAI est hors service (relais).
        if (!runs.length) throw settled.find((s) => s.status === "rejected")?.reason ?? new Error("openai_all_failed");
        const compats = runs.map((r) => r.compat).filter((c): c is RawCompat => c !== null);
        const compat: RawCompat | null = compats.length
          ? {
            against: majorityByIngredient(compats.map((c) => c.against)).slice(0, 15),
            subtitle: compats[0].subtitle,
            relevance: compats[0].relevance,
          }
          : null;
        return { value: { blocks: runs[0].blocks, compat, liens: accorderLiens(runs.map((r) => r.liens)) }, tokensIn, tokensOut };
      },
      fallback: async () => {
        if (!hasMistral()) return { value: null, provider: "mistral" as const };
        const raw = await mistralChat({
          model: MISTRAL_MODEL,
          temperature: 0.2,
          maxTokens: 900,
          messages: [
            { role: "system", content: `${system}\n\nRéponds UNIQUEMENT avec l'objet JSON, rien d'autre.` },
            { role: "user", content: user },
          ],
        });
        return { value: parsePersonal(raw), provider: "mistral" as const };
      },
    });

    if (!parsed) return null;
    const orange = input.counts.Orange ?? 0;
    const red = input.counts.Rouge ?? 0;
    const blocks = enforceInvariants(parsed.blocks, {
      orange,
      red,
      scoreTone: input.scoreTone ?? null,
      restrictionHit: input.restrictionMatches.length > 0 || (input.inferredRestrictionMatches?.length ?? 0) > 0,
      signalCats: [
        ...new Set(input.restrictionMatches.map((m) => m.label).filter(Boolean)),
        ...new Set((input.inferredRestrictionMatches ?? []).map((m) => m.label).filter(Boolean)),
        ...new Set(
          input.enriched
            .filter((r) => r.color_rating === "Orange" || r.color_rating === "Rouge")
            .map((r) => r.primary_function)
            .filter((f): f is string => Boolean(f)),
        ),
      ],
    });
    const { calcul } = input;
    const compatibility = habiller(calcul, parsed.compat?.subtitle ?? "", {
      productOnly: input.productOnly === true,
      orange,
      red,
      forcedAgainst: input.forcedAgainst,
    });
    // Des points retirés pour un ingrédient, ou une mise en garde = jamais « Rien à surveiller ».
    const garde = input.productOnly ? [] : aussiASurveiller(parsed.compat?.against ?? [], calcul, input.productContext ?? null);
    blocks.watch = alignWatchWithBreakdown(blocks.watch, {
      base: 0,
      lines: [...calcul.breakdown.lines, ...garde.map((g) => ({ label: `${g.ingredient} : à éviter pour ${g.need}`, points: -1 }))],
    });
    // « peau mature » : reprise dans l'avis, avec son lien ou en disant qu'il n'y en a pas.
    blocks.goals.description = direPrecisions(
      blocks.goals.description,
      precisionsDuProfil(input.profileBlock),
      parsed.liens.map((l) => ({ ...l, pourquoi: plainifyIngredientNames(stripLongDashes(l.pourquoi)).slice(0, 110) })),
      input.enriched.length,
    );
    const result: PersonalResult = { blocks, compatibility };
    void setCached(cacheKey, result);
    return result;
  } catch {
    return null;
  }
}
