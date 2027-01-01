/**
 * L'analyse déjà faite d'un produit du catalogue, par code-barres : les ingrédients et la
 * note que sa fiche affichera. Lecture seule, sans compte, sans IA.
 *
 * Son rayon est joint, comme le fait le serveur quand on scanne le produit : une fiche
 * ouverte par une carte et la même ouverte par un scan touchent la même partie du corps,
 * donc donnent le même score.
 */
import { db, supabase } from '@/lib/supabase/client'

/** result_json d'une analyse (forme souple : on ne lit que items/score/category). */
export type CachedAnalysisJson = Record<string, unknown> & {
  items?: unknown[]
  score?: number
  category?: string | null
  catalogCategory?: string | null
  productType?: string | null
}

async function shelf(ean: string): Promise<string | null> {
  const { data } = await db().from('catalog' as never).select('category').eq('ean', ean).limit(1)
  const category = (data as unknown as { category?: unknown }[] | null)?.[0]?.category
  return typeof category === 'string' && category.trim() ? category.trim() : null
}

/** `null` : jamais analysé. Lève quand on n'a pas pu lire : ce n'est pas la même chose. */
export async function readEanAnalysis(ean: string): Promise<CachedAnalysisJson | null> {
  const [{ data, error }, category] = await Promise.all([
    supabase.rpc('cosme_check_get_product_analysis' as never, { p_ean: ean } as never),
    shelf(ean).catch(() => null),
  ])
  if (error) throw error
  const analysis = data as CachedAnalysisJson | null
  if (!analysis) return null
  return category ? { ...analysis, category, catalogCategory: category } : analysis
}
