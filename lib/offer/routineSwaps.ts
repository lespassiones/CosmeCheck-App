/**
 * Par quoi remplacer les produits de sa routine : la même recherche que sur une fiche
 * (`findBetter`), un produit après l'autre. Aucune IA, aucune réponse de Perle
 * dépensée ; avant, c'était un appel à l'IA par produit, jusqu'à 45 secondes d'attente.
 *
 * Le nombre annoncé par l'offre (« 2 produits de ta routine peuvent être remplacés »)
 * est la longueur de `swaps` : exactement ce qui s'ouvre.
 */
import { readSavedCheck } from '@/lib/analysis/personalBlocks'
import { catalogTitle } from '@/lib/analysis/displayTitle'
import { applyColorCap } from '@/lib/analysis/scoreCap'
import { parseAnalyseResponse } from '@/lib/analysis/types'
import { decodeHtml } from '@/lib/decodeHtml'
import { withChecked } from '@/lib/offer/checkedScores'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { draftFromProfile } from '@/lib/offer/profileDraft'
import { compatFor, findBetter, searchFloor, wantedScore, type BetterProduct } from '@/lib/onboarding/alternative'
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

export interface RoutineSwap {
  analysis: RoutineAnalysis
  title: string
  /** Son score sur ce produit : celui de sa fiche s'il existe, sinon calculé ici. */
  score: number
  best: BetterProduct
}

export interface RoutineSwaps {
  swaps: RoutineSwap[]
  /** Produits sous 70, remplaçables ou non. */
  low: number
  /** Parmi eux, ceux dont le rayon n'a pas pu être lu (réseau, rayon inconnu). */
  unread: number
}

/** Un produit de la routine et son score, comme sur sa fiche. `null` : illisible, ou sans note. */
export function routineProduct(preferences: unknown, a: RoutineAnalysis) {
  const parsed = parseAnalyseResponse(a.result_json)
  if (!parsed) return null
  const read = readFromItems(parsed.items)
  const inOrder = [...parsed.items].sort((x, y) => x.position - y.position)
  const product: ScannedProduct = {
    ean: a.ean,
    brand: a.brand,
    name: decodeHtml(catalogTitle(a, '')) || '',
    imageUrl: null,
    ingredientsText: inOrder.map((i) => i.input).join(', '),
    score: applyColorCap(a.score ?? parsed.score, parsed.counts.orange, parsed.counts.rouge),
    scoreLabel: null,
    category: a.category_precise,
    sheet: sheetOf(a.result_json, a.score ?? parsed.score, a.category_precise),
  }
  const draft = draftFromProfile(preferences, product)
  const score = readSavedCheck(a.result_json)?.compatibility?.score ?? compatFor(draft, product, read)?.score
  return score === undefined ? null : { product, draft, score }
}

export async function findRoutineSwaps(
  preferences: unknown,
  analyses: readonly RoutineAnalysis[],
  /** Ses scores déjà vérifiés, par code-barres. */
  checked: ReadonlyMap<string, number> = new Map(),
): Promise<RoutineSwaps> {
  const out: RoutineSwaps = { swaps: [], low: 0, unread: 0 }
  // L'un après l'autre : une dizaine de lectures du catalogue par produit.
  for (const analysis of analyses) {
    const mine = routineProduct(preferences, analysis)
    if (!mine || mine.score >= GOOD_FOR_YOU) continue
    out.low++
    const found = await findBetter(mine.draft, mine.score)
    if (found.looked === 0) out.unread++
    const list = withChecked(found.list, checked, wantedScore('better', searchFloor(mine.score)))
    if (list.length > 0) {
      out.swaps.push({ analysis, title: mine.product.name || 'Produit', score: mine.score, best: list[0] })
    }
  }
  return out
}
