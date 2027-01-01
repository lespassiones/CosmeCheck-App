/**
 * LE score « pour toi » : un seul calcul, pour l'appli et pour le serveur.
 *
 * Pourquoi (1er janvier 2027) : le même gel lavant était annoncé à 90 % parmi les
 * alternatives, puis sortait à 89 % une fois vérifié. Il y avait deux calculs :
 *   - l'appli comptait une liste fixe de bons ingrédients et deux points à surveiller ;
 *   - ici, c'est l'IA qui choisissait les bons ingrédients et une partie des mauvais,
 *     donc un nombre que personne ne pouvait annoncer, ni retrouver deux fois ;
 *   - et la note de départ changeait à la première analyse d'un produit (`noteDe`).
 *
 * Maintenant l'IA écrit les phrases, et seulement elles. Chaque point vient d'ici :
 * mêmes ingrédients, mêmes réponses, même score, partout. Pur : rien n'est lu ni noté.
 *
 * Une règle change : monter `CALCUL`. La réserve d'avis déjà écrits ne ressert alors pas
 * l'ancien score à quelqu'un d'autre. Une fiche déjà vérifiée garde le sien.
 */
import { referenceScore } from "../analyser/score.ts";
import { type MotEvite, motsTrouves } from "../_shared/motsEvites.ts";
import { checkRestrictions, type IngredientFamily, type RestrictionMatch, type UserRestrictions } from "../_shared/restrictions.ts";
import {
  AGAINST_MAX,
  buildCompatLines,
  type CompatBreakdown,
  type CompatTone,
  composeCompatScore,
  plainAgainstName,
  sameAgainst,
} from "./compat.ts";
import { type ProductContext, type ProductContextInput, resolveProductContext, type ZoneContextLike } from "./productContext.ts";
import {
  detectForcedAgainst,
  type ForcedAgainst,
  inferredSensitivityApplies,
  type RelevanceVerdict,
  relevanceVerdictForContext,
  type SkinProfileLike,
} from "./relevance.ts";

/** Version du calcul. Entre dans la clé de la réserve d'avis (`makePersonalCacheKey`). */
export const CALCUL = 1;

/** Un ingrédient de la fiche. `name` : `null` quand la base ne l'a pas reconnu. */
export interface ScoreItem {
  position: number;
  input: string;
  slug: string | null;
  name: string | null;
  colorRating: "Vert" | "Jaune" | "Orange" | "Rouge" | null;
  tags: string[] | null;
}

// ── Bons ingrédients ─────────────────────────────────────────────────────────

/** Actifs appréciés, avec ce qu'ils font. La seule liste qui donne des points. */
export const ACTIFS: readonly { match: RegExp; fr: string; does: string }[] = [
  { match: /^glycerin$/, fr: "Glycérine", does: "hydrater" },
  { match: /^panthenol$/, fr: "Panthénol", does: "apaiser" },
  { match: /^niacinamide$/, fr: "Niacinamide", does: "resserrer les pores de" },
  { match: /^(sodium hyaluronate|hyaluronic acid)$/, fr: "Acide hyaluronique", does: "hydrater" },
  { match: /^ceramide/, fr: "Céramides", does: "renforcer" },
  { match: /^allantoin$/, fr: "Allantoïne", does: "apaiser" },
  { match: /^squalane$/, fr: "Squalane", does: "nourrir" },
  { match: /^zinc pca$/, fr: "Zinc PCA", does: "réguler la brillance de" },
  { match: /^(butyrospermum parkii butter|shea butter)$/, fr: "Beurre de karité", does: "nourrir" },
  { match: /^aloe barbadensis leaf (juice|extract)$/, fr: "Aloe vera", does: "apaiser" },
  { match: /^madecassoside$|^centella asiatica/, fr: "Centella", does: "apaiser" },
  { match: /^tocopherol$/, fr: "Vitamine E", does: "protéger" },
];

/** Ceux qui sont vraiment dans la liste, dans l'ordre de `ACTIFS`. `noms` : en minuscules. */
export const actifsParmi = (noms: readonly string[]): { fr: string; does: string }[] =>
  ACTIFS.filter((a) => noms.some((n) => a.match.test(n)));

// ── Note de départ ───────────────────────────────────────────────────────────

/**
 * La note sur 20 que la fiche affichera : celle des ingrédients lus (au moins la moitié
 * reconnus), sinon celle du catalogue. Même règle que l'analyse (`servedProductScore`).
 *
 * Un produit jamais analysé porte encore une note d'import, qui découpait la liste
 * autrement : « 1,2-Hexanediol » y manquait au gel Bepanthen, et sa note baissait à la
 * première ouverture. On annonce donc celle d'après.
 */
export const noteDe = (items: readonly ScoreItem[], catalogue: number | null): number | null =>
  catalogue === null ? null : referenceScore([...items]) ?? catalogue;

// ── Ce que la personne évite, ce que sa peau supporte mal ────────────────────

/** Sensibilité déduite de son profil (`profile_restriction_inference`), écrite « sans être cochée ». */
export interface Deduite {
  label?: string | null;
  reason?: string | null;
  slug?: string | null;
}

/** Celles qui ont un sens pour ce produit : une peau à boutons ne pénalise pas un shampooing. */
export const deduitesPour = <D extends Deduite>(items: readonly D[] | null | undefined, ctx: ZoneContextLike): D[] =>
  (items ?? [])
    .filter((i) => typeof i?.label === "string" && i.label.trim() !== "")
    .filter((i) => inferredSensitivityApplies(i, ctx));

/** Les familles dont le tag ne porte pas le même nom. Les 41 autres : slug et tag identiques. */
const TAG_A_PART: Record<string, string> = { "filtre-uv-chimique": "filtre-uv" };
/** Les familles d'après leur seul slug, pour qui n'a pas le référentiel sous la main. */
export const famillesDe = (slugs: readonly string[]): IngredientFamily[] =>
  slugs.map((slug) => ({ slug, tagSlug: TAG_A_PART[slug] ?? slug, name: slug }));

export interface Trouvees {
  /** Coché, ou refusé avec ses mots. */
  evitees: RestrictionMatch[];
  deduites: RestrictionMatch[];
}

export function trouver(p: {
  items: readonly ScoreItem[];
  restrictions: UserRestrictions;
  mots: readonly MotEvite[];
  deduites: readonly Deduite[];
  families: readonly IngredientFamily[];
}): Trouvees {
  const items = [...p.items];
  const cochees = checkRestrictions(items, p.restrictions, [...p.families]);
  const refusees = motsTrouves(items, p.mots, cochees);
  const slugs = [...new Set(p.deduites.map((d) => (d.slug ?? "").trim()).filter(Boolean))];
  return {
    evitees: [...cochees, ...refusees].sort((a, b) => a.position - b.position),
    // Le même ingrédient ne baisse pas le score deux fois.
    deduites: checkRestrictions(items, { families: slugs, ingredients: [] }, [...p.families])
      .filter((m) => !refusees.some((r) => r.position === m.position)),
  };
}

// ── Le calcul ────────────────────────────────────────────────────────────────

export interface Score {
  score: number;
  label: string;
  tone: CompatTone;
  breakdown: CompatBreakdown;
  /** Ce qui retire des points pour sa peau ou ses cheveux, nommé. */
  contre: (ForcedAgainst & { inci: string })[];
  restrictionLabels: string[];
  inferredLabels: string[];
}

const plat = (s: string | null | undefined): string =>
  (s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
const dansLautre = (a: string, b: string): boolean => a.length > 0 && b.length > 0 && (a.includes(b) || b.includes(a));

/** Un libellé par chose évitée : deux silicones ne comptent qu'une fois. */
function libelles(matches: readonly RestrictionMatch[], deja: ReadonlySet<string> = new Set()): { labels: string[]; slugs: Set<string> } {
  const slugs = new Set<string>();
  const vus = new Set<string>();
  const labels: string[] = [];
  for (const m of matches) {
    const cle = `${m.kind}:${m.slug}`;
    if (vus.has(cle) || deja.has(m.slug)) continue;
    vus.add(cle);
    if (m.kind === "family") slugs.add(m.slug);
    labels.push(m.label);
  }
  return { labels, slugs };
}

export function calculer(p: {
  items: readonly ScoreItem[];
  /** Note sur 20. */
  note: number;
  trouvees: Trouvees;
  /** `detectForcedAgainst`, vide hors profil. */
  contre: readonly ForcedAgainst[];
  productOnly: boolean;
}): Score {
  const { evitees, deduites } = p.trouvees;
  const noms = [...evitees, ...deduites].flatMap((m) => [m.inciName, m.slug.replace(/^mot:/, "").replace(/-/g, " ")]).map(plat).filter(Boolean);
  // Déjà compté comme évité (-8) : pas une deuxième fois (-5). On compare les slugs, pas les
  // libellés : l'appli n'a pas le référentiel des familles, elle doit trouver pareil.
  const contre = p.contre
    .filter((c) => !noms.some((n) => dansLautre(n, plat(c.name)) || sameAgainst(n, c.name)))
    .slice(0, AGAINST_MAX)
    .map((c) => ({ name: plainAgainstName(c.name), need: c.need, inci: c.name }));
  // Ce qu'elle évite, ou que sa peau supporte mal, n'est jamais un bon point.
  const positions = new Set([...evitees, ...deduites].map((m) => m.position));
  const retires = new Set(p.contre.map((c) => plat(c.name)));
  const bons = p.items.filter((i) => i.name && !positions.has(i.position) && !retires.has(plat(i.name)));
  const actifs = actifsParmi(bons.map((i) => plat(i.name)));

  const cochees = libelles(evitees);
  const probables = libelles(deduites, cochees.slugs);
  const compte = (couleur: string) => p.items.filter((i) => i.colorRating === couleur).length;
  const r = composeCompatScore({
    scoreOver20: Math.round(p.note * 100) / 100,
    orange: compte("Orange"),
    red: compte("Rouge"),
    iaLines: buildCompatLines({ contributors: actifs.map((a) => ({ name: a.fr })), against: contre }),
    restrictionLabels: cochees.labels,
    inferredRestrictionLabels: probables.labels,
    productOnly: p.productOnly,
  });
  return { ...r, contre, restrictionLabels: cochees.labels, inferredLabels: probables.labels };
}

/** La personne, telle que le calcul la lit. */
export interface Personne {
  /** Profil nettoyé (`profilPourIA`), puis lu. */
  skin: SkinProfileLike;
  /** Le même avant nettoyage : une section remplie n'est jamais redemandée. */
  rempli: SkinProfileLike;
  restrictions: UserRestrictions;
  mots: readonly MotEvite[];
  deduites: readonly Deduite[];
}

/** Tout le calcul, du produit et de la personne au score. */
export function scorePour(p: {
  produit: Omit<ProductContextInput, "items"> & { note: number };
  items: readonly ScoreItem[];
  personne: Personne;
  /** Référentiel des familles. Absent : `famillesDe`, même score, libellés bruts. */
  families?: readonly IngredientFamily[];
}): Score & { contexte: ProductContext; verdict: RelevanceVerdict } {
  const { personne, items } = p;
  const contexte = resolveProductContext({ ...p.produit, items });
  const verdict = relevanceVerdictForContext(contexte, personne.skin, personne.rempli);
  const deduites = deduitesPour(personne.deduites, contexte);
  const families = p.families ?? famillesDe([...personne.restrictions.families, ...deduites.map((d) => d.slug ?? "")]);
  const score = calculer({
    items,
    note: p.produit.note,
    trouvees: trouver({ items, restrictions: personne.restrictions, mots: personne.mots, deduites, families }),
    contre: verdict.kind === "personal" ? detectForcedAgainst([...items], personne.skin, contexte) : [],
    productOnly: verdict.kind !== "personal",
  });
  return { ...score, contexte, verdict };
}
