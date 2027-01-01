/**
 * Un produit de sa routine, relu dans son analyse : de quoi le noter pour elle et lui chercher
 * un remplaçant. Aucune IA, aucune réponse dépensée.
 */
import { readSavedCheck } from '@/lib/analysis/personalBlocks'
import { catalogTitle } from '@/lib/analysis/displayTitle'
import { applyColorCap } from '@/lib/analysis/scoreCap'
import { parseAnalyseResponse } from '@/lib/analysis/types'
import { shelfSaid } from '@/lib/catalog/shelfSaid'
import { decodeHtml } from '@/lib/decodeHtml'
import { draftFromProfile } from '@/lib/offer/profileDraft'
import { compatFor } from '@/lib/onboarding/alternative'
import type { ScannedProduct } from '@/lib/onboarding/draft'
import { readFromItems } from '@/lib/onboarding/productLookup'
import { sheetOf } from '@/lib/onboarding/sheet'

export interface RoutineAnalysis {
  id: string
  name: string | null
  product_label: string | null
  brand: string | null
  score: number | null
  result_json: unknown
  category_precise: string | null
  ean: string | null
  created_at?: string | null
}

/** Un produit de la routine et son score, comme sur sa fiche. `null` : illisible, ou sans note. */
export function routineProduct(preferences: unknown, a: RoutineAnalysis) {
  const parsed = parseAnalyseResponse(a.result_json)
  if (!parsed) return null
  const read = readFromItems(parsed.items)
  const inOrder = [...parsed.items].sort((x, y) => x.position - y.position)
  const name = decodeHtml(catalogTitle(a, '')) || ''
  const product: ScannedProduct = {
    ean: a.ean,
    brand: a.brand,
    name,
    imageUrl: null,
    ingredientsText: inOrder.map((i) => i.input).join(', '),
    score: applyColorCap(a.score ?? parsed.score, parsed.counts.orange, parsed.counts.rouge),
    scoreLabel: null,
    ...shelfSaid({ json: a.result_json, precise: a.category_precise, name }),
    sheet: sheetOf(a.result_json, a.score ?? parsed.score, a.category_precise),
  }
  const draft = draftFromProfile(preferences, product)
  const score = readSavedCheck(a.result_json)?.compatibility?.score ?? compatFor(draft, product, read)?.score
  return score === undefined ? null : { product, draft, score }
}
