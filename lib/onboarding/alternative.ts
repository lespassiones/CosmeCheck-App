/**
 * « J'ai trouvé mieux pour toi » (31/12/2026) : de vrais produits du catalogue,
 * mieux notés POUR elle que celui qu'elle vient de scanner.
 *
 * Pourquoi : l'écran du score promettait « je te trouve mieux pour ta peau »,
 * puis le parcours parlait d'autre chose. Or 94 % des produits scannés dans
 * l'app ont au moins trois produits mieux notés dans le même rayon (327
 * produits, 24/10 au 31/12/2026). La promesse se tient donc tout de suite, avant
 * de parler d'abonnement.
 *
 * Aucune IA, aucun crédit, aucun compte :
 *   1. le rayon : même règle que les alternatives de l'app
 *      (`resolveAlternativesQuery`), rien si aucun signal n'est fiable ; un produit
 *      rangé dans une famille se cherche aussi dans son vrai rayon (`shelvesFor`) ;
 *   2. les candidats : les marques qu'on trouve ici (`lib/catalog/knownBrands.ts`),
 *      d'abord celles qui ont une photo nette, et les mieux notés
 *      (`cosme_check_alternatives_by_category_*`) ;
 *   3. on écarte ce qui contient un ingrédient qu'elle évite, un autre geste (pas de
 *      savon solide pour une douche, pas d'huile pour une crème), une fiche sans
 *      image ou sans nom lisible ;
 *   4. on lit la composition des meilleurs et on les note AVEC SON PROFIL, par le
 *      calcul que la vérification (`lib/onboarding/exactScore.ts`) : le score annoncé est
 *      celui qu'elle obtiendra. Quand on n'en est pas sûr, on ne propose pas.
 *
 * On ne montre que ce qui a été vérifié pour elle, et le premier, montré en entier,
 * est toujours une marque connue : sinon on se tait (01/01/2027, un savon solide
 * inconnu à 100 % proposé à la place d'une douche). Le nombre annoncé est compté,
 * jamais estimé.
 *
 * La fiche d'un produit s'en sert aussi, avec deux autres buts (`BetterAim`) : d'autres
 * qui lui vont quand le sien lui va déjà, et d'autres mieux notés quand rien n'est encore
 * vérifié pour elle. Mêmes filtres, mêmes marques, même lecture de la liste.
 *
 * Choix (étapes 3 et 4) pur, testé dans `lib/__tests__/onboardingAlternative.test.ts`.
 */

import type { CompatTone } from '../../supabase/functions/personal-insights/compat'
import { estCeMot, motsDits } from '../../supabase/functions/_shared/motsEvites'
import {
  buildExclusionSet,
  filterAlternatives,
  normalizeToken,
  type AlternativeProduct,
  type ExclusionSet,
} from '@/lib/analysis/alternativesFilter'
import { bandOf, type BandTone } from '@/lib/analysis/band'
import { groupByFormulation } from '@/lib/analysis/alternativesFormulation'
import { applyColorCap } from '@/lib/analysis/scoreCap'
import { fetchFamilyIngredientNames } from '@/lib/catalog/familyIngredientNames'
import { KNOWN_BRANDS, brandHouse, isFamousBrand, isKnownBrand } from '@/lib/catalog/knownBrands'
import { hasCleanPhoto, isNoPhoto } from '@/lib/catalog/photo'
import {
  CANONICAL_LEAF,
  isSpecificCategorySlug,
  productNameToCategoryPrefix,
  refineLeaf,
  resolveAlternativesQuery,
  type AlternativesQuery,
} from '@/lib/catalog/productTypeCategory'
import { isForChild, isForOtherSkin, isMisfiled, isSameUse, isSunscreen, kindOf, saysSameUse } from '@/lib/catalog/sameUse'
import { classifyFormulation, type Galenic } from '@/lib/inci/formulation'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { avoidedNames } from '@/lib/offer/profileDraft'
import { draftRestrictionFamilies } from '@/lib/onboarding/buildPreferences'
import { buildOnboardingCompat, type OnboardingCompat } from '@/lib/onboarding/compat'
import { emptyDraft, type OnboardingDraft, type ScannedProduct } from '@/lib/onboarding/draft'
import { exactScore } from '@/lib/onboarding/exactScore'
import { productFamily, productPart, skinFor } from '@/lib/onboarding/product'
import { fetchCategory, readProduct, type IngredientRead } from '@/lib/onboarding/productLookup'
import { avoidText, type AvoidedWord } from '@/lib/analysis/refusedWords'
import { harshWash } from '@/lib/onboarding/promise'
import { concernLine, concernsHelped, promiseKept } from '@/lib/onboarding/promiseVerdict'
import type { MatchedIngredient } from '@/lib/onboarding/verdict'
import type { SkinConcern } from '@/lib/skin/profile'
import { db, supabase } from '@/lib/supabase/client'

/** Dès ce score, un produit « te va » : on ne lui cherche pas de remplaçant. */
export { GOOD_FOR_YOU }
export { kindOf }
/** En dessous de cet écart, « mieux » ne se voit pas : on se tait. */
export const MIN_GAIN = 10
/** Un point sur vingt : l'écart qui permet d'écrire « mieux noté ». */
export const NOTED_GAIN = 5

/**
 * Ce qu'on cherche :
 *   - `better` : mieux pour elle que le sien, quand il est sous 70 ;
 *   - `also`   : le sien lui va ; d'autres qui lui vont, sans jamais dire « mieux » ;
 *   - `rated`  : rien n'est vérifié pour elle. La note du produit parle seule, ce
 *                qu'elle évite reste écarté, et aucun score ne tient compte d'elle.
 */
export type BetterAim = 'better' | 'also' | 'rated'
/** Sous 14 sur 20, une formule n'est pas un « mieux », même sans ce qu'elle évite. */
const MIN_QUALITY = 14
/**
 * Ordre de présentation, en points ajoutés au score : une marque qu'on trouve en
 * rayon, une photo nette sur fond blanc, un nom en français, une crème pour
 * remplacer une crème, la même texture ; et en moins, un nom qui s'adresse à l'autre
 * peau. Ils ne servent qu'à choisir laquelle lire et montrer d'abord ; le score
 * affiché, lui, n'est jamais retouché.
 */
const FAMOUS_BONUS = 20
const KNOWN_BONUS = 8
const PACKSHOT_BONUS = 12
const FRENCH_BONUS = 20
const SAME_KIND_BONUS = 15
const SAME_TEXTURE_BONUS = 15
const OTHER_SKIN_MALUS = 30
/** Lignes lues par page, et pages au plus. */
const PAGE = 40
const PAGES_MAX = 2
/** Produits de marques connues regardés, par lecture. */
const KNOWN_MAX = 60
/** Candidats dont on lit vraiment la composition (une requête chacun, en parallèle). */
const READ_MAX = 12
/** Au-delà, on n'attend plus : l'écran est sauté. */
const SEARCH_TIMEOUT_MS = 7000

export interface BetterProduct {
  ean: string
  brand: string | null
  name: string
  imageUrl: string | null
  /** Score de compatibilité calculé avec son profil, comme pour son produit. */
  score: number
  label: string
  tone: CompatTone
  /** Ce qui va bien pour elle, 3 lignes au plus. */
  goodPoints: string[]
  /** « Pour hydrater, il a de quoi : glycérine, un des ingrédients principaux. », quand sa liste l'affirme. */
  promise: string | null
  /** Ses soucis pour lesquels sa liste a un ingrédient connu. */
  helps?: SkinConcern[]
  /** Pour ouvrir sa fiche : sa note au catalogue, sur 20, et sa liste. */
  note?: number | null
  ingredientsText?: string | null
  /** Sa bande : un trait par ingrédient. `null` : aucun n'est reconnu. */
  band?: BandTone[] | null
  /** Peut se montrer seul, en entier : même usage écrit dans son nom, et une marque qu'on trouve ici. */
  sure?: boolean
}

/** Pour ouvrir sa fiche ou le garder en favori, comme n'importe quel produit du catalogue. */
export const asCatalogProduct = (b: BetterProduct): AlternativeProduct => ({
  ean: b.ean,
  brand: b.brand,
  name: b.name,
  imageUrl: b.imageUrl,
  score: b.note ?? null,
  scoreLabel: null,
  scoreTone: null,
  countTotal: null,
  ingredientsText: b.ingredientsText ?? null,
  countOrange: 0,
  countRouge: 0,
})

/** Au plus trois raisons : sa promesse tenue, puis ce qui lui va. Jamais deux fois la même chose. */
export function reasonsFor(best: BetterProduct): string[] {
  const promise = best.promise?.replace(/\.$/, '') ?? null
  const cited = promise ? /: ([^,]+), \d/.exec(promise)?.[1] : undefined
  const others = best.goodPoints.filter((g) => !cited || !g.toLowerCase().includes(cited.toLowerCase()))
  return [...(promise ? [promise] : []), ...others].slice(0, 3)
}

/** Lignes d'un score : à surveiller et bons points, 3 de chaque au plus, 5 en tout. */
const MAX_LINES = 5
const MAX_GOOD = 3

// ── Choix des candidats (pur) ────────────────────────────────────────────

const JUNK_NAME = /en cours de cr[ée]ation|sans nom|^\s*(produit|product|test)\s*$/i
const NO_BRAND = /inconnu|unknown|^\s*(n\/?a|-|\.)\s*$/i
/** Échantillon (moins de 10 ml), ou bidon de deux litres et plus. */
const SAMPLE = /(?:^|[^\d.,])\d(?:[.,]\d+)?\s?ml\b|(?:^|[^\d.,])(?:[2-9]|[1-9]\d+)\s?(?:l|litres?)\b/

/** Une fiche qu'on peut montrer : une image, une marque, un vrai nom, une composition. */
export function isShowable(p: AlternativeProduct): boolean {
  const name = p.name?.trim() ?? ''
  const brand = p.brand?.trim() ?? ''
  return (
    Boolean(p.imageUrl) &&
    !isNoPhoto(p.imageUrl) &&
    name.length >= 5 &&
    !JUNK_NAME.test(name) &&
    !SAMPLE.test(name.toLowerCase()) &&
    brand.length > 0 &&
    !NO_BRAND.test(brand) &&
    Boolean(p.ingredientsText?.trim())
  )
}

/**
 * Code attribué par GS1 France (300 à 379). Le catalogue est mondial : à note
 * égale, une marque déposée ici se trouve plus facilement en rayon et son nom
 * est en français.
 */
export function isFrenchEan(ean: string): boolean {
  return /^3[0-7]\d/.test(ean.length < 13 ? ean.padStart(13, '0') : ean)
}

const FRENCH_WORDS =
  /\b(peaux?|visage|corps|cheveux|creme|lait|huile|eau|soin|gel douche|douche|nettoyant\w*|lavante?|hydratant\w*|apaisant\w*|nourrissant\w*|shampo+ing|savon|baume|doux|douce|jour|nuit|sans|pour|aux?|et|de|du)\b/
const FOREIGN_WORDS =
  /[ßöüä]|\b(mit|und|ohne|haut|dusch\w*|seife|with|and|for|the|con|para|piel|ducha|champu|jabon|aceite|leche|pelle|crema|corpo|viso|olio|capelli|antiforfora|bagno\w*|doccia|sapone|voor|huid|detergente)\b/

/** Un nom qui se lit : français, ou au moins sans mot d'une autre langue. */
export function readsInFrench(p: { ean: string; name: string | null }): boolean {
  const raw = (p.name ?? '').toLowerCase()
  if (FOREIGN_WORDS.test(raw)) return false
  return isFrenchEan(p.ean) || FRENCH_WORDS.test(normalizeToken(raw))
}

const qualityOf = (p: AlternativeProduct): number => applyColorCap(p.score ?? 0, p.countOrange, p.countRouge)

/** Même produit que le sien : même code, ou même marque et même nom (formats, doublons). */
function isSame(p: AlternativeProduct, mine: Pick<ScannedProduct, 'ean' | 'brand' | 'name'>): boolean {
  const pad = (e: string) => e.padStart(13, '0')
  if (mine.ean && pad(p.ean) === pad(mine.ean)) return true
  const key = (b: string | null, n: string | null) => normalizeToken([b, n].filter(Boolean).join(' '))
  return key(p.brand, p.name) === key(mine.brand, mine.name)
}

/** Ce qu'elle cherche : ce qu'est le sien, et pour quelle peau. */
interface Wanted {
  kind: string | null
  skin: 'seche' | 'grasse' | null
}

const SPOTS: readonly string[] = ['acne', 'exces_sebum', 'pores_dilates']

function wantedFor(draft: Pick<OnboardingDraft, 'skinTest' | 'skinSensitive' | 'bodySkin' | 'concerns'>, mine: Pick<ScannedProduct, 'name' | 'category'> | null): Wanted {
  if (!mine) return { kind: null, skin: null }
  const { skin } = skinFor(draft, productPart(mine))
  const spots = draft.concerns.some((c) => SPOTS.includes(c))
  return {
    kind: kindOf(mine.name),
    skin: spots || skin === 'grasse' || skin === 'mixte' ? 'grasse' : skin === 'seche' ? 'seche' : null,
  }
}

/**
 * Ses réponses ont-elles servi à trier les alternatives de ce produit, même avant de le
 * vérifier ? Ce qu'elle évite en écarte ; sa peau ou ses boutons changent l'ordre.
 */
export const sortedForHer = (draft: OnboardingDraft): boolean =>
  avoidedNames(draft) !== null || wantedFor(draft, draft.scanned ?? null).skin !== null

/** Points de présentation d'un produit (voir plus haut). */
function appeal(p: Pick<AlternativeProduct, 'ean' | 'brand' | 'name' | 'imageUrl'>, wanted: Wanted): number {
  return (
    (isFamousBrand(p.brand) ? FAMOUS_BONUS : isKnownBrand(p.brand) ? KNOWN_BONUS : 0) +
    (hasCleanPhoto(p.imageUrl) ? PACKSHOT_BONUS : 0) +
    (readsInFrench(p) ? FRENCH_BONUS : 0) +
    (wanted.kind !== null && kindOf(p.name) === wanted.kind ? SAME_KIND_BONUS : 0) -
    (isForOtherSkin(p.name, wanted.skin) ? OTHER_SKIN_MALUS : 0)
  )
}

/**
 * Les candidats à lire, du plus au moins intéressant : la note et les points de
 * présentation. Un seul produit par marque : cinq pots de la même gamme ne font pas
 * cinq vraies pistes, et le nombre annoncé doit être celui des vraies pistes.
 */
export function shortlist(input: {
  candidates: readonly AlternativeProduct[]
  mine: Pick<ScannedProduct, 'ean' | 'brand' | 'name' | 'ingredientsText' | 'score' | 'category'>
  exclusion: ExclusionSet
  /** Ses réponses, pour ne pas lire d'abord un « peaux grasses » quand la sienne est sèche. */
  draft?: OnboardingDraft
  max?: number
}): AlternativeProduct[] {
  const { mine, exclusion, max = READ_MAX } = input
  // Une texture lue de justesse (liste américaine qui commence par l'actif) n'écarte personne.
  const texture = classifyFormulation(mine.ingredientsText)
  const source: Galenic = texture.confidence < 0.6 ? 'unknown' : texture.galenic
  const wanted = input.draft ? wantedFor(input.draft, mine) : { kind: kindOf(mine.name), skin: null }
  const usable = filterAlternatives(
    input.candidates.filter(
      (p) =>
        isShowable(p) &&
        !isSame(p, mine) &&
        qualityOf(p) >= MIN_QUALITY &&
        // Une marque qu'elle ne connaît pas, dans une langue qu'elle ne lit pas : elle ne la trouvera pas.
        (isKnownBrand(p.brand) || readsInFrench(p)) &&
        isSameUse(p, mine),
    ),
    exclusion,
  )
  const { same, fallback, excluded } = groupByFormulation(usable, source, (p) => classifyFormulation(p.ingredientsText).galenic)
  // Une douche « surgras » se lit comme une crème dans sa liste : son nom, lui, dit qu'elle lave.
  const washes = source === 'emulsion' && wanted.kind === 'nettoyant'
  const near = washes ? [...fallback, ...excluded.filter((p) => kindOf(p.name) === 'nettoyant')] : fallback
  const interest = (p: AlternativeProduct) => qualityOf(p) * 5 + appeal(p, wanted)
  const ranked = [
    ...same.map((p) => ({ p, rank: interest(p) + SAME_TEXTURE_BONUS })),
    ...near.map((p) => ({ p, rank: interest(p) })),
  ].sort((a, b) => b.rank - a.rank)
  const out: AlternativeProduct[] = []
  const houses = new Set<string>()
  for (const { p } of ranked) {
    const house = brandHouse(p.brand)
    if (houses.has(house)) continue
    houses.add(house)
    out.push(p)
    if (out.length >= max) break
  }
  return out
}

/** Vrai si la composition LUE contient ce qu'elle évite (familles cochées, ingrédients nommés, ses mots). */
export function containsAvoided(
  matches: readonly MatchedIngredient[],
  draft: Pick<OnboardingDraft, 'restrictions' | 'restrictionIngredients'>,
): boolean {
  const families = draftRestrictionFamilies(draft as OnboardingDraft)
  const slugs = new Set(draft.restrictionIngredients.map((i) => i.slug))
  const words = draftWords(draft as OnboardingDraft)
  return matches.some(
    (m) =>
      (m.slug ? slugs.has(m.slug) : false) ||
      (m.tags ?? []).some((t) => families.includes(t)) ||
      words.some((w) => estCeMot(w, m.name, m.input_token)),
  )
}

/** Un score et ce qui l'explique. `sure` : la vérification donnera exactement celui-là. */
export type ProductCompat = OnboardingCompat & { note: number; sure: boolean }

/**
 * Le score d'un produit pour elle : le sien et ceux qu'on lui propose, par le même
 * calcul, qui est aussi celui du serveur. Un ingrédient connu pour son souci (« Pour tes
 * boutons : niacinamide ») passe devant les bons points généraux.
 */
export function compatFor(
  draft: OnboardingDraft,
  product: Pick<ScannedProduct, 'name' | 'score' | 'category' | 'sheet'>,
  read: IngredientRead,
): ProductCompat | null {
  const calcul = exactScore(draft, product, read)
  if (!calcul) return null
  const { note, sure } = calcul
  const { skin, sensitive } = skinFor(draft, productPart(product))
  const wash = read.ok && draft.promise === 'doux' ? harshWash(read.list) : null
  const compat = buildOnboardingCompat({
    calcul,
    productName: product.name,
    ingredientCount: read.count,
    matches: read.ok ? read.matches : [],
    skin,
    restrictions: draft.restrictions,
    avoidIngredients: draft.restrictionIngredients,
    avoidWords: draftWords(draft),
    sensitive,
    // Des objectifs déduits de ses soucis ne se citent pas comme les siens.
    goals: draft.goalsTouched ? draft.goals : [],
    personalized: read.ok && draft.consent?.granted === true,
    // Le verdict a répondu « Il lave avec un sulfate » : le score ne l'oublie pas.
    wash,
  })
  if (!compat.personal) return { ...compat, note, sure }
  const mine = concernLine(draft.concerns, productFamily(product), read.list)
  if (!mine) return { ...compat, note, sure }
  // La même chose dite deux fois ne vaut qu'une ligne (« Glycérine, pour hydrater… »).
  const named = mine.split(' : ')[1].split(',')[0].toLowerCase()
  const others = compat.goodPoints.filter((g) => !g.toLowerCase().startsWith(named))
  return {
    ...compat,
    note,
    sure,
    goodPoints: [mine, ...others].slice(0, Math.min(MAX_GOOD, MAX_LINES - compat.badPoints.length)),
  }
}

/** Le score qu'un produit doit atteindre pour être proposé. Jamais sous `GOOD_FOR_YOU`. */
export function wantedScore(aim: BetterAim, mine: number): number {
  if (aim === 'also') return GOOD_FOR_YOU
  return Math.max(GOOD_FOR_YOU, mine + (aim === 'rated' ? NOTED_GAIN : MIN_GAIN))
}

/**
 * Garde ceux qui font VRAIMENT mieux pour elle, le plus utile d'abord : son score
 * et les points de présentation. À égalité, l'ordre de la présélection reste.
 *
 * Le premier est montré en entier : il lui faut un nom qui dit qu'il sert à la même
 * chose, et une marque qu'elle connaît, à défaut une marque vendue ici et un nom
 * qu'elle peut lire. Sinon, on ne montre rien (01/01/2027 : du bicarbonate de grande
 * marque proposé à la place d'un dentifrice).
 */
export function keepBetter(input: {
  draft: OnboardingDraft
  /** Son score, sur 100. En `rated`, la note du produit sur 100 (0 : sans note, ou rien de mieux noté). */
  mine: number
  read: readonly { product: AlternativeProduct; read: IngredientRead }[]
  aim?: BetterAim
}): BetterProduct[] {
  const aim = input.aim ?? 'better'
  const scanned = input.draft.scanned ?? null
  const wanted = wantedFor(input.draft, scanned)
  const least = wantedScore(aim, input.mine)
  // Rien de vérifié pour elle : le score ne lit aucune de ses réponses.
  const scoring: OnboardingDraft = aim === 'rated' ? { ...emptyDraft(new Date(0)), scanned } : input.draft
  // Même rayon : le remplaçant se lit comme le sien.
  const family = scanned ? productFamily(scanned) : 'autre'
  const out: BetterProduct[] = []
  for (const { product: p, read } of input.read) {
    // Composition illisible : on ne peut rien affirmer, on n'affiche pas.
    if (!read.ok || containsAvoided(read.matches, input.draft)) continue
    // « Il lave avec un sulfate », a dit le verdict du sien : pas un autre à la place.
    if (input.draft.promise === 'doux' && harshWash(read.list)) continue
    const compat = compatFor(
      scoring,
      // Son rayon à lui : c'est celui que sa fiche lira.
      { name: p.name ?? '', score: p.score, category: p.category ?? scanned?.category },
      read,
    )
    // Un score que la vérification pourrait changer ne s'annonce pas.
    if (!compat?.sure || compat.score < least) continue
    out.push({
      ean: p.ean,
      brand: p.brand?.trim() || null,
      name: p.name?.trim() ?? '',
      imageUrl: p.imageUrl,
      score: compat.score,
      label: compat.label,
      tone: compat.tone,
      goodPoints: compat.goodPoints,
      promise: promiseKept(input.draft.promise, family, read.list),
      helps: concernsHelped(scoring.concerns, family, read.list),
      note: compat.note,
      ingredientsText: p.ingredientsText,
      band: bandOf(read.list.map((i) => ({ position: i.position, colorRating: i.rating }))),
      sure:
        (!scanned || saysSameUse(p.name ?? '', { name: scanned.name, category: scanned.category })) &&
        (isFamousBrand(p.brand) || (isKnownBrand(p.brand) && readsInFrench(p))),
    })
  }
  const ranked = out
    .map((b, i) => ({ b, i, rank: b.score + appeal(b, wanted) }))
    .sort((x, y) => y.rank - x.rank || x.i - y.i)
    .map(({ b }) => b)
  const alike = ranked.filter((b) => !scanned || saysSameUse(b.name, { name: scanned.name, category: scanned.category }))
  const first =
    alike.find((b) => isFamousBrand(b.brand)) ?? alike.find((b) => isKnownBrand(b.brand) && readsInFrench(b))
  return first ? [first, ...ranked.filter((b) => b !== first)] : []
}

// ── Lecture du catalogue ─────────────────────────────────────────────────

interface CandidateRow {
  ean: string
  brand: string | null
  name: string | null
  image_url: string | null
  score: number | null
  score_label: string | null
  score_tone: string | null
  count_total: number | null
  ingredients_text: string | null
  count_orange?: number | null
  count_rouge?: number | null
  category?: string | null
}

const toCandidate = (r: CandidateRow): AlternativeProduct => ({
  ean: r.ean,
  brand: r.brand,
  name: r.name,
  imageUrl: r.image_url,
  score: r.score,
  scoreLabel: r.score_label,
  scoreTone: r.score_tone,
  countTotal: r.count_total,
  ingredientsText: r.ingredients_text,
  countOrange: r.count_orange ?? 0,
  countRouge: r.count_rouge ?? 0,
  category: r.category ?? null,
})

/** Requête du catalogue, réduite à ce qui sert ici (la table n'est pas typée). */
interface KnownQuery extends PromiseLike<{ data: unknown; error: unknown }> {
  select(columns: string): KnownQuery
  eq(column: string, value: unknown): KnownQuery
  like(column: string, pattern: string): KnownQuery
  in(column: string, values: readonly string[]): KnownQuery
  gte(column: string, value: number): KnownQuery
  not(column: string, operator: string, value: unknown): KnownQuery
  order(column: string, options: { ascending: boolean }): KnownQuery
  limit(count: number): KnownQuery
}

/**
 * Les marques qu'on trouve ici, dans ce rayon exact (0,3 à 1,3 s sur les 470 000
 * produits). `clean` : seulement celles qui ont une photo de vitrine (une sur dix :
 * sans cette lecture à part, elles se perdent sous les autres). Ne lève jamais.
 */
async function fetchKnownBrands(category: string, clean: boolean): Promise<AlternativeProduct[]> {
  try {
    const known = (db().from('catalog' as never) as unknown as KnownQuery)
      .select('ean, brand, name, image_url, score, score_label, score_tone, count_total, ingredients_text, category')
      .eq('is_active', true)
      .eq('category', category)
      .in('brand', KNOWN_BRANDS)
      .gte('score', MIN_QUALITY)
    const { data, error } = await (clean
      ? known.like('image_url', '%/photos/products/%')
      : known.not('image_url', 'is', null)
    )
      .order('score', { ascending: false })
      .limit(KNOWN_MAX)
    return error || !Array.isArray(data) ? [] : (data as CandidateRow[]).map(toCandidate)
  } catch {
    return []
  }
}

/** Une famille de rayons (« hygiene-du-corps/produit-de-bain »), et pas un rayon. */
const isFamily = (category: string): boolean => category in CANONICAL_LEAF

/**
 * Les rayons où chercher, le plus précis d'abord. Une partie du catalogue est rangée
 * dans la famille (633 produits de bain) et non dans le vrai rayon (27 217 gels
 * douche) : on lit alors les deux. Sans ça, le remplaçant d'une douche sortait du
 * fond du petit rayon. Pour un soin sans rayon précis, le visage et le corps ne se
 * mélangent pas.
 */
export function shelvesFor(
  query: Pick<AlternativesQuery, 'kind' | 'value'>,
  product: Pick<ScannedProduct, 'name' | 'category'>,
): string[] {
  const value = query.value.replace(/\/%$/, '')
  if (query.kind === 'exact' && !isFamily(value)) return withNeighbour(value)
  const leaf = refineLeaf(value, product.name)
  const face =
    value === 'soin-du-corps-et-visage/creme-hydratante' &&
    leaf === CANONICAL_LEAF[value] &&
    productPart({ name: product.name, category: null }) === 'visage'
  const shelf = face ? `${value}/creme-visage` : leaf
  return [...new Set([...withNeighbour(shelf), ...(query.kind === 'exact' ? [value] : [])])]
}

/** Des familles sans vrai sous-rayon : 3 678 solaires sont rangés un cran plus bas que les 11 283 autres. */
const FLAT_FAMILY = /^(produit-solaire\/(?:creme-solaire|apres-soleil|autobronzant)|hygiene-dentaire\/(?:dentifrice-adulte|bain-de-bouche))\//

/** Un petit rayon, et le grand d'à côté. 37 huiles de douche dans le leur : les autres sont parmi les gels douche. */
const withNeighbour = (shelf: string | null): string[] => {
  if (!shelf) return []
  const big = shelf.endsWith('/huile-de-douche') ? 'hygiene-du-corps/produit-de-bain/gel-douche' : FLAT_FAMILY.exec(shelf)?.[1]
  return big ? [shelf, big] : [shelf]
}

const SKIN_SHELF = /^(soin-du-corps-et-visage|hygiene-du-corps)\//
const HAIR_CARE = 'coiffure/soin-capillaire'
const SUN_CARE = 'produit-solaire/creme-solaire'

/**
 * Où regarder quand son rayon n'a rien : celui que dit son nom. Une crème pour les mains
 * est rangée parmi les crèmes du visage, une eau micellaire parmi les soins
 * anti-imperfections, un sérum pour les cheveux parmi les lissages, une huile SPF 30 parmi
 * les huiles de bronzage. `null` : nulle part ailleurs. Jamais d'un rayon pour enfant à un rayon d'adulte, ni des cheveux à la peau.
 */
export function secondShelf(p: Pick<ScannedProduct, 'name' | 'category'>): string | null {
  const filed = p.category ?? ''
  if (isForChild(p)) return null
  const other = (shelf: string | null) => (shelf === filed ? null : shelf)
  if (filed.startsWith(`${HAIR_CARE}/`)) return other(refineLeaf(HAIR_CARE, p.name))
  if (/^(produit-solaire|soin-du-corps-et-visage)\//.test(filed) && isSunscreen(p.name)) return filed.startsWith(SUN_CARE) ? null : SUN_CARE
  // « Cheveux secs », « cheveux bouclés » : le même geste qu'un shampooing de tous les jours.
  if (filed.startsWith('coiffure/shampooing/shampooing-cheveux-')) return CANONICAL_LEAF['coiffure/shampooing']
  if (!SKIN_SHELF.test(filed)) return null
  if (kindOf(p.name) === 'tonique') return other('soin-du-corps-et-visage/nettoyant-visage/tonique-visage')
  const family = productNameToCategoryPrefix(p.name)?.replace(/\/%$/, '')
  return family && SKIN_SHELF.test(family) && !filed.startsWith(family) ? refineLeaf(family, p.name) : null
}

async function fetchCandidates(
  query: Pick<AlternativesQuery, 'kind' | 'value'>,
  offset: number,
): Promise<AlternativeProduct[]> {
  const page = { p_limit: PAGE, p_offset: offset }
  const { data, error } =
    query.kind === 'prefix'
      ? await supabase.rpc('cosme_check_alternatives_by_category_prefix' as never, { p_prefix: query.value, ...page } as never)
      : await supabase.rpc('cosme_check_alternatives_by_category_exact' as never, { p_category: query.value, ...page } as never)
  if (error) throw error
  const shelf = query.kind === 'exact' ? query.value : null
  return ((data as CandidateRow[] | null) ?? []).map((r) => ({ ...toCandidate(r), category: shelf }))
}

/** Ce qu'une recherche a donné. */
export interface BetterSearch {
  list: BetterProduct[]
  /** Produits du rayon vraiment regardés. */
  looked: number
  /** Chacun est mieux noté que le sien : vrai en `better`, et en `rated` quand il y en a. */
  higher: boolean
  /**
   * Pourquoi la liste est vide. `shelf` : on ne sait pas où le ranger ; `network` : pas pu
   * lire, redemander a un sens ; `nothing` : le rayon a été regardé, rien ne convient.
   */
  why?: 'nothing' | 'shelf' | 'network'
}
const SHELF_UNKNOWN: BetterSearch = { list: [], looked: 0, higher: false, why: 'shelf' }
const NOT_READ: BetterSearch = { list: [], looked: 0, higher: false, why: 'network' }

type Read = { product: AlternativeProduct; read: IngredientRead }

/**
 * Le rayon du sien. Une fiche connaît d'abord un type (« Soin visage »), et le vrai rayon
 * une demi-seconde plus tard : sans le relire ici, une fiche rouverte cherchait avec le nom
 * seul, et se taisait (01/01/2027, 412 analyses sur 421 n'ont pas gardé leur rayon).
 */
async function shelfOf(p: ScannedProduct): Promise<string | null> {
  const known = p.category ?? null
  if (!p.ean || isSpecificCategorySlug(known)) return known
  return (await fetchCategory(p.ean)) ?? known
}

/** Ce qu'elle évite, refus écrits dans un « Autre » compris. */
const draftAvoids = (d: OnboardingDraft): string =>
  avoidText(
    {
      allergiesFreeform: d.allergiesFreeform,
      otherSkinTypeFace: d.skinOther,
      otherSkinTypeBody: d.bodyOther,
      otherConcerns: d.otherConcerns,
      otherHair: d.hairOther,
      otherGoals: d.otherGoals,
    },
    d.consent?.granted === true,
    [d.otherPains, d.otherTried],
  )

/** Les mêmes refus, un par un : ils comptent dans le score comme une case cochée. */
const draftWords = (d: OnboardingDraft): AvoidedWord[] => motsDits(draftAvoids(d))

async function search(
  asked: OnboardingDraft,
  scanned: ScannedProduct,
  mine: number,
  aim: BetterAim,
): Promise<BetterSearch> {
  const families = asked.consent?.granted === true ? draftRestrictionFamilies(asked) : []
  const [category, familyNames] = await Promise.all([
    shelfOf(scanned),
    // Raté : la composition lue (familles de chaque ingrédient) écarte quand même.
    fetchFamilyIngredientNames(families).catch(() => [] as string[]),
  ])
  const exclusion = buildExclusionSet({
    restrictions: { families, ingredients: asked.restrictionIngredients },
    familyIngredientNames: familyNames,
    allergiesFreeform: draftAvoids(asked),
  })
  const inShelf = (shelf: string | null) => searchShelf({ ...asked, scanned: { ...scanned, category: shelf } }, exclusion, mine, aim)
  const found = await inShelf(category)
  const second = found.why === 'nothing' ? secondShelf({ name: scanned.name, category }) : null
  const other = second ? await inShelf(second) : found
  return other.list.length > 0 ? other : found
}

/** Cherche dans le rayon de son produit, et lui seul. */
async function searchShelf(
  draft: OnboardingDraft & { scanned: ScannedProduct },
  exclusion: ExclusionSet,
  mine: number,
  aim: BetterAim,
): Promise<BetterSearch> {
  const product = draft.scanned
  const category = product.category ?? null
  const query = resolveAlternativesQuery({ catalogCategory: category, productName: product.name })
  if (!query || isMisfiled({ name: product.name, category })) return SHELF_UNKNOWN
  const shelves = shelvesFor(query, product)
  // Rayon déduit du nom : les mieux notés de toute la famille, sinon ceux de chaque rayon.
  const aisles: Pick<AlternativesQuery, 'kind' | 'value'>[] =
    query.kind === 'prefix' ? [query] : shelves.map((value) => ({ kind: 'exact', value }))
  const byEan = new Map<string, AlternativeProduct>()
  const add = (rows: readonly AlternativeProduct[]) =>
    rows.forEach((r) => {
      if (!byEan.has(r.ean)) byEan.set(r.ean, r)
    })
  let picked: AlternativeProduct[] = []
  for (let page = 0; page < PAGES_MAX; page++) {
    const [best, known] = await Promise.all([
      Promise.all(aisles.map((a) => fetchCandidates(a, page * PAGE))),
      page > 0
        ? Promise.resolve([])
        : Promise.all(shelves.flatMap((s) => [fetchKnownBrands(s, true), fetchKnownBrands(s, false)])),
    ])
    // Les mieux notés d'abord : leurs comptes de couleurs viennent de la base.
    best.forEach(add)
    known.forEach(add)
    picked = shortlist({ candidates: [...byEan.values()], mine: product, exclusion, draft, max: READ_MAX * 2 })
    if (picked.length >= READ_MAX || best.every((rows) => rows.length < PAGE)) break
  }
  const looked = byEan.size
  const seen: Read[] = []
  // « Mieux noté » n'a plus de place au-dessus de 19 : on ne lit que la première dizaine.
  const reachable = aim !== 'rated' || wantedScore(aim, mine) <= 100
  // Aucun des douze premiers ne lui va : les douze suivants, une seule fois.
  for (const batch of [picked.slice(0, READ_MAX), ...(reachable ? [picked.slice(READ_MAX)] : [])]) {
    const read: Read[] = await Promise.all(
      batch.map(async (p) => {
        // Cherché dans toute une famille : le vrai rayon de chacun reste à lire.
        const [read, category] = await Promise.all([
          readProduct({ ean: p.ean, ingredientsText: p.ingredientsText ?? '' }),
          p.category ?? fetchCategory(p.ean),
        ])
        return { product: { ...p, category }, read }
      }),
    )
    // Toutes les listes illisibles d'un coup : c'est le réseau, pas le rayon.
    if (read.length > 0 && read.every((r) => !r.read.ok)) return NOT_READ
    seen.push(...read)
    const list = reachable ? keepBetter({ draft, mine, read, aim }) : []
    // Un produit sans note n'a pas de « mieux noté ».
    if (list.length > 0) return { list, looked, higher: aim !== 'also' && mine > 0 }
  }
  // Personne de mieux noté : d'autres bien notés, et on ne dit plus « mieux ».
  const noted = aim === 'rated' ? keepBetter({ draft, mine: 0, read: seen, aim }) : []
  if (noted.length > 0) return { list: noted, looked, higher: false }
  return { list: [], looked, higher: false, why: 'nothing' }
}

/**
 * En dessous, l'écart demandé est toujours tenu : un produit à 12 % et un autre à 55 %
 * se cherchent pareil. Le score calculé ici et celui de la fiche partagent donc la
 * même recherche.
 */
export const searchFloor = (mine: number): number => Math.max(mine, GOOD_FOR_YOU - MIN_GAIN)

const memo = new Map<string, Promise<BetterSearch>>()

/**
 * Cherche de meilleurs produits pour ce brouillon. Une seule recherche par
 * produit et par réponses identiques. Ne lève jamais : tout échec vaut « rien ».
 */
export function findBetter(draft: OnboardingDraft, score: number, aim: BetterAim = 'better'): Promise<BetterSearch> {
  const product = draft.scanned
  const mine = aim === 'better' ? searchFloor(score) : Math.max(0, score)
  if (!product) return Promise.resolve(SHELF_UNKNOWN)
  if (aim === 'better' && mine >= GOOD_FOR_YOU) return Promise.resolve({ ...NOT_READ, why: 'nothing' })
  const key = JSON.stringify([
    aim,
    product.ean ?? product.name,
    mine,
    draft.skinTest,
    draft.skinSensitive,
    draft.bodySkin,
    draft.restrictions,
    draft.families ?? [],
    draft.restrictionIngredients.map((i) => i.slug),
    draftAvoids(draft),
    draft.skinOther ?? '',
    draft.concerns,
    draft.promise ?? '',
    draft.goalsTouched ? draft.goals : [],
    draft.account ?? [draft.hair, draft.hairOther ?? '', draft.otherGoals ?? ''],
  ])
  let pending = memo.get(key)
  if (!pending) {
    let timer: ReturnType<typeof setTimeout>
    const timeout = new Promise<BetterSearch>((resolve) => {
      timer = setTimeout(() => resolve(NOT_READ), SEARCH_TIMEOUT_MS)
    })
    pending = Promise.race([search(draft, product, mine, aim).catch(() => NOT_READ), timeout]).finally(() =>
      clearTimeout(timer),
    )
    memo.set(key, pending)
    // Rien trouvé (ou réseau coupé) : une prochaine demande pourra réessayer.
    void pending.then(({ list }) => {
      if (list.length === 0) memo.delete(key)
    })
  }
  return pending
}
