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
import { readInciList } from '@/lib/inci/list'
import type { ScannedProduct } from '@/lib/onboarding/draft'
import type { Ing } from '@/lib/onboarding/promise'
import { namedOf, type MatchedIngredient } from '@/lib/onboarding/verdict'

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
export type IngredientRead = { matches: MatchedIngredient[]; count: number; ok: boolean; list: ReadIngredient[] }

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
const READS_MAX = 24

/** La lecture déjà faite, sans attendre : un écran préparé d'avance s'ouvre complet. */
export const peekIngredients = (ingredientsText: string): IngredientRead | null => reads.get(ingredientsText) ?? null

/** Découpe l'INCI puis récupère couleur et familles de chaque ingrédient. */
export async function matchIngredients(ingredientsText: string): Promise<IngredientRead> {
  const known = reads.get(ingredientsText)
  if (known) return known
  const result = await fetchMatches(ingredientsText)
  if (result.ok) {
    if (reads.size >= READS_MAX) reads.delete(reads.keys().next().value as string)
    reads.set(ingredientsText, result)
  }
  return result
}

async function fetchMatches(ingredientsText: string): Promise<IngredientRead> {
  const tokens = readInciList(ingredientsText)
  if (tokens.length === 0) return { matches: [], count: 0, ok: false, list: [] }
  try {
    const { data, error } = await supabase.rpc(
      'cosme_check_match_inci_batch' as never,
      { p_tokens: tokens.map((t) => t.normalized) } as never,
    )
    if (error || !Array.isArray(data)) return { matches: [], count: tokens.length, ok: false, list: [] }
    const rows = data as MatchedIngredient[]
    return {
      matches: rows.filter((r) => r && r.match_kind !== 'none' && r.match_kind !== 'suggestion'),
      count: tokens.length,
      ok: true,
      list: toIngredientList(tokens, rows),
    }
  } catch {
    return { matches: [], count: tokens.length, ok: false, list: [] }
  }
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
