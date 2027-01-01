/**
 * Ce qu'elle a déjà (`OBJECTIFS.md`, 9.4 b) : les produits de sa routine qui servent à l'un
 * de ses souhaits, avec le score de leur fiche et leurs coches. Aucune IA.
 *
 * Pur, essayé dans `lib/__tests__/goalView.test.ts`.
 */
import { parseAnalyseResponse } from '@/lib/analysis/types'
import { aisleSaid, shelfSaid } from '@/lib/catalog/shelfSaid'
import type { GoalMine } from '@/lib/goals/contract'
import type { Need } from '@/lib/goals/needs'
import { needLevel, type Level } from '@/lib/goals/proof'
import { needsOf, useOf, type Use } from '@/lib/goals/uses'
import { accessCode } from '@/lib/offer/replacementAccess'
import { routineProduct, type RoutineAnalysis } from '@/lib/offer/routineSwaps'
import { containsAvoided } from '@/lib/onboarding/alternative'
import { readFromItems } from '@/lib/onboarding/productLookup'

export interface MyGoalProduct extends GoalMine {
  use: Use
}

/** Ce que l'analyse a gardé du produit : sa photo hors catalogue. */
function inside(json: unknown) {
  const r = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>
  const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)
  return { photo: text(r.imageUrl) }
}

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
    const kept = inside(a.result_json)
    // Le même rayon que sa fiche et que « Tes remplacements ».
    const category = aisleSaid(shelfSaid({ json: a.result_json, precise: a.category_precise, name }), name)
    const use = useOf({ name, shelf: category })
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
        fallbackImage: kept.photo,
        score: checked.get(accessCode(a.ean, a.id)) ?? checked.get(a.id) ?? mine.score,
        note: product.score,
        levels,
        avoided: containsAvoided(read.matches, draft),
      },
    ]
  })
}
