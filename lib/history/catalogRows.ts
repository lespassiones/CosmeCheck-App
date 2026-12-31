/**
 * Fiches légères du catalogue pour l'historique, par lots de 80 codes.
 *
 * Recherche par clé (`ean`), donc rapide ; jamais la composition, qui pèse bien
 * plus que tout le reste et ne sert qu'à l'ouverture d'une fiche.
 */
import { canonicalCode, catalogForms } from '@/lib/history/codes'
import { chunk, CODES_PER_REQUEST, type CatalogLightRow } from '@/lib/history/scanPages'
import { db } from '@/lib/supabase/client'

const COLUMNS = 'ean, brand, name, image_url, score, count_orange, count_rouge'

/**
 * `readableOnly` : seulement les fiches qui ont une composition, donc une note et
 * une page à ouvrir. Un code scanné sans fiche n'a pas de ligne en retour.
 */
export async function readCatalogRows(
  raws: readonly string[],
  { readableOnly = false }: { readableOnly?: boolean } = {},
): Promise<CatalogLightRow[]> {
  // Une entrée par produit, avec toutes ses écritures.
  const formsByProduct = new Map<string, Set<string>>()
  for (const raw of raws) {
    const product = canonicalCode(raw) ?? raw.trim()
    const forms = formsByProduct.get(product) ?? new Set<string>()
    for (const form of catalogForms(raw)) forms.add(form)
    formsByProduct.set(product, forms)
  }

  const lots = await Promise.all(
    chunk([...formsByProduct.values()], CODES_PER_REQUEST).map(async (products) => {
      let query = db()
        .from('catalog')
        .select(COLUMNS)
        .in('ean', products.flatMap((forms) => [...forms]))
      if (readableOnly) query = query.not('ingredients_text', 'is', null).neq('ingredients_text', '')
      const { data, error } = await query
      if (error) throw error
      return (data as unknown as CatalogLightRow[] | null) ?? []
    }),
  )
  return lots.flat()
}
