/**
 * Le seul endroit qui lit le catalogue pour les objectifs. Une autre source de produits
 * (`ALTERNATIVES-PARTOUT.md`) se branche ici, en passant un autre `GoalSource` à
 * `findGoalPicks` : le choix, lui, ne change pas.
 *
 * Mesuré le 01/01/2027 sur la base en ligne : un rayon, les cent mieux notés des marques
 * connues, moins d'une seconde à froid. Les listes d'ingrédients se ressemblent (8 377
 * produits, 3 777 ingrédients différents) : on envoie chaque ingrédient une fois, pas une
 * demande par produit. Aucune IA, aucun crédit, aucune réponse d'elle envoyée.
 */
import type { AlternativeProduct } from '@/lib/analysis/alternativesFilter'
import { fetchFamilyIngredientNames } from '@/lib/catalog/familyIngredientNames'
import { KNOWN_BRANDS } from '@/lib/catalog/knownBrands'
import type { AnalyseItem } from '@/lib/analysis/types'
import { newPace } from '@/lib/goals/pace'
import { readInciList } from '@/lib/inci/list'
import { parseInciList } from '@/lib/inci/parser'
import { readFromItems, readFromMatches, type IngredientRead } from '@/lib/onboarding/productLookup'
import type { MatchedIngredient } from '@/lib/onboarding/verdict'
import { db, supabase } from '@/lib/supabase/client'

export interface Candidate extends AlternativeProduct {
  category: string
}

export interface GoalSource {
  /** Les meilleurs produits d'un rayon. `null` : pas pu lire. */
  shelf: (shelf: string) => Promise<Candidate[] | null>
  /** Les listes d'ingrédients, lues une par une. `null` : pas pu lire celle-là. */
  read: (texts: readonly string[]) => Promise<(IngredientRead | null)[]>
  /**
   * Ceux qui sont déjà analysés, tels que leur fiche les garde, par code-barres. Demandé
   * seulement quand l'emballage ne suffit pas à être sûr du score. `null` : pas pu lire.
   */
  sheets: (products: readonly Candidate[]) => Promise<ReadonlyMap<string, IngredientRead> | null>
  /** Les ingrédients des familles qu'elle évite. */
  familyNames: (families: string[]) => Promise<string[]>
}

/** 4 étoiles et plus. En dessous, une formule n'est pas un conseil. */
export const MIN_NOTE = 14
const PER_SHELF = 100

interface Row {
  ean: string
  brand: string | null
  name: string | null
  image_url: string | null
  score: number | null
  score_label: string | null
  count_total: number | null
  ingredients_text: string | null
}

/** La table n'est pas typée : seulement ce qui sert ici. */
interface ShelfQuery extends PromiseLike<{ data: unknown; error: unknown }> {
  select(columns: string): ShelfQuery
  eq(column: string, value: unknown): ShelfQuery
  in(column: string, values: readonly string[]): ShelfQuery
  gte(column: string, value: number): ShelfQuery
  not(column: string, operator: string, value: unknown): ShelfQuery
  order(column: string, options: { ascending: boolean }): ShelfQuery
  limit(count: number): ShelfQuery
}
const table = (name: string): ShelfQuery => db().from(name as never) as unknown as ShelfQuery

async function readShelf(shelf: string): Promise<Candidate[] | null> {
  try {
    const { data, error } = await table('catalog')
      .select('ean, brand, name, image_url, score, score_label, count_total, ingredients_text')
      .eq('is_active', true)
      .eq('category', shelf)
      .in('brand', KNOWN_BRANDS)
      .gte('score', MIN_NOTE)
      .not('image_url', 'is', null)
      .order('score', { ascending: false })
      // À note égale, toujours les mêmes : le nombre annoncé ne change pas d'une fois à l'autre.
      .order('ean', { ascending: true })
      .limit(PER_SHELF)
    if (error || !Array.isArray(data)) return null
    return (data as Row[]).map((r) => ({
      ean: r.ean,
      brand: r.brand,
      name: r.name,
      imageUrl: r.image_url,
      score: r.score,
      scoreLabel: r.score_label,
      scoreTone: null,
      countTotal: r.count_total,
      ingredientsText: r.ingredients_text,
      countOrange: 0,
      countRouge: 0,
      category: shelf,
    }))
  } catch {
    return null
  }
}

/** Ingrédients par demande : au-delà, la base met plus d'une seconde. */
const CHUNK = 70
const MEMO_MAX = 3000
/** Changer un objectif relance la recherche : presque tout est déjà lu. */
const memo = new Map<string, MatchedIngredient>()

/** Rend tout ce qu'il a pu lire de ces ingrédients, même si la mémoire se vide entre-temps. */
async function matchTokens(tokens: readonly string[]): Promise<ReadonlyMap<string, MatchedIngredient>> {
  const wanted = [...new Set(tokens)]
  // D'abord faire de la place, ensuite seulement choisir quoi demander : l'inverse perdait ce qui était déjà lu.
  if (memo.size + wanted.length > MEMO_MAX) memo.clear()
  const found = new Map<string, MatchedIngredient>()
  const unknown: string[] = []
  for (const token of wanted) {
    const row = memo.get(token)
    if (row) found.set(token, row)
    else unknown.push(token)
  }
  const chunks: string[][] = []
  for (let i = 0; i < unknown.length; i += CHUNK) chunks.push(unknown.slice(i, i + CHUNK))
  await Promise.all(
    chunks.map(async (chunk) => {
      const { data, error } = await supabase.rpc('cosme_check_match_inci_batch' as never, { p_tokens: chunk } as never)
      if (error || !Array.isArray(data)) return
      for (const row of data as MatchedIngredient[]) {
        const token = chunk[row.position_idx]
        if (token === undefined) continue
        memo.set(token, row)
        found.set(token, row)
      }
    }),
  )
  return found
}

async function readLists(texts: readonly string[]): Promise<(IngredientRead | null)[]> {
  const pace = newPace()
  // Le score compte chaque ligne de l'emballage, comme le serveur ; l'écran, l'eau une seule fois.
  const lists: { all: ReturnType<typeof parseInciList>; shown: ReturnType<typeof readInciList> }[] = []
  for (const text of texts) {
    lists.push({ all: parseInciList(text), shown: readInciList(text) })
    if (pace.due()) await pace.rest()
  }
  let known: ReadonlyMap<string, MatchedIngredient>
  try {
    known = await matchTokens(lists.flatMap((l) => l.all.map((t) => t.normalized)))
  } catch {
    return texts.map(() => null)
  }
  const out: (IngredientRead | null)[] = []
  for (const { all, shown } of lists) {
    // Un morceau pas lu : on ne sait pas ce que contient ce produit, donc on n'en dit rien.
    const whole = all.length > 0 && all.every((t) => known.has(t.normalized))
    out.push(
      whole ? readFromMatches(all, shown, all.map((t, i) => ({ ...(known.get(t.normalized) as MatchedIngredient), position_idx: i }))) : null,
    )
    if (pace.due()) await pace.rest()
  }
  return out
}

interface SheetRow {
  ean: string
  items: AnalyseItem[] | null
  productType: string | null
}

/** Une seule demande, pour une vingtaine de codes au plus : la base met alors 0,6 s (01/01/2027). */
const SHEETS_MAX = 24

async function readSheets(products: readonly Candidate[]): Promise<ReadonlyMap<string, IngredientRead> | null> {
  const out = new Map<string, IngredientRead>()
  const asked = products.slice(0, SHEETS_MAX)
  if (asked.length === 0) return out
  try {
    const { data, error } = await table('product_analyses')
      .select('ean, items:result_json->items, productType:result_json->>productType')
      .in('ean', asked.map((p) => p.ean))
    if (error || !Array.isArray(data)) return null
    const byEan = new Map((data as SheetRow[]).map((r) => [r.ean, r]))
    for (const p of asked) {
      const row = byEan.get(p.ean)
      if (!row || !Array.isArray(row.items) || row.items.length === 0) continue
      out.set(p.ean, asSheet(p, row.items, row.productType))
    }
  } catch {
    return null
  }
  return out
}

/** Comme `readProduct` : sa fiche garde sa note au centième, et son rayon est celui du catalogue. */
export const asSheet = (p: Candidate, items: readonly AnalyseItem[], productType: string | null): IngredientRead => ({
  ...readFromItems(items),
  sheet: {
    note: p.score === null ? null : Math.round(p.score * 100) / 100,
    categories: [p.category],
    catalogCategory: p.category,
    productType,
  },
})

export const catalogSource: GoalSource = {
  shelf: readShelf,
  read: readLists,
  sheets: readSheets,
  // Raté : la composition lue (familles de chaque ingrédient) écarte quand même.
  familyNames: (families) => fetchFamilyIngredientNames(families).catch(() => []),
}
