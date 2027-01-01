/**
 * Lecture du catalogue SANS compte, pour l'étape « Ton premier scan ».
 *
 * L'Edge Function `product-by-barcode` et l'analyseur exigent une session :
 * avant l'inscription, on lit donc directement ce que la clé publique autorise
 * (vérifié le 28/09/2026) :
 *   - la table `cosme_check.catalog` (lecture) ;
 *   - la RPC `cosme_check_search_catalog` (recherche texte indexée) ;
 *   - la RPC `cosme_check_match_inci_batch` (couleur et familles par ingrédient).
 *
 * Tout échec renvoie `null` / `[]` : l'écran propose alors une autre voie
 * (chercher par nom, produits populaires), il ne plante jamais.
 */

import { db, supabase } from '@/lib/supabase/client'
import { shownName } from '@/lib/inci/displayName'
import { readEanAnalysis, type CachedAnalysisJson } from '@/lib/analysis/eanAnalysis'
import type { AnalyseItem } from '@/lib/analysis/types'
import { readInciList } from '@/lib/inci/list'
import { parseInciList } from '@/lib/inci/parser'
import type { ScannedProduct, Sheet } from '@/lib/onboarding/draft'
import type { Ing } from '@/lib/onboarding/promise'
import { namedOf, type MatchedIngredient } from '@/lib/onboarding/verdict'

import type { ScoreItem } from '../../supabase/functions/personal-insights/score'

interface CatalogRow {
  ean: string | null
  brand: string | null
  name: string | null
  image_url: string | null
  ingredients_text: string | null
  score: number | null
  score_label: string | null
  category?: string | null
}

const COLUMNS = 'ean, brand, name, image_url, ingredients_text, score, score_label, category'

/** Requêtes PostgREST non typées (la table n'est pas dans `Database`). */
interface CatalogQuery {
  select: (cols: string) => CatalogQuery
  eq: (col: string, val: unknown) => CatalogQuery
  in: (col: string, vals: unknown[]) => CatalogQuery
  not: (col: string, op: string, val: unknown) => CatalogQuery
  limit: (n: number) => CatalogQuery
  then: PromiseLike<{ data: unknown; error: unknown }>['then']
}

function catalog(): CatalogQuery {
  return db().from('catalog' as never) as unknown as CatalogQuery
}

export function toScannedProduct(row: CatalogRow): ScannedProduct | null {
  const inci = row.ingredients_text?.trim()
  const name = row.name?.trim()
  if (!inci || !name) return null
  return {
    ean: row.ean ?? null,
    brand: row.brand?.trim() || null,
    name,
    imageUrl: row.image_url ?? null,
    ingredientsText: inci,
    score: typeof row.score === 'number' ? row.score : null,
    scoreLabel: row.score_label ?? null,
    category: row.category?.trim() || null,
  }
}

/** Même garde que le serveur : on rejette tout ce qui n'est pas un EAN/UPC. */
export const BARCODE_RE = /^\d{8,14}$/

/**
 * Formes d'un code à chercher. Le catalogue range les codes courts (8 et 12
 * chiffres : Nivea, NYX, The Ordinary, Fenty…) sur 13, avec des zéros devant ;
 * la caméra rend le code court. Même règle que `product-by-barcode` côté
 * serveur. Sans elle, le parcours disait « je ne le connais pas » d'un produit
 * connu (24 codes sur les 503 scannés dans l'app du 24/10 au 31/12/2026).
 */
export function eanForms(code: string): string[] {
  const c = code.trim()
  if (!BARCODE_RE.test(c)) return []
  return c.length < 13 ? [c, c.padStart(13, '0')] : [c]
}

/** Ce qu'a donné un code-barres. `failed` : pas de réponse (réseau), on ne conclut rien. */
export type EanLookup = { kind: 'found'; product: ScannedProduct } | { kind: 'unknown' } | { kind: 'failed' }

export async function lookupProductByEan(ean: string): Promise<EanLookup> {
  const forms = eanForms(ean)
  if (forms.length === 0) return { kind: 'unknown' }
  try {
    const { data, error } = await catalog().select(COLUMNS).in('ean', forms).limit(forms.length)
    if (error || !Array.isArray(data)) return { kind: 'failed' }
    // Une fiche sans composition ne sert à rien : on prend la première lisible.
    for (const row of data as CatalogRow[]) {
      const product = toScannedProduct(row)
      if (product) return { kind: 'found', product }
    }
    return { kind: 'unknown' }
  } catch {
    return { kind: 'failed' }
  }
}

/** Catégorie du catalogue (`l1/l2/l3`), pour chercher mieux dans le même rayon. */
export async function fetchCategory(ean: string): Promise<string | null> {
  const forms = eanForms(ean)
  if (forms.length === 0) return null
  try {
    const { data, error } = await catalog().select('category').in('ean', forms).limit(1)
    if (error || !Array.isArray(data)) return null
    const category = (data[0] as { category?: unknown } | undefined)?.category
    return typeof category === 'string' && category.trim() ? category.trim() : null
  } catch {
    return null
  }
}

export async function searchProducts(query: string, limit = 12): Promise<ScannedProduct[]> {
  const q = query.trim()
  if (q.length < 2) return []
  try {
    const { data, error } = await supabase.rpc(
      'cosme_check_search_catalog' as never,
      { p_query: q, p_limit: limit, p_offset: 0 } as never,
    )
    if (error || !Array.isArray(data)) return []
    return (data as CatalogRow[])
      .map(toScannedProduct)
      .filter((p): p is ScannedProduct => p !== null)
  } catch {
    return []
  }
}

/**
 * Produits très répandus, pour « Je n'ai rien sous la main ».
 *
 * Une seule requête indexée par code-barres (~0,1 s), vérifiée le 28/09/2026 :
 * six recherches texte en parallèle échouaient sur base froide (délai maximal
 * du rôle anonyme dépassé), l'écran n'affichait alors qu'un produit sur six.
 * Si la liste vieillit (produit retiré du catalogue), on complète par une
 * recherche texte, une requête à la fois.
 */
export const POPULAR_EANS = [
  '4005900701060', // Nivea, crème de jour peaux sensibles
  '3337875735742', // La Roche-Posay, Cicaplast B5 spray
  '3600542215244', // Garnier Bio, eau micellaire bleuet
  '8710908657467', // Dove, gel douche
  '3600550668933', // Mixa, lait corps peaux sèches
  '0000030159839', // CeraVe, crème lavante hydratante
]

const POPULAR_FALLBACK_QUERIES = ['nivea creme', 'garnier eau micellaire', 'dove gel douche']

export async function fetchPopularProducts(max = 6): Promise<ScannedProduct[]> {
  const out: ScannedProduct[] = []
  try {
    const { data, error } = await catalog().select(COLUMNS).in('ean', POPULAR_EANS)
    if (!error && Array.isArray(data)) {
      const byEan = new Map((data as CatalogRow[]).map((r) => [r.ean, r]))
      for (const ean of POPULAR_EANS) {
        const row = byEan.get(ean)
        const p = row ? toScannedProduct(row) : null
        if (p) out.push(p)
      }
    }
  } catch {
    // on complète ci-dessous
  }
  for (const q of POPULAR_FALLBACK_QUERIES) {
    if (out.length >= 3) break
    const list = await searchProducts(q, 5)
    const pick = list.find((p) => p.imageUrl) ?? list[0]
    if (pick && !out.some((o) => o.ean === pick.ean)) out.push(pick)
  }
  return out.slice(0, max)
}

/**
 * `ok: false` quand la lecture a échoué (réseau, délai du rôle anonyme) : le
 * verdict ne doit alors RIEN conclure, surtout pas « rien à signaler ».
 * `list` : TOUTE la liste, dans l'ordre de l'emballage, ingrédients non reconnus
 * compris. C'est elle qui donne les places (« 2e sur la liste »).
 */
export type IngredientRead = {
  matches: MatchedIngredient[]
  count: number
  ok: boolean
  list: ReadIngredient[]
  /** La même liste, telle que sa fiche la gardera : c'est elle que le score lit. */
  items: ScoreItem[]
  /** Noms mal écrits, tels que l'analyse les corrigera peut-être (« 2-Hexanediol »). */
  doubts: ScoreItem[]
  /** Faux : on n'a pas pu savoir s'il est déjà analysé. */
  firm: boolean
  /** Déjà analysé : ce que sa fiche garde. */
  sheet?: Sheet
}
const UNREAD: IngredientRead = { matches: [], count: 0, ok: false, list: [], items: [], doubts: [], firm: false }

/** Un ingrédient à sa place, avec sa couleur dans notre base (`null` : pas reconnu). */
export interface ReadIngredient extends Ing {
  rating: string | null
}

/**
 * La liste de l'emballage, une ligne par ingrédient. Une correspondance
 * approximative (« suggestion ») ne compte pas : on ne cite jamais un ingrédient
 * qu'on a seulement deviné.
 */
export function toIngredientList(
  tokens: readonly { raw: string }[],
  rows: readonly MatchedIngredient[],
): ReadIngredient[] {
  const byIndex = new Map(rows.filter(isRecognized).map((r) => [r.position_idx, r]))
  return tokens.map((token, i) => {
    const row = byIndex.get(i)
    return {
      position: i + 1,
      slug: row?.slug ?? null,
      name: row?.name ?? token.raw,
      // Le nom qu'on dit, pas celui du laboratoire (« sulfate lavant »).
      fr: row ? shownName(namedOf(row)).main : null,
      tags: row?.tags ?? [],
      rating: row?.color_rating ?? null,
    }
  })
}

const isRecognized = (r: MatchedIngredient): boolean =>
  Boolean(r && r.name) && r.match_kind !== 'none' && r.match_kind !== 'suggestion'

/**
 * Lectures réussies de la session, par liste : le verdict, le score et les
 * objectifs relisent le même produit, et la recherche d'un meilleur produit en
 * lit une dizaine d'autres entre-temps. Bornée : la plus ancienne sort.
 */
const reads = new Map<string, IngredientRead>()
const READS_MAX = 200

const readKey = (ean: string | null, text: string): string => `${ean ?? ''}|${text}`
function keep(key: string, read: IngredientRead): IngredientRead {
  if (!read.ok) return read
  if (reads.size >= READS_MAX) reads.delete(reads.keys().next().value as string)
  reads.set(key, read)
  return read
}

type Readable = Pick<ScannedProduct, 'ean' | 'ingredientsText'>

/** La lecture déjà faite, sans attendre : un écran préparé d'avance s'ouvre complet. */
export const peekProduct = (p: Readable): IngredientRead | null => reads.get(readKey(p.ean, p.ingredientsText)) ?? null

/**
 * La composition d'un produit, celle que sa fiche montrera : son analyse si elle existe,
 * sinon la liste de l'emballage. Le score annoncé se calcule sur elle.
 */
export async function readProduct(p: Readable): Promise<IngredientRead> {
  const key = readKey(p.ean, p.ingredientsText)
  const known = reads.get(key)
  if (known) return known
  let analysis: CachedAnalysisJson | null = null
  let failed = false
  try {
    analysis = p.ean ? await readEanAnalysis(p.ean) : null
  } catch {
    failed = true
  }
  const items = (Array.isArray(analysis?.items) ? analysis.items : []) as AnalyseItem[]
  if (analysis && items.length > 0) {
    const { score, category, catalogCategory, productType } = analysis
    const sheet: Sheet = { note: typeof score === 'number' ? score : null, categories: [category], catalogCategory, productType }
    return keep(key, { ...readFromItems(items), sheet })
  }
  const read = await matchIngredients(p.ingredientsText)
  // Son analyse existe peut-être : on lit, sans rien affirmer de ce qu'elle dira.
  return failed ? { ...read, firm: false } : keep(key, read)
}

/** Découpe l'INCI puis récupère couleur et familles de chaque ingrédient. */
export async function matchIngredients(ingredientsText: string): Promise<IngredientRead> {
  const key = readKey(null, ingredientsText)
  return reads.get(key) ?? keep(key, await fetchMatches(ingredientsText))
}

async function fetchMatches(ingredientsText: string): Promise<IngredientRead> {
  // Le score compte chaque ligne, comme le serveur ; l'écran, l'eau une seule fois.
  const all = parseInciList(ingredientsText)
  const shown = readInciList(ingredientsText)
  if (all.length === 0) return UNREAD
  try {
    const { data, error } = await supabase.rpc(
      'cosme_check_match_inci_batch' as never,
      { p_tokens: all.map((t) => t.normalized) } as never,
    )
    if (error || !Array.isArray(data)) return { ...UNREAD, count: shown.length }
    return readFromMatches(all, shown, data as MatchedIngredient[])
  } catch {
    return { ...UNREAD, count: shown.length }
  }
}

type Token = { raw: string; normalized: string }

const toItem = (t: Token, i: number, row: MatchedIngredient | null): ScoreItem => ({
  position: i + 1,
  input: t.raw,
  slug: row?.slug ?? null,
  name: row?.name ?? null,
  colorRating: (row?.color_rating ?? null) as ScoreItem['colorRating'],
  tags: row?.tags ?? null,
})

/** Pur. `all` : chaque ligne de l'emballage ; `shown` : les mêmes, l'eau comptée une fois. */
export function readFromMatches(all: readonly Token[], shown: readonly Token[], data: readonly MatchedIngredient[]): IngredientRead {
  const found = data.filter(Boolean)
  const byIndex = new Map(found.map((r) => [r.position_idx, r]))
  // À quelle ligne de l'emballage correspond chaque ligne montrée.
  let at = -1
  const rows = shown.flatMap((t, i) => {
    at = all.findIndex((a, j) => j > at && a.normalized === t.normalized)
    const row = byIndex.get(at)
    return row ? [{ ...row, position_idx: i }] : []
  })
  return {
    matches: rows.filter((r) => r.match_kind !== 'none' && r.match_kind !== 'suggestion'),
    count: shown.length,
    ok: true,
    list: toIngredientList(shown, rows),
    items: all.map((t, i) => {
      const row = byIndex.get(i)
      return toItem(t, i, row && isRecognized(row) ? row : null)
    }),
    doubts: found.flatMap((r) => (r.match_kind === 'suggestion' && all[r.position_idx] ? [toItem(all[r.position_idx], r.position_idx, r)] : [])),
    firm: true,
  }
}

const toMatch = (item: AnalyseItem, index: number): MatchedIngredient => ({
  input_token: item.input,
  position_idx: index,
  slug: item.slug,
  name: item.slug ? item.name : null,
  translation_fr: item.translationFr,
  color_rating: item.colorRating,
  tags: item.tags ?? [],
  all_functions: item.allFunctions ?? (item.primaryFunction ? [item.primaryFunction] : []),
  match_kind: item.matchKind ?? (item.slug ? 'exact' : 'none'),
})

/** La composition d'une analyse, comme si on venait de la lire dans le catalogue. */
export function readFromItems(items: readonly AnalyseItem[]): IngredientRead {
  const ordered = [...items].sort((a, b) => a.position - b.position)
  const rows = ordered.map(toMatch)
  return {
    matches: rows.filter((r) => r.name !== null && r.match_kind !== 'none' && r.match_kind !== 'suggestion'),
    count: ordered.length,
    ok: ordered.length > 0,
    list: toIngredientList(ordered.map((i) => ({ raw: i.input })), rows),
    // Tels que gardés : c'est ce que le serveur relit.
    items: items.map((i) => ({ position: i.position, input: i.input, slug: i.slug, name: i.name, colorRating: i.colorRating, tags: i.tags ?? null })),
    doubts: [],
    firm: true,
  }
}

/** Bien assez pour vingt-quatre produits, et une seule requête raisonnable. */
const WORDS_MAX = 400
/** Sous ce nombre de mots, un paquet qui échoue ne se coupe plus : la base ne répond pas. */
const WORDS_MIN = 40

/** Ce que chaque mot est dans notre base, pour plusieurs listes à la fois. `missed` : la base n'a pas répondu. */
async function matchWords(words: readonly string[]): Promise<{ byWord: Map<string, MatchedIngredient>; missed: Set<string> }> {
  const byWord = new Map<string, MatchedIngredient>()
  const missed = new Set<string>()
  const readPack = async (pack: readonly string[]): Promise<boolean> => {
    try {
      const { data, error } = await supabase.rpc('cosme_check_match_inci_batch' as never, { p_tokens: pack } as never)
      if (error || !Array.isArray(data)) return false
      for (const r of (data as MatchedIngredient[]).filter(Boolean)) byWord.set(pack[r.position_idx], r)
      return true
    } catch {
      return false
    }
  }
  /** Un paquet trop lourd pour la base se relit en deux moitiés : une liste difficile n'efface pas les onze autres. */
  const readHalves = async (pack: readonly string[]): Promise<void> => {
    if (await readPack(pack)) return
    if (pack.length <= WORDS_MIN) return void pack.forEach((w) => missed.add(w))
    const middle = Math.ceil(pack.length / 2)
    await Promise.all([readHalves(pack.slice(0, middle)), readHalves(pack.slice(middle))])
  }
  await Promise.all(
    Array.from({ length: Math.ceil(words.length / WORDS_MAX) }, (_, i) => readHalves(words.slice(i * WORDS_MAX, (i + 1) * WORDS_MAX))),
  )
  return { byWord, missed }
}

/** Ce qui suffit d'une analyse pour noter un produit. */
type Kept = { ean: string; items: unknown; score: unknown; category: string | null; catalogCategory: string | null; productType: string | null }

/** Les analyses déjà faites de plusieurs produits, en une lecture. `null` : pas pu lire. */
async function readAnalyses(eans: readonly string[]): Promise<Map<string, Kept> | null> {
  if (eans.length === 0) return new Map()
  try {
    const { data, error } = await (db().from('product_analyses' as never) as unknown as CatalogQuery)
      .select('ean, items:result_json->items, score:result_json->score, category:result_json->>category, catalogCategory:result_json->>catalogCategory, productType:result_json->>productType')
      .in('ean', [...eans])
    return error || !Array.isArray(data) ? null : new Map((data as Kept[]).map((a) => [a.ean, a]))
  } catch {
    return null
  }
}

/** Les rayons de plusieurs produits, en une lecture. Ne lève jamais. */
async function readShelves(eans: readonly string[]): Promise<Map<string, string>> {
  if (eans.length === 0) return new Map()
  try {
    const { data } = await catalog().select('ean, category').in('ean', [...eans])
    return new Map(((data as { ean: string; category: string | null }[] | null) ?? []).flatMap((r) => (r.category?.trim() ? [[r.ean, r.category.trim()] as const] : [])))
  } catch {
    return new Map()
  }
}

const cents = (n: number): number => Math.round(n * 100) / 100

/**
 * Plusieurs produits du catalogue d'un coup : trois lectures pour douze, au lieu de trois
 * pour chacun. Le même résultat que `readProduct`, un par un. `score` et `category` : ce
 * que le catalogue en dit, déjà lu avec eux.
 */
export async function readManyProducts(
  products: readonly (Readable & { score?: number | null; category?: string | null })[],
): Promise<{ read: IngredientRead; category: string | null }[]> {
  // Pris tout de suite : la mémoire est petite, une autre recherche peut les en sortir pendant qu'on attend la base.
  const done = products.map((p) => peekProduct(p))
  const todo = products.filter((_, i) => !done[i])
  const [analyses, shelves] = await Promise.all([
    readAnalyses(todo.flatMap((p) => (p.ean ? [p.ean] : []))),
    readShelves(products.flatMap((p) => (p.ean && !p.category ? [p.ean] : []))),
  ])
  const shelfOf = (p: (typeof products)[number]) => p.category?.trim() || shelves.get(p.ean ?? '') || null
  const itemsOf = (p: Readable) => {
    const items = analyses?.get(p.ean ?? '')?.items
    return Array.isArray(items) && items.length > 0 ? (items as AnalyseItem[]) : null
  }
  // Jamais analysés : la liste de l'emballage.
  const lists = new Map(todo.filter((p) => !itemsOf(p)).map((p) => [p.ingredientsText, { all: parseInciList(p.ingredientsText), shown: readInciList(p.ingredientsText) }]))
  const { byWord, missed } = await matchWords([...new Set([...lists.values()].flatMap((l) => l.all.map((t) => t.normalized)))])
  const fromText = (text: string): IngredientRead => {
    const { all, shown } = lists.get(text) as { all: Token[]; shown: Token[] }
    if (all.length === 0 || all.some((t) => missed.has(t.normalized))) return { ...UNREAD, count: shown.length }
    return readFromMatches(all, shown, all.flatMap((t, i) => {
      const row = byWord.get(t.normalized)
      return row ? [{ ...row, position_idx: i }] : []
    }))
  }
  return products.map((p, i) => {
    const category = shelfOf(p)
    const known = done[i]
    if (known) return { read: known, category }
    const key = readKey(p.ean, p.ingredientsText)
    const items = itemsOf(p)
    if (!items) {
      const read = fromText(p.ingredientsText)
      // Son analyse existe peut-être : on lit, sans rien affirmer de ce qu'elle dira.
      return { read: analyses ? keep(key, read) : { ...read, firm: false }, category }
    }
    const a = analyses?.get(p.ean ?? '') as Kept
    const note = typeof p.score === 'number' ? cents(p.score) : typeof a.score === 'number' ? a.score : null
    const sheet: Sheet = { note, categories: [category ?? a.category], catalogCategory: category ?? a.catalogCategory, productType: a.productType }
    return { read: keep(key, { ...readFromItems(items), sheet }), category }
  })
}

export interface IngredientSuggestion {
  slug: string
  /** Nom INCI (« LAVANDULA ANGUSTIFOLIA OIL »). */
  name: string
  /** Nom courant en français quand la base l'a (« Huile essentielle de lavande »). */
  fr: string | null
}

/**
 * Suggestions d'ingrédients pendant la saisie de « + Autre » (écran des
 * ingrédients à éviter). Même RPC que l'écran « Mes restrictions »
 * (`cosme_check_search`), lisible sans compte, qui cherche aussi dans les noms
 * français : « lavande » trouve les huiles de lavande.
 */
export async function searchIngredients(query: string, limit = 6): Promise<IngredientSuggestion[]> {
  const q = query.trim()
  if (q.length < 2) return []
  try {
    const { data, error } = await supabase.rpc(
      'cosme_check_search' as never,
      { q, result_limit: limit } as never,
    )
    if (error || !Array.isArray(data)) return []
    return (data as { slug?: unknown; name?: unknown; translation_fr?: unknown }[])
      .filter((r) => typeof r.slug === 'string' && typeof r.name === 'string')
      .map((r) => ({
        slug: r.slug as string,
        name: r.name as string,
        fr: typeof r.translation_fr === 'string' && r.translation_fr.trim() ? r.translation_fr.trim() : null,
      }))
  } catch {
    return []
  }
}
