/**
 * Edge Function `routine-smart-suggest` — moteur UNIQUE des « Suggestions
 * intelligentes » (routine), partagé mobile + web pour garantir la parité.
 *
 * Contrat :
 *   - Le client envoie TOUS les produits de la routine (analysisId, name, ean,
 *     category, counts {vert,jaune,orange,rouge}, cappedScore, restrictedCount).
 *   - Le serveur décide QUI reçoit une suggestion (règle ci-dessous), résout la
 *     catégorie, récupère des alternatives (RPC catégorie exacte), filtre
 *     (restrictions + zone verte + strictement meilleur), puis l'IA choisit LA
 *     meilleure pour CE profil et donne un « pourquoi pour toi ».
 *   - DEUXIÈME TOUR (garantie qualité) : avant d'afficher/débiter, un contrôle IA
 *     indépendant vérifie que l'alternative choisie répond au MÊME besoin d'usage
 *     que le produit actuel (basé sur les NOMS, pas la catégorie catalogue qui peut
 *     être fausse). Incompatible → aucune suggestion (0 crédit). En complément,
 *     best_index=0 de l'IA de classement (type manifestement différent) est respecté.
 *
 * Règle de sélection (qualifie pour une suggestion) :
 *   1. orange > 0 OU rouge > 0            → toujours (obligatoire)
 *   2. sinon, ingrédient restreint présent → toujours
 *   3. sinon (vert/jaune only)            → seulement si jaune > vert
 *   (vert ≥ jaune et rien de restreint → déjà bon, aucune suggestion)
 *   (garder YELLOW_DOMINANCE_FACTOR EN PHASE avec mobile lib/routine/qualify.ts)
 *
 * Crédits & cache (SERVEUR, autoritatif) :
 *   - Cache par produit : table cosme_check.routine_suggestions
 *     (user_id, analysis_id, profile_sig). profile_sig = empreinte profil+restrictions.
 *   - 1 crédit débité par produit RÉELLEMENT généré (alternative trouvée).
 *   - Déjà en cache → renvoyé tel quel, 0 crédit. Profil changé (sig différent) →
 *     régénéré (et re-débité). Crédits épuisés → produits restants renvoyés `locked`.
 */
import { profilPourIA } from "../_shared/accordSante.ts";
import { avecRegle, lignesTextes, MAX_PRECISIONS } from "../_shared/textesLibres.ts";
import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { gate } from "../_shared/gate.ts";
import { serviceClient } from "../_shared/auth.ts";
import {
  AI_MODEL,
  callWithFallback,
  hasMistral,
  hasOpenAI,
  mistralChat,
} from "../_shared/aiClient.ts";
import {
  type CategoryPlan,
  productTypeToCategoryPrefix,
  resolveCategoryPlan,
} from "./categoryResolve.ts";
import {
  affinityRank,
  classifyFormulation,
  formulationAffinity,
  type Galenic,
  GALENIC_LABEL_FR,
  splitInci,
} from "../_shared/formulation.ts";

type Counts = { vert: number; jaune: number; orange: number; rouge: number };

type ReqItem = {
  analysisId: string;
  name: string;
  ean: string | null;
  category: string | null; // category_precise côté client (fallback)
  /** Type produit STRUCTURÉ de l'analyseur (ex. « Nettoyant visage ») — signal
   *  de catégorie prioritaire sur la classification par nom (peu fiable). */
  productType: string | null;
  /** Ingrédients INCI du produit (noms triés par position, envoyés par le client
   *  depuis result_json.items) : servent au filtre de FORME GALÉNIQUE. Absents
   *  (ancien client) : repli sur ingredients_text du catalogue via l'EAN. */
  ingredients: string[] | null;
  counts: Counts;
  cappedScore: number;
  restrictedCount: number;
};

type AltOut = {
  ean: string;
  brand: string | null;
  name: string | null;
  image_url: string | null;
  score: number;
  score_label: string;
  score_tone: string;
  ingredients_text: string | null;
};

/** Libellé + ton depuis la note (convention unique : ≥13 vert). */
function scoreLabelTone(s: number): { label: string; tone: string } {
  if (s >= 17) return { label: "Très bien", tone: "green" };
  if (s >= 13) return { label: "Bien", tone: "green" };
  if (s >= 9) return { label: "Moyen", tone: "amber" };
  if (s >= 5) return { label: "Faible", tone: "orange" };
  return { label: "Faible", tone: "rose" };
}

type SuggestionOut = {
  analysisId: string;
  productName: string;
  productScore: number;
  /** Photo du produit de la routine (catalogue via EAN), sinon null → placeholder. */
  productImageUrl: string | null;
  dangerColor: "rouge" | "orange" | null;
  alternative: AltOut | null;
  reason: string | null;
  locked: boolean;
};

const EXACT_LIMIT = 50; // candidats catalogue récupérés (par note) avant filtre « propre »
const SHORTLIST = 6; // candidats soumis à l'IA par produit
const GREEN_MIN = 13; // zone verte (« Bien »)
const MAX_ITEMS = 40;

// Version du MOTEUR : incluse dans profile_sig → un changement de logique
// invalide TOUT le cache existant (régénération à la prochaine ouverture, comme
// le bump de clé localStorage côté web). Bumper à chaque évolution de la règle.
// e4 (juil 2026) : résolution de catégorie fiabilisée (product_type prioritaire
// sur la classification par nom + garde-fou de confiance) + réanalyse IA exigeant
// la même FONCTION/bénéfice → invalide les suggestions incohérentes précédentes.
// e5 (sept 2026) : filtre de FORME GALÉNIQUE dans la shortlist (même forme
// d'abord, voisine en repli, opposée écartée), règles de catégorie resynchronisées
// avec le client, prompt IA sans tolérance de texture → invalide le cache e4.
const ENGINE_VERSION = "e5";

// ─── Règle de sélection (À GARDER EN PHASE avec mobile lib/routine/qualify.ts) ─
// Le jaune doit simplement DÉPASSER le vert (jaune > vert) pour un produit sans
// orange/rouge/restriction ; sinon il est déjà bon -> pas de suggestion.
const YELLOW_DOMINANCE_FACTOR = 1.0;
export function qualifiesForSuggestion(c: Counts, restrictedCount: number): boolean {
  if ((c.orange ?? 0) > 0 || (c.rouge ?? 0) > 0) return true;
  if ((restrictedCount ?? 0) > 0) return true;
  return (c.jaune ?? 0) > (c.vert ?? 0) * YELLOW_DOMINANCE_FACTOR;
}

function severity(c: Counts, restrictedCount: number, capped: number): number {
  return (
    (restrictedCount > 0 ? 1000 : 0) +
    (c.rouge ?? 0) * 40 +
    (c.orange ?? 0) * 15 +
    Math.max(0, 20 - (capped ?? 20))
  );
}

function dangerColorOf(c: Counts, restrictedCount: number, capped: number): "rouge" | "orange" | null {
  if ((c.rouge ?? 0) > 0 || restrictedCount > 0 || (capped ?? 20) < 5) return "rouge";
  if ((c.orange ?? 0) > 0) return "orange";
  return null;
}

// ─── Profil + restrictions ──────────────────────────────────────────────────

const SKIN_TYPE_FACE_LABEL: Record<string, string> = {
  seche: "Sèche", mixte: "Mixte", grasse: "Grasse", sensible: "Sensible", normale: "Normale",
};
const SKIN_TYPE_BODY_LABEL: Record<string, string> = {
  seche: "Sèche", tres_seche: "Très sèche / atopique", normale: "Normale",
  sensible: "Sensible / réactive", mixte: "Mixte (zones sèches et grasses)",
};
const SKIN_CONCERN_LABEL: Record<string, string> = {
  acne: "Acné / boutons", rides: "Rides et ridules", taches: "Taches pigmentaires",
  secheresse: "Sécheresse / déshydratation", rougeurs: "Rougeurs", sensibilite: "Sensibilité",
  pores_dilates: "Pores dilatés", exces_sebum: "Excès de sébum / brillance",
  cernes_poches: "Cernes / poches", vergetures_cellulite: "Cellulite / vergetures",
};
const HAIR_CONCERN_LABEL: Record<string, string> = {
  secs: "Secs", gras: "Gras", cuir_chevelu_sensible: "Cuir chevelu sensible / affecté",
  chute: "Chute de cheveux", pellicules: "Pellicules", ternes_cassants: "Cheveux ternes / cassants",
};
const PROFILE_GOAL_LABEL: Record<string, string> = {
  peau_douce: "Peau plus douce", teint_uniforme: "Teint uniforme", attenuer_boutons: "Atténuer les boutons",
  reduire_rides: "Réduire les rides", calmer_rougeurs: "Calmer les rougeurs", hydrater_profondeur: "Hydrater en profondeur",
  reduire_taches: "Réduire les taches", renforcer_barriere: "Renforcer la barrière cutanée",
  adoucir_corps: "Adoucir le corps", reduire_vergetures: "Réduire les vergetures", proteger_soleil: "Protéger du soleil",
  cheveux_brillants: "Cheveux brillants", renforcer_cheveux: "Renforcer les cheveux", definir_boucles: "Définir les boucles",
  cuir_chevelu_sain: "Cuir chevelu sain", reduire_chute: "Réduire la chute", simplifier_routine: "Simplifier la routine",
  decouvrir_clean: "Découvrir des produits clean",
};

type SkinProfile = {
  skinTypeFace?: string; otherSkinTypeFace?: string;
  skinTypeBody?: string; otherSkinTypeBody?: string;
  concerns?: string[]; hairConcerns?: string[];
  goals?: string[];
  allergiesFreeform?: string; otherConcerns?: string; otherHair?: string; otherNotes?: string; otherGoals?: string;
};
type UserRestrictions = { families: string[]; ingredients: { slug: string; name: string }[] };

function str(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t ? t.slice(0, max) : undefined;
}
function strArr(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0) : [];
}

function readSkinProfile(prefs: Record<string, unknown> | null): SkinProfile {
  const raw = (prefs as { skin?: unknown } | null)?.skin;
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const concerns = strArr(r.concerns).map((c) => (c === "anti-age" ? "rides" : c)).filter((c) => c !== "cuir_chevelu" && c !== "cheveux");
  return {
    skinTypeFace: str(r.skinTypeFace, 40),
    otherSkinTypeFace: str(r.otherSkinTypeFace, 120),
    skinTypeBody: str(r.skinTypeBody, 40) ?? str(r.skinType, 40),
    otherSkinTypeBody: str(r.otherSkinTypeBody, 120) ?? str(r.otherSkinType, 120),
    concerns: concerns.length ? concerns : undefined,
    hairConcerns: strArr(r.hairConcerns).length ? strArr(r.hairConcerns) : undefined,
    goals: strArr(r.goals).length ? strArr(r.goals) : undefined,
    allergiesFreeform: str(r.allergiesFreeform, 500),
    otherConcerns: str(r.otherConcerns, 300),
    otherHair: str(r.otherHair, 200),
    otherNotes: str(r.otherNotes, MAX_PRECISIONS),
    otherGoals: str(r.otherGoals, 300),
  };
}

function readUserRestrictions(prefs: Record<string, unknown> | null): UserRestrictions {
  const raw = (prefs as { restrictions?: unknown } | null)?.restrictions;
  if (!raw || typeof raw !== "object") return { families: [], ingredients: [] };
  const r = raw as Record<string, unknown>;
  const families = strArr(r.families).slice(0, 60);
  const ingredients = Array.isArray(r.ingredients)
    ? (r.ingredients as unknown[])
        .map((it) => {
          const o = (it ?? {}) as Record<string, unknown>;
          const name = str(o.name, 120);
          return name ? { slug: str(o.slug, 120) ?? name, name } : null;
        })
        .filter((x): x is { slug: string; name: string } => x !== null)
        .slice(0, 100)
    : [];
  return { families, ingredients };
}

/** Résumé profil pour l'IA (le LLM ne retient que ce qui est pertinent par catégorie). */
function profileSummary(skin: SkinProfile, cite: Record<string, unknown> | null): string {
  const lines: string[] = [];
  if (skin.skinTypeFace) lines.push(`Peau visage : ${SKIN_TYPE_FACE_LABEL[skin.skinTypeFace] ?? skin.skinTypeFace}`);
  if (skin.skinTypeBody) lines.push(`Peau corps : ${SKIN_TYPE_BODY_LABEL[skin.skinTypeBody] ?? skin.skinTypeBody}`);
  if (skin.concerns?.length) lines.push(`Préoccupations peau : ${skin.concerns.map((c) => SKIN_CONCERN_LABEL[c] ?? c).join(", ")}`);
  if (skin.hairConcerns?.length) lines.push(`Cheveux : ${skin.hairConcerns.map((c) => HAIR_CONCERN_LABEL[c] ?? c).join(", ")}`);
  if (skin.goals?.length) lines.push(`Objectifs : ${skin.goals.map((g) => PROFILE_GOAL_LABEL[g] ?? g).join(", ")}`);
  if (cite) lines.push(...lignesTextes(cite));
  if (skin.allergiesFreeform) lines.push(`Allergies : ${skin.allergiesFreeform}`);
  return lines.length ? avecRegle(lines.join(" ; ")) : "Aucune information de profil.";
}

/** Cases que l'empreinte ne lisait pas avant le 01/01/2027. */
function textesAjoutes(prefs: Record<string, unknown> | null): string[] {
  const skin = (prefs?.skin ?? {}) as Record<string, unknown>;
  const parcours = (prefs?.onboarding ?? {}) as Record<string, unknown>;
  return [
    skin.otherHairConcerns, skin.otherGoalsFace, skin.otherGoalsBody, skin.otherGoalsHair, skin.otherGoalsRoutine,
    parcours.otherPains, parcours.otherTried,
  ].filter((t): t is string => typeof t === "string" && t.trim() !== "");
}

/** Empreinte stable profil + restrictions (change → régénération des recos). */
function profileSig(skin: SkinProfile, r: UserRestrictions, autres: string[]): string {
  const canonical = [
    skin.skinTypeFace ?? "", skin.otherSkinTypeFace ?? "",
    skin.skinTypeBody ?? "", skin.otherSkinTypeBody ?? "",
    [...(skin.concerns ?? [])].sort().join(","),
    [...(skin.hairConcerns ?? [])].sort().join(","),
    [...(skin.goals ?? [])].sort().join(","),
    skin.allergiesFreeform ?? "", skin.otherConcerns ?? "", skin.otherHair ?? "", skin.otherNotes ?? "", skin.otherGoals ?? "",
    [...r.families].sort().join(","),
    [...r.ingredients.map((i) => i.name.toLowerCase())].sort().join(","),
    // Vide pour qui n'a pas rempli ces cases : sa clé d'avant reste bonne, aucun crédit repris.
    ...autres,
  ].join("|");
  // FNV-1a 32-bit → hex (suffisant comme clé de cache).
  let h = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    h ^= canonical.charCodeAt(i);
    h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
  }
  return `${ENGINE_VERSION}-${h.toString(16)}-${canonical.length.toString(16)}`;
}

// ─── Alternatives (catégorie exacte) ────────────────────────────────────────

const DIACRITICS_RE = new RegExp("[\\u0300-\\u036f]", "g");
function deburr(s: string): string {
  return s.normalize("NFD").replace(DIACRITICS_RE, "").toLowerCase();
}

type CatalogAlt = {
  ean: string; brand: string | null; name: string | null; category: string | null;
  image_url: string | null; score: number; ingredients_text: string | null;
  count_orange: number; count_rouge: number;
};

// deno-lint-ignore no-explicit-any
type SB = any;

/** Catégorie ET liste INCI catalogue par EAN (1 requête). L'INCI sert de repli
 *  au filtre de forme galénique quand le client n'a pas envoyé les ingrédients. */
async function catalogRowsByEan(
  sb: SB,
  eans: string[],
): Promise<{ categories: Map<string, string>; inci: Map<string, string> }> {
  const categories = new Map<string, string>();
  const inci = new Map<string, string>();
  if (eans.length === 0) return { categories, inci };
  try {
    const { data } = await sb.schema("cosme_check").from("catalog")
      .select("ean, category, ingredients_text").in("ean", eans);
    for (const r of (data as { ean: string; category: string | null; ingredients_text: string | null }[] | null) ?? []) {
      if (r.category && r.category.trim()) categories.set(String(r.ean), r.category.trim());
      if (r.ingredients_text && r.ingredients_text.trim()) inci.set(String(r.ean), r.ingredients_text);
    }
  } catch { /* ignore */ }
  return { categories, inci };
}

/** Photo produit de la routine (catalogue via EAN) — 1 requête pour tous. */
async function imagesByEan(sb: SB, eans: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (eans.length === 0) return out;
  try {
    const { data } = await sb.schema("cosme_check").from("catalog").select("ean, image_url").in("ean", eans);
    for (const r of (data as { ean: string; image_url: string | null }[] | null) ?? []) {
      if (r.image_url && r.image_url.trim()) out.set(String(r.ean), r.image_url.trim());
    }
  } catch { /* ignore */ }
  return out;
}

/** Classification par SIMILARITÉ DE NOM (peu fiable sur les noms marketing) :
 *  renvoie la catégorie gagnante ET son nombre de votes, pour que l'appelant
 *  applique un seuil de confiance (cf. resolveCategoryPlan / MIN_CLASSIFY_VOTES). */
async function classifyByName(sb: SB, name: string): Promise<{ category: string; votes: number } | null> {
  const q = name.trim();
  if (q.length < 3) return null;
  try {
    const { data, error } = await sb.rpc("cosme_check_classify_product_category", { p_query: q });
    if (!error && Array.isArray(data) && data.length > 0) {
      const row = data[0] as { category?: string; votes?: number };
      const cat = row.category?.trim();
      if (cat) return { category: cat, votes: Number(row.votes) || 0 };
    }
  } catch { /* ignore */ }
  return null;
}

function mapCatalogAlt(rows: unknown): CatalogAlt[] {
  if (!Array.isArray(rows)) return [];
  return (rows as Record<string, unknown>[]).map((row) => ({
    ean: String(row.ean ?? ""),
    brand: (row.brand as string | null) ?? null,
    name: (row.name as string | null) ?? null,
    category: (row.category as string | null) ?? null,
    image_url: (row.image_url as string | null) ?? null,
    score: (row.score as number) ?? 0,
    ingredients_text: (row.ingredients_text as string | null) ?? null,
    count_orange: (row.count_orange as number) ?? 0,
    count_rouge: (row.count_rouge as number) ?? 0,
  }));
}

/** Feuille exacte (ex. `hygiene-du-corps/deodorant/anti-transpirant`). */
async function fetchAlternatives(sb: SB, category: string): Promise<CatalogAlt[]> {
  try {
    const { data, error } = await sb.rpc("cosme_check_alternatives_by_category_exact", {
      p_category: category, p_limit: EXACT_LIMIT, p_offset: 0,
    });
    if (error) return [];
    return mapCatalogAlt(data);
  } catch { return []; }
}

/** Catégorie PARENTE = toutes les feuilles sœurs sous le même parent, ex. préfixe
 *  `hygiene-du-corps/deodorant/%`. Sert de repli quand la feuille exacte est
 *  affamée (peu/pas de produits propres) alors que les sœurs en regorgent
 *  (cf. « thin-category-facet-starvation »). */
async function fetchAlternativesByPrefix(sb: SB, prefix: string): Promise<CatalogAlt[]> {
  try {
    const { data, error } = await sb.rpc("cosme_check_alternatives_by_category_prefix", {
      p_prefix: prefix, p_limit: EXACT_LIMIT, p_offset: 0,
    });
    if (error) return [];
    return mapCatalogAlt(data);
  } catch { return []; }
}

/** Préfixe parent d'un chemin de catégorie : `a/b/c` → `a/b/%` (null si pas de parent). */
function parentPrefix(category: string): string | null {
  const parts = category.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  return `${parts.slice(0, -1).join("/")}/%`;
}

function altHitsRestriction(alt: CatalogAlt, r: UserRestrictions): boolean {
  if (!r.ingredients.length) return false;
  const text = deburr(alt.ingredients_text ?? "");
  if (!text) return false;
  return r.ingredients.some((ing) => {
    const needle = deburr(ing.name).trim();
    return needle.length >= 3 && text.includes(needle);
  });
}

/**
 * Shortlist déterministe = 1re « réanalyse » de la recette via les compteurs
 * couleur AUTORITATIFS (product_score_cap : count_orange/count_rouge) + scan des
 * ingrédients explicitement bannis. On ne garde QUE des alternatives réellement
 * PROPRES :
 *   - 0 rouge ET 0 orange (jamais un produit pénalisant, comme le produit actuel) ;
 *   - note ≥ 13 (zone verte « Bien ») ;
 *   - aucun ingrédient nommé restreint par l'utilisateur ;
 *   - EAN ≠ produit lui-même.
 *
 * On NE compare PLUS sur la note brute du produit. Raison : le color cap est
 * neutralisé (lib/analysis/scoreCap.ts) → un produit SALE peut garder une note
 * brute élevée (ex. déo Dove 3 rouge/3 orange mais note 19,2). L'ancien seuil
 * « note_alt > note_produit + 0,5 » privait alors TOUT produit orange/rouge de
 * suggestion (bug « ces produits sont déjà propres »). La propreté (0 orange /
 * 0 rouge) est le vrai critère « mieux ».
 *
 * Exception : quand le produit qualifie UNIQUEMENT par dominance jaune (0 orange,
 * 0 rouge, aucune restriction), on exige une note strictement meilleure pour
 * éviter un remplacement latéral sans gain.
 *
 * FORME GALÉNIQUE (sept 2026, retour bêta « pour une crème dont le premier
 * ingrédient est l'eau, l'alternative doit être une crème dont le premier
 * ingrédient est l'eau ») : quand la forme du produit actuel est connue, les
 * candidats de forme OPPOSÉE sont écartés (pas de savon solide pour un gel
 * douche, pas d'huile pour une crème) ; ceux de MÊME forme passent devant, puis
 * les formes voisines ou inconnues (fail-open). Même logique que le carrousel
 * mobile (lib/analysis/alternativesFormulation.ts).
 *
 * Trié par (affinité de forme, note desc), top SHORTLIST : soumis ensuite à la
 * réanalyse IA.
 */
function shortlist(
  item: ReqItem,
  alts: CatalogAlt[],
  r: UserRestrictions,
  source: Galenic,
): CatalogAlt[] {
  const pureYellow =
    (item.counts.orange ?? 0) === 0 &&
    (item.counts.rouge ?? 0) === 0 &&
    (item.restrictedCount ?? 0) === 0;
  return alts
    .filter((a) => a.ean && a.ean !== item.ean)
    .filter((a) => (a.count_rouge ?? 0) === 0 && (a.count_orange ?? 0) === 0)
    .filter((a) => a.score >= GREEN_MIN)
    .filter((a) => !pureYellow || a.score > item.cappedScore)
    .filter((a) => !altHitsRestriction(a, r))
    .map((a) => ({ a, rank: affinityRank(formulationAffinity(source, altGalenic(a))) }))
    .filter((x) => x.rank < 2)
    .sort((x, y) => x.rank - y.rank || y.a.score - x.a.score)
    .slice(0, SHORTLIST)
    .map((x) => x.a);
}

/** Forme galénique d'un candidat, calculée une fois par EAN (requête courante). */
const altGalenicCache = new Map<string, Galenic>();
function altGalenic(a: CatalogAlt): Galenic {
  const hit = altGalenicCache.get(a.ean);
  if (hit) return hit;
  const g = classifyFormulation(a.ingredients_text).galenic;
  if (altGalenicCache.size > 5000) altGalenicCache.clear();
  altGalenicCache.set(a.ean, g);
  return g;
}

/** Forme galénique du produit de la routine : ingrédients envoyés, sinon INCI catalogue. */
function itemGalenic(item: ReqItem, inciByEan: Map<string, string>): Galenic {
  if (item.ingredients && item.ingredients.length > 0) {
    return classifyFormulation(item.ingredients).galenic;
  }
  const catalogInci = item.ean ? inciByEan.get(item.ean) ?? null : null;
  return classifyFormulation(catalogInci).galenic;
}

/**
 * Résout la catégorie de recherche d'alternatives (plan {value, isPrefix}) selon
 * la hiérarchie de signaux (cf. categoryResolve.ts). La classification par nom —
 * peu fiable — n'est appelée QUE si aucun signal plus sûr n'existe, et n'est
 * retenue que si son vote dépasse le seuil de confiance. `null` → on s'abstient
 * (pas de suggestion pour ce produit).
 */
async function resolveCategory(item: ReqItem, catByEan: Map<string, string>, sb: SB): Promise<CategoryPlan | null> {
  const eanCat = item.ean ? catByEan.get(item.ean) ?? null : null;
  const precise = item.category && item.category.trim() ? item.category.trim() : null;
  const ptPrefix = productTypeToCategoryPrefix(item.productType);

  // Classification par nom UNIQUEMENT en dernier recours (coûte un appel DB).
  let classifyCategory: string | null = null;
  let classifyVotes = 0;
  if (!eanCat && !precise && !ptPrefix) {
    const c = await classifyByName(sb, item.name);
    if (c) {
      classifyCategory = c.category;
      classifyVotes = c.votes;
    }
  }

  return resolveCategoryPlan({
    eanCatalogCategory: eanCat,
    categoryPrecise: precise,
    productTypePrefix: ptPrefix,
    classifyCategory,
    classifyVotes,
  });
}

// ─── Réanalyse IA : type d'usage + restrictions + profil (2 passes max) ───────
// Pour CHAQUE produit qualifié, on soumet à l'IA ses candidats DÉJÀ PROPRES (0
// orange / 0 rouge + note ≥ 13, filtrés côté serveur) AVEC leur RECETTE (INCI).
// L'IA « réanalyse » chaque recette et renvoie jusqu'à DEUX meilleurs candidats
// (best-first) qui sont À LA FOIS : (1) le MÊME type/usage/zone que le produit
// actuel, (2) dont la recette RESPECTE les restrictions (familles + ingrédients
// nommés), (3) adaptés au profil. [] si aucun n'est valide. L'appelant tente
// ensuite l'indice 1 (pass 1) puis l'indice 2 (pass 2) avec un garde
// déterministe — d'où « 2 passes maximum ».

/** `form` : forme galénique déduite de l'INCI (libellé français, cf. _shared/formulation.ts). */
type EvalCand = { n: number; label: string; inci: string; form: string };
type EvalTask = { idx: number; product: string; productForm: string | null; candidates: EvalCand[] };
type EvalResult = { best_indices: number[]; reason: string };

const EVAL_SCHEMA = {
  name: "evaluate_alternatives",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      results: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            best_indices: { type: "array", items: { type: "integer" } },
            reason: { type: "string" },
          },
          required: ["best_indices", "reason"],
        },
      },
    },
    required: ["results"],
  },
} as const;

function buildEvalPrompt(
  tasks: EvalTask[],
  profileText: string,
  restrictionText: string,
): { system: string; user: string } {
  const system =
    "Tu es un expert cosmétique rigoureux. Pour CHAQUE produit de la routine de l'utilisateur, on te donne son nom et une liste numérotée d'ALTERNATIVES candidates (déjà plus propres : sans ingrédient orange/rouge, bien notées). Chaque candidate a sa RECETTE (INCI). "
    + "RÉANALYSE la recette de chaque candidate et sélectionne jusqu'à DEUX meilleures candidates (best-first) qui remplissent TOUTES ces conditions : "
    + "(1) MÊME ZONE d'application (visage / corps / cheveux / bouche-dents / aisselles) ET MÊME usage (laver-rincer ; hydrater-laisser poser ; déodorer ; démaquiller...). "
    + "(1 bis) MÊME FORME DE FORMULE : le produit actuel et chaque candidate sont annotés de leur forme, déduite de leur INCI (émulsion eau + huile, base aqueuse, base lavante liquide, savon solide, huile, baume, poudre, base alcoolique). Quand la forme du produit actuel est connue, préfère une candidate de MÊME forme ; une forme voisine (base aqueuse pour une émulsion, baume pour une huile) n'est acceptable que faute de mieux ; ne propose JAMAIS une forme différente (savon solide pour un gel douche, huile pour une crème, poudre pour un lait). "
    + "COMPATIBLES (exemples) : pour HYDRATER le corps, deux laits ou deux crèmes (émulsions) ; pour LAVER le corps, gel douche ↔ body wash ↔ savon liquide (bases lavantes liquides), savon solide ↔ savon solide ; pour les AISSELLES, déodorant ↔ anti-transpirant de même format (proposer un déodorant SANS sels d'aluminium à la place d'un anti-transpirant à l'aluminium est un TRÈS BON remplacement) ; deux nettoyants VISAGE de même forme ; deux dentifrices ; deux shampooings. "
    + "INCOMPATIBLES (zone, usage OU forme différents) : gel douche (laver le corps) ≠ shampooing (laver les cheveux) ; laver ≠ hydrater ; soin VISAGE ≠ soin CORPS ; dentifrice ≠ déodorant ; démaquillant/nettoyant ≠ crème de jour ; soin cheveux ≠ soin peau ; crème (émulsion) ≠ huile ; gel douche ≠ savon solide ; "
    + "et SURTOUT : un NETTOYANT/démaquillant QUOTIDIEN ≠ un GOMMAGE / EXFOLIANT / peeling (usage occasionnel, action mécanique ou acide) : ce sont des usages DIFFÉRENTS, ne les échange jamais l'un pour l'autre. "
    + "(2) MÊME FONCTION / BÉNÉFICE PRINCIPAL que le produit actuel. Déduis le bénéfice dominant du produit actuel d'après son nom (ex. « lait nutritif » = nourrir/hydrater ; « eau micellaire » = nettoyer en douceur ; « soin hydratant » = hydrater) et n'accepte une candidate QUE si elle rend ce même service. Ne remplace JAMAIS un produit dont le bénéfice principal est l'HYDRATATION/la NUTRITION par un produit qui l'assèche ou ne fait que nettoyer/exfolier, et inversement. "
    + "(3) la recette RESPECTE les restrictions : elle NE doit contenir AUCUN ingrédient d'une famille bannie NI aucun ingrédient nommé banni. Reconnais les familles dans l'INCI : sulfate = ...SULFATE (sodium lauryl/laureth/coco sulfate...) ; silicone = DIMETHICONE, ...SILOXANE, ...SILANOL, ...-CONE/-CONOL ; paraben = ...PARABEN ; ethoxyle (éthoxylé) = PEG-..., ...-ETH-... (LAURETH, STEARETH, CETEARETH...), POLYSORBATE ; propoxyle = PPG-.... "
    + "(4) adaptée au profil (type de peau, préoccupations, objectifs) : ne retiens du profil que ce qui est pertinent pour CE type de produit. Si le profil a un BESOIN FORT (peau sèche, sensible, préoccupation sécheresse...), la candidate ne doit pas SACRIFIER ce besoin par rapport au produit actuel : pour une peau sèche, ne propose pas une alternative qui hydrate/nourrit MOINS bien. "
    + "Si AUCUNE candidate ne remplit tout → best_indices = []. En cas de DOUTE sur la ZONE, l'USAGE, la FONCTION, la FORME ou une RESTRICTION → EXCLURE la candidate (mieux vaut ne rien proposer qu'une mauvaise alternative). "
    + "best_indices = indices 1-based (max 2, best-first). reason = une phrase courte en tutoiement (≤ 18 mots) expliquant pourquoi CE TYPE de produit te convient, SANS nommer aucune marque ni produit (ex : « Plus doux pour ton corps très sec, et sans les ingrédients que tu évites »). Pas de marketing. "
    + "Réponds en JSON strict : un élément par produit, MÊME ordre, MÊME nombre.";
  const blocks = tasks
    .map((t, i) => {
      const cands = t.candidates
        .map((c) => `   ${c.n}. ${c.label}\n      Forme : ${c.form}\n      INCI: ${c.inci || "(inconnu)"}`)
        .join("\n");
      const form = t.productForm ? ` (forme : ${t.productForm})` : "";
      return `Produit ${i + 1} : "${t.product}"${form}\n  Candidates :\n${cands}`;
    })
    .join("\n\n");
  const user =
    `Profil : ${profileText}\nRestrictions : ${restrictionText}\n\n${blocks}\n\n`
    + `Retourne { "results": [{ "best_indices": [..], "reason": "" }] } (un par produit, même ordre).`;
  return { system, user };
}

function parseEval(raw: string | null, n: number): EvalResult[] | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { results?: unknown };
    // On ne rejette QUE si `results` n'est vraiment pas un tableau (malformation
    // réelle → l'appelant s'abstient et réessaie). On NE jette PLUS le lot entier
    // quand la longueur diffère de `n` : le modèle renvoie parfois une case de
    // moins, ce qui affichait à tort « Analyse momentanément indisponible »
    // (bug 12 juil 2026). On aligne par index côté appelant ; les produits sans
    // résultat s'abstiennent individuellement. On borne à `n` (ignore un surplus).
    if (!Array.isArray(parsed.results)) return null;
    return (parsed.results as unknown[]).slice(0, n).map((r) => {
      const o = (r ?? {}) as Record<string, unknown>;
      const bi = Array.isArray(o.best_indices)
        ? (o.best_indices as unknown[])
            .map((x) => (typeof x === "number" ? Math.trunc(x) : NaN))
            .filter((x) => Number.isFinite(x) && x >= 1)
            .slice(0, 2)
        : [];
      return { best_indices: bi, reason: typeof o.reason === "string" ? o.reason.slice(0, 220) : "" };
    });
  } catch {
    return null;
  }
}

/**
 * Un EvalResult par tâche, OU `null` si l'IA est indisponible / échoue.
 * `null` → l'appelant S'ABSTIENT sans mémoriser de rejet (réessai au prochain
 * tour) : sans réanalyse IA on ne peut garantir NI le type NI les restrictions,
 * donc on ne devine jamais.
 */
async function evaluateAll(
  tasks: EvalTask[],
  profileText: string,
  restrictionText: string,
  userId: string,
): Promise<EvalResult[] | null> {
  if (tasks.length === 0) return [];
  if (!hasOpenAI() && !hasMistral()) return null;
  const { system, user } = buildEvalPrompt(tasks, profileText, restrictionText);
  try {
    return await callWithFallback<EvalResult[] | null>({
      feature: "categorize",
      userId,
      personnel: true,
      timeoutMs: 30_000,
      primary: async (ia) => {
        if (!hasOpenAI()) throw new Error("openai disabled");
        const resp = await ia.chat.completions.create({
          model: AI_MODEL,
          temperature: 0,
          max_tokens: 160 * tasks.length + 300,
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
          response_format: { type: "json_schema", json_schema: EVAL_SCHEMA },
        });
        return {
          value: parseEval(resp.choices?.[0]?.message?.content ?? null, tasks.length),
          tokensIn: resp.usage?.prompt_tokens,
          tokensOut: resp.usage?.completion_tokens,
        };
      },
      fallback: async () => {
        if (!hasMistral()) return { value: null, provider: "mistral" as const };
        const raw = await mistralChat({
          temperature: 0,
          maxTokens: 160 * tasks.length + 300,
          responseFormat: { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: `${user}\n\nFormat strict: { "results": [{"best_indices": [int], "reason": "..."}] }` },
          ],
        });
        return { value: parseEval(raw, tasks.length), provider: "mistral" as const };
      },
    });
  } catch {
    return null;
  }
}

/** Résumé des restrictions (familles + ingrédients + allergies) pour le prompt IA. */
function restrictionSummary(r: UserRestrictions, skin: SkinProfile): string {
  const parts: string[] = [];
  if (r.families.length) parts.push(`Familles bannies : ${r.families.join(", ")}`);
  if (r.ingredients.length) parts.push(`Ingrédients bannis : ${r.ingredients.map((i) => i.name).join(", ")}`);
  if (skin.allergiesFreeform) parts.push(`Allergies / à éviter : ${skin.allergiesFreeform}`);
  return parts.length ? parts.join(" ; ") : "Aucune restriction.";
}

// ─── Handler ────────────────────────────────────────────────────────────────

Deno.serve(async (req: Request): Promise<Response> => {
  const pre = handleOptions(req);
  if (pre) return pre;
  if (req.method !== "POST") return jsonResponse({ error: "Méthode non autorisée." }, { status: 405 });

  let body: { items?: unknown };
  try {
    body = (await req.json()) as { items?: unknown };
  } catch {
    return jsonResponse({ error: "Requête invalide." }, { status: 400 });
  }

  const items: ReqItem[] = Array.isArray(body.items)
    ? (body.items as unknown[]).map((raw) => {
        const o = (raw ?? {}) as Record<string, unknown>;
        const analysisId = typeof o.analysisId === "string" ? o.analysisId : "";
        const name = typeof o.name === "string" ? o.name.trim().slice(0, 200) : "";
        if (!analysisId || !name) return null;
        const c = (o.counts ?? {}) as Record<string, unknown>;
        const counts: Counts = {
          vert: Number(c.vert) || 0, jaune: Number(c.jaune) || 0,
          orange: Number(c.orange) || 0, rouge: Number(c.rouge) || 0,
        };
        return {
          analysisId,
          name,
          ean: typeof o.ean === "string" && o.ean.trim() ? o.ean.trim().slice(0, 40) : null,
          category: typeof o.category === "string" && o.category.trim() ? o.category.trim() : null,
          productType: typeof o.productType === "string" && o.productType.trim()
            ? o.productType.trim().slice(0, 120)
            : null,
          // Ingrédients (noms INCI triés) : 20 noms max de 120 caractères, ou une
          // liste brute de 2 000 caractères max. Seule la tête de liste compte.
          ingredients: Array.isArray(o.ingredients)
            ? (o.ingredients as unknown[])
                .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
                .slice(0, 20)
                .map((x) => x.trim().slice(0, 120))
            : typeof o.ingredients === "string" && o.ingredients.trim()
              ? splitInci(o.ingredients.slice(0, 2000)).slice(0, 20)
              : null,
          counts,
          cappedScore: typeof o.cappedScore === "number" ? o.cappedScore : (typeof o.score === "number" ? o.score : 20),
          restrictedCount: Number(o.restrictedCount) || 0,
        } satisfies ReqItem;
      }).filter((x): x is ReqItem => x !== null).slice(0, MAX_ITEMS)
    : [];

  // Auth + rate-limit, SANS débit (on débite par produit généré).
  const g = await gate(req, { feature: "routine_suggest", costCredits: 0, rateMax: 20 });
  if (!g.ok) return g.response;
  const { user } = g;

  if (items.length === 0) return jsonResponse({ suggestions: [], generatedCount: 0 });

  const svc = serviceClient();

  // Profil + restrictions (client user-scopé pour lire ses préférences).
  const { data: profRow } = await g.supabase
    .schema("cosme_check").from("user_profiles").select("preferences").eq("id", user.id).maybeSingle();
  const prefs = (profRow?.preferences ?? null) as Record<string, unknown> | null;
  const cite = profilPourIA(prefs);
  const skin = readSkinProfile(cite);
  const restrictions = readUserRestrictions(prefs);
  // Empreinte du profil ENTIER : sans accord, les recos déjà payées restent valables
  // (rien ne part à une IA ici, c'est une clé de cache).
  const sig = profileSig(readSkinProfile(prefs), restrictions, textesAjoutes(prefs));
  const profileText = profileSummary(skin, cite);

  // Produits qualifiés, triés par sévérité (les plus pénalisants d'abord).
  const qualifying = items
    .filter((it) => qualifiesForSuggestion(it.counts, it.restrictedCount))
    .sort((a, b) => severity(b.counts, b.restrictedCount, b.cappedScore) - severity(a.counts, a.restrictedCount, a.cappedScore));

  if (qualifying.length === 0) return jsonResponse({ suggestions: [], generatedCount: 0 });

  // Photos des produits de la routine (catalogue via EAN) — pour tous les
  // qualifiés (cache + nouveaux), indépendant du cache. 1 requête.
  const allEans = Array.from(new Set(qualifying.map((q) => q.ean).filter((e): e is string => Boolean(e))));
  const imgByEan = await imagesByEan(svc, allEans);

  // Cache existant pour ce profil.
  const ids = qualifying.map((q) => q.analysisId);
  const { data: cachedRows } = await svc
    .schema("cosme_check").from("routine_suggestions")
    .select("analysis_id, alternative, reason, category")
    .eq("user_id", user.id).eq("profile_sig", sig).in("analysis_id", ids);
  const cache = new Map<string, { alternative: AltOut | null; reason: string | null }>();
  for (const r of (cachedRows as { analysis_id: string; alternative: AltOut | null; reason: string | null }[] | null) ?? []) {
    cache.set(r.analysis_id, { alternative: r.alternative ?? null, reason: r.reason ?? null });
  }

  const toGenerate = qualifying.filter((q) => !cache.has(q.analysisId));

  // Régénération GRATUITE après une montée de version du moteur (28 sept 2026) :
  // si ce produit avait déjà une suggestion pour le MÊME profil (seul le préfixe
  // ENGINE_VERSION de profile_sig diffère), c'est notre correctif qui invalide
  // le cache, pas un changement de l'utilisateur : on ne redébite pas.
  const profilePart = sig.slice(sig.indexOf("-"));
  const freeRegen = new Set<string>();
  if (toGenerate.length > 0) {
    const { data: olderRows } = await svc
      .schema("cosme_check").from("routine_suggestions")
      .select("analysis_id, profile_sig")
      .eq("user_id", user.id)
      .in("analysis_id", toGenerate.map((q) => q.analysisId));
    for (const r of (olderRows as { analysis_id: string; profile_sig: string }[] | null) ?? []) {
      if (r.profile_sig !== sig && r.profile_sig.slice(r.profile_sig.indexOf("-")) === profilePart) {
        freeRegen.add(r.analysis_id);
      }
    }
  }

  // ── Crédits AVANT toute IA (règle produit) : on ne lance JAMAIS une
  // génération qu'on ne pourra pas débiter. Solde lu UNE fois ici ; seuls les
  // `remaining` produits les plus sévères sont préparés/évalués, le reste est
  // verrouillé d'emblée (0 coût IA, 0 crédit, pas de cache → re-tentable).
  // Lecture en échec → fail-closed (0) : on ne dépense pas d'IA à l'aveugle.
  let remaining = 0;
  try {
    const { data: credData } = await g.supabase.rpc("cosme_check_get_credits");
    const cd = (credData ?? {}) as { remaining?: number };
    if (typeof cd.remaining === "number") remaining = cd.remaining;
  } catch { /* fail-closed */ }

  const lockedIds = new Set<string>();
  // Les régénérations gratuites (montée de version) passent toujours ; le solde
  // ne limite que les générations facturables.
  const freeItems = toGenerate.filter((q) => freeRegen.has(q.analysisId));
  const paidItems = toGenerate.filter((q) => !freeRegen.has(q.analysisId));
  const affordable = [...freeItems, ...paidItems.slice(0, Math.max(0, remaining))];
  for (const item of paidItems.slice(Math.max(0, remaining))) lockedIds.add(item.analysisId);

  // Résolution catégorie + shortlist pour les produits à générer (finançables).
  const eans = Array.from(new Set(affordable.map((i) => i.ean).filter((e): e is string => Boolean(e))));
  const { categories: catByEan, inci: inciByEan } = await catalogRowsByEan(svc, eans);

  const prepared = await Promise.all(
    affordable.map(async (item) => {
      const plan = await resolveCategory(item, catByEan, svc);
      // Forme galénique du produit actuel (ingrédients envoyés, sinon INCI catalogue).
      const source = itemGalenic(item, inciByEan);
      // Aucun signal de catégorie fiable → on S'ABSTIENT (pas de devinette) :
      // 0 candidat → aucune suggestion pour ce produit (0 crédit).
      if (!plan) return { item, category: null as string | null, cands: [] as CatalogAlt[], source };

      let cands: CatalogAlt[] = [];
      if (plan.isPrefix) {
        // product_type → préfixe LARGE (l1/l2/%) : beaucoup de candidats propres.
        cands = shortlist(item, await fetchAlternativesByPrefix(svc, plan.value), restrictions, source);
        // Repli — élargir au niveau 1 (l1/%) si la sous-catégorie est affamée.
        if (cands.length === 0) {
          const l1 = plan.value.split("/")[0];
          const wide = l1 ? `${l1}/%` : null;
          if (wide && wide !== plan.value) {
            cands = shortlist(item, await fetchAlternativesByPrefix(svc, wide), restrictions, source);
          }
        }
      } else {
        // Feuille EXACTE (EAN catalogue, category_precise, ou classification confiante).
        cands = shortlist(item, await fetchAlternatives(svc, plan.value), restrictions, source);
        // Repli — ÉLARGIR AUX SŒURS : la feuille exacte peut être affamée (ex. déo
        // « anti-transpirant » : presque tous à l'aluminium) alors que les feuilles
        // sœurs (« deodorant-stick/bille/spray... ») regorgent d'alternatives propres.
        if (cands.length === 0) {
          const prefix = parentPrefix(plan.value);
          if (prefix) {
            cands = shortlist(item, await fetchAlternativesByPrefix(svc, prefix), restrictions, source);
          }
        }
      }
      return { item, category: plan.value, cands, source };
    }),
  );

  // Réanalyse IA (type d'usage + restrictions + profil) sur les produits ayant
  // au moins un candidat propre. Un seul appel batché → jusqu'à 2 meilleurs
  // candidats par produit (best-first).
  const restrictionText = restrictionSummary(restrictions, skin);
  const evalTasks: EvalTask[] = [];
  prepared.forEach((p, i) => {
    if (p.cands.length > 0) {
      evalTasks.push({
        idx: i,
        product: p.item.name,
        productForm: p.source !== "unknown" ? GALENIC_LABEL_FR[p.source] : null,
        candidates: p.cands.map((c, k) => ({
          n: k + 1,
          label: [c.brand, c.name].filter(Boolean).join(" ") || c.ean,
          inci: (c.ingredients_text ?? "").slice(0, 300),
          form: GALENIC_LABEL_FR[altGalenic(c)],
        })),
      });
    }
  });
  const evals = await evaluateAll(evalTasks, profileText, restrictionText, user.id);

  // Choix final par produit à générer. `abstained` = IA indisponible → on ne
  // cache rien (réessai au prochain tour, sans mémoriser de rejet).
  type Chosen = { alternative: AltOut | null; reason: string | null; category: string | null; abstained: boolean };
  const chosen = new Map<string, Chosen>();
  prepared.forEach((p) => {
    chosen.set(p.item.analysisId, { alternative: null, reason: null, category: p.category, abstained: false });
  });

  // Garde déterministe (2e couche de « réanalyse », backstop de l'IA) : la recette
  // est-elle réellement propre (0 orange / 0 rouge) et sans ingrédient nommé banni ?
  const passesClean = (c: CatalogAlt): boolean =>
    (c.count_rouge ?? 0) === 0 && (c.count_orange ?? 0) === 0 && !altHitsRestriction(c, restrictions);

  if (evals === null) {
    // IA indisponible → s'abstenir pour tous les produits à générer (pas de cache).
    prepared.forEach((p) => {
      if (p.cands.length > 0) chosen.get(p.item.analysisId)!.abstained = true;
    });
  } else {
    evalTasks.forEach((t, k) => {
      const p = prepared[t.idx];
      const r = evals[k];
      // Le modèle a renvoyé MOINS de résultats que de produits (réponse plus
      // courte que le lot) : ce produit-là n'a PAS été évalué → on S'ABSTIENT
      // (pas de cache, réessai au prochain tour) au lieu de le figer à tort en
      // « aucune alternative ». Ne PAS confondre avec un best_indices=[] explicite
      // (l'IA a vu le produit et n'a rien retenu → ça, on le cache légitimement).
      if (!r) {
        chosen.get(p.item.analysisId)!.abstained = true;
        return;
      }
      // 2 passes MAX : on tente l'indice 1 (pass 1) puis l'indice 2 (pass 2)
      // renvoyés par l'IA (best-first), chacun revalidé par le garde déterministe.
      let picked: CatalogAlt | null = null;
      for (const oneBased of (r.best_indices ?? []).slice(0, 2)) {
        const c = p.cands[oneBased - 1];
        if (c && passesClean(c)) { picked = c; break; }
      }
      if (picked) {
        const lt = scoreLabelTone(picked.score);
        chosen.set(p.item.analysisId, {
          alternative: {
            ean: picked.ean, brand: picked.brand, name: picked.name, image_url: picked.image_url,
            score: picked.score, score_label: lt.label, score_tone: lt.tone, ingredients_text: picked.ingredients_text,
          },
          reason: r.reason || null,
          category: p.category,
          abstained: false,
        });
      }
    });
  }

  // Débit crédit PAR produit généré avec alternative, + persistance cache.
  // Le solde a été lu AVANT l'IA ; le `remaining <= 0` ci-dessous n'est qu'un
  // filet anti-course (débit concurrent entre la lecture et ici).
  let generatedCount = 0;
  for (const item of affordable) {
    const c = chosen.get(item.analysisId)!;
    if (c.abstained) continue; // IA indispo → ne pas cacher, réessayer au prochain tour
    if (c.alternative && freeRegen.has(item.analysisId)) {
      generatedCount++;
    } else if (c.alternative) {
      if (remaining <= 0) { lockedIds.add(item.analysisId); continue; }
      const charge = await g.consumeCredit("routine_suggest");
      if (!charge.ok) { lockedIds.add(item.analysisId); remaining = 0; continue; }
      remaining = charge.credits.remaining;
      generatedCount++;
    }
    // Persiste l'alternative choisie OU null (mémorise « aucune alternative propre
    // trouvée » → pas de re-génération/re-débit). Un produit verrouillé (crédits
    // épuisés) n'est PAS caché (réessai possible plus tard).
    if (!lockedIds.has(item.analysisId)) {
      await svc.schema("cosme_check").from("routine_suggestions").upsert({
        user_id: user.id, analysis_id: item.analysisId, profile_sig: sig,
        alternative: c.alternative,
        reason: c.alternative ? c.reason : null,
        product_name: item.name, category: c.category,
      }, { onConflict: "user_id,analysis_id,profile_sig" });
    }
  }

  // Réponse : une entrée par produit qualifié (cache + nouveaux), ordre sévérité.
  const suggestions: SuggestionOut[] = qualifying.map((q) => {
    const fromCache = cache.get(q.analysisId);
    const fresh = chosen.get(q.analysisId);
    const res = fromCache ?? (fresh ? { alternative: fresh.alternative, reason: fresh.reason } : { alternative: null, reason: null });
    return {
      analysisId: q.analysisId,
      productName: q.name,
      productScore: q.cappedScore,
      productImageUrl: q.ean ? imgByEan.get(q.ean) ?? null : null,
      dangerColor: dangerColorOf(q.counts, q.restrictedCount, q.cappedScore),
      alternative: res.alternative,
      reason: res.reason,
      locked: lockedIds.has(q.analysisId),
    };
  });

  // `aiUnavailable` : l'IA n'a pas pu évaluer (abstention, rien caché) → le
  // client doit dire « réessaie dans un instant », PAS « aucune alternative ».
  return jsonResponse({
    suggestions,
    generatedCount,
    creditsRemaining: remaining,
    aiUnavailable: evals === null,
  });
});
