/**
 * Ce qu'elle a déjà (`OBJECTIFS.md`, 9.4 b) : les produits de sa routine qui servent à l'un
 * de ses souhaits, avec le score de leur fiche et leurs coches. Aucune IA.
 *
 * Pur, essayé dans `lib/__tests__/goalView.test.ts`.
 */
import { parseAnalyseResponse } from '@/lib/analysis/types'
import { kindOf } from '@/lib/catalog/sameUse'
import type { GoalMine } from '@/lib/goals/contract'
import type { Need } from '@/lib/goals/needs'
import { needLevel, type Level } from '@/lib/goals/proof'
import { needsOf, useOf, type Use } from '@/lib/goals/uses'
import { accessCode } from '@/lib/offer/replacementAccess'
import { routineProduct, type RoutineAnalysis } from '@/lib/offer/routineSwaps'
import { containsAvoided } from '@/lib/onboarding/alternative'
import { productPart } from '@/lib/onboarding/product'
import { readFromItems } from '@/lib/onboarding/productLookup'

export interface MyGoalProduct extends GoalMine {
  use: Use
}

/** La photo rangée dans l'analyse, pour un produit hors catalogue. */
const photoInside = (json: unknown): string | null =>
  (json && typeof json === 'object' ? (json as { imageUrl?: string | null }).imageUrl : null) ?? null

export function mineFrom(
  preferences: unknown,
  analyses: readonly RoutineAnalysis[],
  needs: readonly Need[],
  /** Ses vérifications (`useMyScores`) : le même produit, vérifié sur une autre de ses analyses. */
  checked: ReadonlyMap<string, number> = new Map(),
): MyGoalProduct[] {
  return analyses.flatMap((a): MyGoalProduct[] => {
    const mine = routineProduct(preferences, a)
    const parsed = parseAnalyseResponse(a.result_json)
    if (!mine || !parsed) return []
    const { product, draft } = mine
    const { name, brand } = product
    const category = product.category ?? null
    const use = useOf({ name, category, kind: kindOf(name), part: productPart(product) })
    if (!use) return []
    const read = readFromItems(parsed.items)
    const levels: Record<string, Level> = {}
    for (const need of needsOf(use, needs)) {
      const level = needLevel(need, { name, category }, read.list)
      if (level > 0) levels[need.key] = level
    }
    return [
      {
        use,
        analysisId: a.id,
        ean: a.ean,
        brand: brand?.trim() || null,
        name,
        fallbackImage: photoInside(a.result_json),
        score: checked.get(accessCode(a.ean, a.id)) ?? checked.get(a.id) ?? mine.score,
        note: product.score,
        levels,
        avoided: containsAvoided(read.matches, draft),
      },
    ]
  })
}
