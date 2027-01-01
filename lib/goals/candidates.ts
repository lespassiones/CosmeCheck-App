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
import { readInciList } from '@/lib/inci/list'
import { parseInciList } from '@/lib/inci/parser'
import { readFromMatches, type IngredientRead } from '@/lib/onboarding/productLookup'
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

async function readShelf(shelf: string): Promise<Candidate[] | null> {
  try {
    const { data, error } = await (db().from('catalog' as never) as unknown as ShelfQuery)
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

async function matchTokens(tokens: readonly string[]): Promise<void> {
  const unknown = [...new Set(tokens)].filter((t) => !memo.has(t))
  if (memo.size + unknown.length > MEMO_MAX) memo.clear()
  const chunks: string[][] = []
  for (let i = 0; i < unknown.length; i += CHUNK) chunks.push(unknown.slice(i, i + CHUNK))
  await Promise.all(
    chunks.map(async (chunk) => {
      const { data, error } = await supabase.rpc('cosme_check_match_inci_batch' as never, { p_tokens: chunk } as never)
      if (error || !Array.isArray(data)) return
      for (const row of data as MatchedIngredient[]) {
        const token = chunk[row.position_idx]
        if (token !== undefined) memo.set(token, row)
      }
    }),
  )
}

async function readLists(texts: readonly string[]): Promise<(IngredientRead | null)[]> {
  // Le score compte chaque ligne de l'emballage, comme le serveur ; l'écran, l'eau une seule fois.
  const lists = texts.map((text) => ({ all: parseInciList(text), shown: readInciList(text) }))
  try {
    await matchTokens(lists.flatMap((l) => l.all.map((t) => t.normalized)))
  } catch {
    return texts.map(() => null)
  }
  return lists.map(({ all, shown }) => {
    // Un morceau pas lu : on ne sait pas ce que contient ce produit, donc on n'en dit rien.
    if (all.length === 0 || all.some((t) => !memo.has(t.normalized))) return null
    return readFromMatches(all, shown, all.map((t, i) => ({ ...(memo.get(t.normalized) as MatchedIngredient), position_idx: i })))
  })
}

export const catalogSource: GoalSource = {
  shelf: readShelf,
  read: readLists,
  // Raté : la composition lue (familles de chaque ingrédient) écarte quand même.
  familyNames: (families) => fetchFamilyIngredientNames(families).catch(() => []),
}
