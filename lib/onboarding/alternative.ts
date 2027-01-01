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
 *      (`resolveAlternativesQuery`), rien si aucun signal n'est fiable ;
 *   2. les candidats : les marques qu'on trouve ici (`lib/catalog/knownBrands.ts`)
 *      et les mieux notés (`cosme_check_alternatives_by_category_*`) ;
 *   3. on écarte ce qui contient un ingrédient qu'elle évite, une forme opposée
 *      (pas d'huile pour une crème), une fiche sans image ou sans nom lisible ;
 *   4. on lit la composition des meilleurs et on les note AVEC SON PROFIL, par le
 *      même moteur que son produit (`buildOnboardingCompat`).
 *
 * On ne montre que ce qui a été vérifié pour elle : pas de candidat assez bon,
 * pas d'écran. Le nombre annoncé est compté, jamais estimé.
 *
 * Choix (étapes 3 et 4) pur, testé dans `lib/__tests__/onboardingAlternative.test.ts`.
 */

import type { CompatTone } from '../../supabase/functions/personal-insights/compat'
import {
  buildExclusionSet,
  filterAlternatives,
  normalizeToken,
  type AlternativeProduct,
  type ExclusionSet,
} from '@/lib/analysis/alternativesFilter'
import { groupByFormulation } from '@/lib/analysis/alternativesFormulation'
import { applyColorCap } from '@/lib/analysis/scoreCap'
import { fetchFamilyIngredientNames } from '@/lib/catalog/familyIngredientNames'
import { KNOWN_BRANDS, brandHouse, isKnownBrand } from '@/lib/catalog/knownBrands'
import { CANONICAL_LEAF, resolveAlternativesQuery } from '@/lib/catalog/productTypeCategory'
import { classifyFormulation, type Galenic } from '@/lib/inci/formulation'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { draftRestrictionFamilies } from '@/lib/onboarding/buildPreferences'
import { buildOnboardingCompat, type OnboardingCompat } from '@/lib/onboarding/compat'
import type { OnboardingDraft, ScannedProduct } from '@/lib/onboarding/draft'
import { productFamily, productPart, skinFor } from '@/lib/onboarding/product'
import { fetchCategory, matchIngredients, type IngredientRead } from '@/lib/onboarding/productLookup'
import { concernLine, promiseKept } from '@/lib/onboarding/promiseVerdict'
import type { MatchedIngredient } from '@/lib/onboarding/verdict'
import { db, supabase } from '@/lib/supabase/client'

/** Dès ce score, un produit « te va » : on ne lui cherche pas de remplaçant. */
export { GOOD_FOR_YOU }
/** En dessous de cet écart, « mieux » ne se voit pas : on se tait. */
export const MIN_GAIN = 10
/** Sous 14 sur 20, une formule n'est pas un « mieux », même sans ce qu'elle évite. */
const MIN_QUALITY = 14
/**
 * Ordre de présentation, en points ajoutés au score : une marque qu'on trouve en
 * rayon, un nom en français, et une crème pour remplacer une crème. Ils ne
 * servent qu'à choisir laquelle montrer d'abord ; le score affiché, lui, n'est
 * jamais retouché.
 */
const KNOWN_BONUS = 20
const FRENCH_BONUS = 10
const SAME_KIND_BONUS = 15
/** Lignes lues par page, et pages au plus. */
const PAGE = 40
const PAGES_MAX = 2
/** Produits de marques connues regardés, en une seule lecture. */
const KNOWN_MAX = 60
/** Candidats dont on lit vraiment la composition (une requête chacun, en parallèle). */
const READ_MAX = 8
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
  /** « Pour hydrater, il a de quoi : glycérine, 2e sur 18. », quand sa liste l'affirme. */
  promise: string | null
}

/** Lignes d'un score : à surveiller et bons points, 3 de chaque au plus, 5 en tout. */
const MAX_LINES = 5
const MAX_GOOD = 3

// ── Choix des candidats (pur) ────────────────────────────────────────────

const JUNK_NAME = /en cours de cr[ée]ation|sans nom|^\s*(produit|product|test)\s*$/i
const NO_BRAND = /inconnu|unknown|^\s*(n\/?a|-|\.)\s*$/i
/** Échantillon : 5 ml ou moins. */
const SAMPLE = /(?:^|[^\d.,])[0-5](?:[.,]\d+)?\s?ml\b/

/**
 * Produits faits pour quelqu'un d'autre, ou pour un autre geste. Écartés, sauf si
 * le sien est du même genre : on ne remplace pas une crème visage par un soin
 * bébé, ni une lotion douce par un peeling. Comparés sans accents.
 */
const OTHER_USE: readonly RegExp[] = [
  /\b(bebes?|baby|babies|kids?|enfants?|juniors?|ados?|peques)\b/,
  /\b(hommes?|men|man)\b/,
  /\b(yeux|eyes?|cils)\b/,
  /\b(levres?|lips?)\b/,
  /\b(solaire|spf ?\d*|autobronzant|sun|sunscreen)\b/,
  /\b(barbe|beard|rasage|shave|shaving)\b/,
  /\b(intime|intimate)\b/,
  /\b(tattoo|tatouages?)\b/,
  /\b(teintee?|tinted|bb|cc)\b/,
  // Éclaircir la peau n'est pas un soin : jamais proposé.
  /\b(eclaircissant\w*|lightening|whitening|blanchissant\w*)\b/,
  // Coffrets, et bases à mélanger soi-même.
  /\b(coffrets?|kit|lot de|tensio-?actif|sur mesure|base (micellaire|shampo\w*|lavante|neutre))\b/,
  /\b(peelings?|exfoliant\w*|exfoliat\w*|gommages?|scrub|aha|bha|retinol|retinal|acide (citrique|glycolique|salicylique|lactique|mandelique|azelaique))\b/,
]

/** Ce qu'est le produit, lu dans son nom (français ou anglais). */
const KINDS: readonly [string, RegExp][] = [
  ['apres-shampooing', /\b(apres-? ?shampo\w*|conditioner|demelant)\b/],
  ['shampooing', /\bshampo\w*/],
  ['micellaire', /\bmicella\w*/],
  ['serum', /\b(serum|concentre)\b/],
  ['masque', /\b(masque|mask)\b/],
  ['deodorant', /\bdeodorant/],
  ['dentifrice', /\b(dentifrice|toothpaste)\b/],
  ['nettoyant', /\b(gel douche|gel nettoyant|nettoyant\w*|lavant\w*|douche|wash|cleanser|cleansing|savon|soap|mousse)\b/],
  ['baume', /\b(baume|balm)\b/],
  ['huile', /\b(huile|oil)\b/],
  ['lait', /\b(lait|milk|lotion)\b/],
  ['creme', /\b(creme|cream|soin|hydratant\w*|moisturizer)\b/],
]

export function kindOf(name: string | null): string | null {
  const n = normalizeToken(name ?? '')
  return KINDS.find(([, re]) => re.test(n))?.[0] ?? null
}

const otherUse = (name: string | null): boolean[] => {
  const n = normalizeToken(name ?? '')
  return OTHER_USE.map((re) => re.test(n))
}

/** Vrai si ce produit vise un public ou un geste que le sien ne vise pas. */
export function isForSomethingElse(name: string | null, mine: string): boolean {
  const own = otherUse(mine)
  return otherUse(name).some((yes, i) => yes && !own[i])
}

/** Une fiche qu'on peut montrer : une image, une marque, un vrai nom, une composition. */
export function isShowable(p: AlternativeProduct): boolean {
  const name = p.name?.trim() ?? ''
  const brand = p.brand?.trim() ?? ''
  return (
    Boolean(p.imageUrl) &&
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

const qualityOf = (p: AlternativeProduct): number => applyColorCap(p.score ?? 0, p.countOrange, p.countRouge)

/** La même, avec les couleurs comptées dans la composition lue (les marques connues arrivent sans). */
function readQuality(p: AlternativeProduct, matches: readonly MatchedIngredient[]): number {
  const count = (rating: string) => matches.filter((m) => m.color_rating === rating).length
  return applyColorCap(p.score ?? 0, Math.max(p.countOrange, count('Orange')), Math.max(p.countRouge, count('Rouge')))
}

/** Même produit que le sien : même code, ou même marque et même nom (formats, doublons). */
function isSame(p: AlternativeProduct, mine: Pick<ScannedProduct, 'ean' | 'brand' | 'name'>): boolean {
  const pad = (e: string) => e.padStart(13, '0')
  if (mine.ean && pad(p.ean) === pad(mine.ean)) return true
  const key = (b: string | null, n: string | null) => normalizeToken([b, n].filter(Boolean).join(' '))
  return key(p.brand, p.name) === key(mine.brand, mine.name)
}

/** Points de présentation d'un produit (voir plus haut). */
function appeal(p: Pick<AlternativeProduct, 'ean' | 'brand' | 'name'>, kind: string | null): number {
  return (
    (isKnownBrand(p.brand) ? KNOWN_BONUS : 0) +
    (isFrenchEan(p.ean) ? FRENCH_BONUS : 0) +
    (kind !== null && kindOf(p.name) === kind ? SAME_KIND_BONUS : 0)
  )
}

/**
 * Les candidats à lire, du plus au moins intéressant : même forme d'abord, puis
 * la note et les points de présentation. Un seul produit par marque : cinq pots
 * de la même gamme ne font pas cinq vraies pistes, et le nombre annoncé doit être
 * celui des vraies pistes.
 */
export function shortlist(input: {
  candidates: readonly AlternativeProduct[]
  mine: Pick<ScannedProduct, 'ean' | 'brand' | 'name' | 'ingredientsText' | 'score'>
  exclusion: ExclusionSet
  max?: number
}): AlternativeProduct[] {
  const { mine, exclusion, max = READ_MAX } = input
  const source: Galenic = classifyFormulation(mine.ingredientsText).galenic
  const kind = kindOf(mine.name)
  const usable = filterAlternatives(
    input.candidates.filter(
      (p) =>
        isShowable(p) && !isSame(p, mine) && qualityOf(p) >= MIN_QUALITY && !isForSomethingElse(p.name, mine.name),
    ),
    exclusion,
  )
  const { same, fallback } = groupByFormulation(usable, source, (p) => classifyFormulation(p.ingredientsText).galenic)
  const interest = (p: AlternativeProduct) => qualityOf(p) * 5 + appeal(p, kind)
  const byInterest = (a: AlternativeProduct, b: AlternativeProduct) => interest(b) - interest(a)
  const out: AlternativeProduct[] = []
  const houses = new Set<string>()
  for (const p of [...same.slice().sort(byInterest), ...fallback.slice().sort(byInterest)]) {
    const house = brandHouse(p.brand)
    if (houses.has(house)) continue
    houses.add(house)
    out.push(p)
    if (out.length >= max) break
  }
  return out
}

/** Vrai si la composition LUE contient ce qu'elle évite (familles cochées, ingrédients nommés). */
export function containsAvoided(
  matches: readonly MatchedIngredient[],
  draft: Pick<OnboardingDraft, 'restrictions' | 'restrictionIngredients'>,
): boolean {
  const families = draftRestrictionFamilies(draft as OnboardingDraft)
  const slugs = new Set(draft.restrictionIngredients.map((i) => i.slug))
  return matches.some((m) => (m.slug ? slugs.has(m.slug) : false) || (m.tags ?? []).some((t) => families.includes(t)))
}

/**
 * Le score d'un produit pour elle : le sien et ceux qu'on lui propose, par le même
 * calcul. Un ingrédient connu pour son souci (« Pour tes boutons : niacinamide, 2e
 * sur 21 ») passe devant les bons points généraux.
 */
export function compatFor(
  draft: OnboardingDraft,
  product: { name: string; score: number | null; scoreLabel: string | null; category?: string | null },
  read: IngredientRead,
): OnboardingCompat | null {
  const { skin, sensitive } = skinFor(draft, productPart(product))
  const compat = buildOnboardingCompat({
    productName: product.name,
    score: product.score,
    scoreLabel: product.scoreLabel,
    ingredientCount: read.count,
    matches: read.ok ? read.matches : [],
    skin,
    restrictions: draft.restrictions,
    avoidIngredients: draft.restrictionIngredients,
    sensitive,
    // Des objectifs déduits de ses soucis ne se citent pas comme les siens.
    goals: draft.goalsTouched ? draft.goals : [],
    personalized: read.ok && draft.consent?.granted === true,
  })
  if (!compat?.personal) return compat
  const mine = concernLine(draft.concerns, productFamily(product), read.list)
  if (!mine) return compat
  // La même chose dite deux fois ne vaut qu'une ligne (« Glycérine, pour hydrater… »).
  const named = mine.split(' : ')[1].split(',')[0].toLowerCase()
  const others = compat.goodPoints.filter((g) => !g.toLowerCase().startsWith(named))
  return {
    ...compat,
    goodPoints: [mine, ...others].slice(0, Math.min(MAX_GOOD, MAX_LINES - compat.badPoints.length)),
  }
}

/**
 * Garde ceux qui font VRAIMENT mieux pour elle, le plus utile d'abord : son score
 * et les points de présentation. À égalité, l'ordre de la présélection reste.
 */
export function keepBetter(input: {
  draft: OnboardingDraft
  mine: number
  read: readonly { product: AlternativeProduct; read: IngredientRead }[]
}): BetterProduct[] {
  const scanned = input.draft.scanned ?? null
  const kind = kindOf(scanned?.name ?? null)
  // Même rayon : le remplaçant se lit comme le sien.
  const family = scanned ? productFamily(scanned) : 'autre'
  const out: BetterProduct[] = []
  for (const { product: p, read } of input.read) {
    // Composition illisible : on ne peut rien affirmer, on n'affiche pas.
    if (!read.ok || containsAvoided(read.matches, input.draft)) continue
    const compat = compatFor(
      input.draft,
      { name: p.name ?? '', score: readQuality(p, read.matches), scoreLabel: p.scoreLabel, category: scanned?.category },
      read,
    )
    if (!compat || compat.score < GOOD_FOR_YOU || compat.score < input.mine + MIN_GAIN) continue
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
    })
  }
  return out
    .map((b, i) => ({ b, i, rank: b.score + appeal(b, kind) }))
    .sort((x, y) => y.rank - x.rank || x.i - y.i)
    .map(({ b }) => b)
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
})

/** Requête du catalogue, réduite à ce qui sert ici (la table n'est pas typée). */
interface KnownQuery extends PromiseLike<{ data: unknown; error: unknown }> {
  select(columns: string): KnownQuery
  eq(column: string, value: unknown): KnownQuery
  in(column: string, values: readonly string[]): KnownQuery
  gte(column: string, value: number): KnownQuery
  not(column: string, operator: string, value: unknown): KnownQuery
  order(column: string, options: { ascending: boolean }): KnownQuery
  limit(count: number): KnownQuery
}

/**
 * Les marques qu'on trouve ici, dans ce rayon exact (0,3 à 0,8 s sur les 470 000
 * produits). Ne lève jamais : sans elles, les mieux notés suffisent.
 */
async function fetchKnownBrands(category: string): Promise<AlternativeProduct[]> {
  try {
    const { data, error } = await (db().from('catalog' as never) as unknown as KnownQuery)
      .select('ean, brand, name, image_url, score, score_label, score_tone, count_total, ingredients_text')
      .eq('is_active', true)
      .eq('category', category)
      .in('brand', KNOWN_BRANDS)
      .gte('score', MIN_QUALITY)
      .not('image_url', 'is', null)
      .order('score', { ascending: false })
      .limit(KNOWN_MAX)
    return error || !Array.isArray(data) ? [] : (data as CandidateRow[]).map(toCandidate)
  } catch {
    return []
  }
}

async function fetchCandidates(query: { kind: 'exact' | 'prefix'; value: string }, offset: number): Promise<AlternativeProduct[]> {
  const page = { p_limit: PAGE, p_offset: offset }
  const { data, error } =
    query.kind === 'prefix'
      ? await supabase.rpc('cosme_check_alternatives_by_category_prefix' as never, { p_prefix: query.value, ...page } as never)
      : await supabase.rpc('cosme_check_alternatives_by_category_exact' as never, { p_category: query.value, ...page } as never)
  if (error) throw error
  return ((data as CandidateRow[] | null) ?? []).map(toCandidate)
}

/** Ce qu'une recherche a donné. `looked` : produits du rayon vraiment regardés. */
export interface BetterSearch {
  list: BetterProduct[]
  looked: number
}
const NOTHING: BetterSearch = { list: [], looked: 0 }

async function search(draft: OnboardingDraft, product: ScannedProduct, mine: number): Promise<BetterSearch> {
  const families = draft.consent?.granted === true ? draftRestrictionFamilies(draft) : []
  const [category, familyNames] = await Promise.all([
    // Un brouillon d'avant le 31/12/2026 n'a pas gardé son rayon : on le relit.
    product.category || !product.ean ? Promise.resolve(product.category ?? null) : fetchCategory(product.ean),
    // Raté : la composition lue (familles de chaque ingrédient) écarte quand même.
    fetchFamilyIngredientNames(families).catch(() => [] as string[]),
  ])
  const query = resolveAlternativesQuery({ catalogCategory: category, productName: product.name })
  if (!query) return NOTHING
  const exclusion = buildExclusionSet({
    restrictions: { families, ingredients: draft.restrictionIngredients },
    familyIngredientNames: familyNames,
    allergiesFreeform: draft.allergiesFreeform,
  })
  // Rayon large (déduit du nom) : on lit les marques connues dans sa feuille principale.
  const leaf = query.kind === 'exact' ? query.value : CANONICAL_LEAF[query.value.replace(/\/%$/, '')]
  const byEan = new Map<string, AlternativeProduct>()
  const add = (rows: readonly AlternativeProduct[]) =>
    rows.forEach((r) => {
      if (!byEan.has(r.ean)) byEan.set(r.ean, r)
    })
  let picked: AlternativeProduct[] = []
  for (let page = 0; page < PAGES_MAX; page++) {
    const [best, known] = await Promise.all([
      fetchCandidates(query, page * PAGE),
      page === 0 && leaf ? fetchKnownBrands(leaf) : Promise.resolve([]),
    ])
    // Les mieux notés d'abord : leurs comptes de couleurs viennent de la base.
    add(best)
    add(known)
    picked = shortlist({ candidates: [...byEan.values()], mine: product, exclusion })
    if (picked.length >= READ_MAX || best.length < PAGE) break
  }
  const read = await Promise.all(
    picked.map(async (p) => ({ product: p, read: await matchIngredients(p.ingredientsText ?? '') })),
  )
  return { list: keepBetter({ draft, mine, read }), looked: byEan.size }
}

const memo = new Map<string, Promise<BetterSearch>>()

/**
 * Cherche de meilleurs produits pour ce brouillon. Une seule recherche par
 * produit et par réponses identiques. Ne lève jamais : tout échec vaut « rien ».
 */
export function findBetter(draft: OnboardingDraft, mine: number): Promise<BetterSearch> {
  const product = draft.scanned
  if (!product || mine >= GOOD_FOR_YOU) return Promise.resolve(NOTHING)
  const key = JSON.stringify([
    product.ean ?? product.name,
    mine,
    draft.skinTest,
    draft.skinSensitive,
    draft.bodySkin,
    draft.restrictions,
    draft.restrictionIngredients.map((i) => i.slug),
    draft.allergiesFreeform ?? '',
    draft.concerns,
    draft.promise ?? '',
    draft.goalsTouched ? draft.goals : [],
  ])
  let pending = memo.get(key)
  if (!pending) {
    let timer: ReturnType<typeof setTimeout>
    const timeout = new Promise<BetterSearch>((resolve) => {
      timer = setTimeout(() => resolve(NOTHING), SEARCH_TIMEOUT_MS)
    })
    pending = Promise.race([search(draft, product, mine).catch(() => NOTHING), timeout]).finally(() =>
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
