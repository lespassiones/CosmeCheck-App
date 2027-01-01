/** Les produits de sa routine, comme le moteur de la note les lit. Une analyse illisible n'y est pas. */
import { displayTitle } from '@/lib/analysis/displayTitle'
import { parseAnalyseResponse } from '@/lib/analysis/types'
import { decodeHtml } from '@/lib/decodeHtml'
import type { Frequency, RoutineProduct } from '@/lib/routine/engine'

interface Item {
  frequency: Frequency
  analysis: { id: string; name: string | null; product_label: string | null; score: number | null; result_json: unknown } | null
}

export const routineProducts = (items: readonly Item[]): RoutineProduct[] =>
  items.flatMap(({ analysis, frequency }) => {
    const result = parseAnalyseResponse(analysis?.result_json)
    if (!result || !analysis) return []
    const name = decodeHtml(displayTitle(analysis, '')) || 'Produit'
    return [{ id: analysis.id, name, frequency, score: analysis.score, result }]
  })
