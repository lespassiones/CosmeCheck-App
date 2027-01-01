/** La note de sa routine et ce qui la compose, lus une fois pour l'onglet et pour la page de détail. */
import { useMemo } from 'react'

import { useRoutine, type RoutineItem } from '@/hooks/useRoutine'
import { useRoutineFit, type RoutineFit } from '@/hooks/useRoutineFit'
import { parseAnalyseResponse } from '@/lib/analysis/types'
import { displayTitle } from '@/lib/analysis/displayTitle'
import { decodeHtml } from '@/lib/decodeHtml'
import { computeRoutineMetrics, type RoutineMetrics, type RoutineProduct } from '@/lib/routine/engine'
import { routineNote, type RoutineNote } from '@/lib/routine/note'

export interface RoutineReading {
  isLoading: boolean
  /** Ses produits, dans l'ordre de sa routine. Une analyse effacée n'en fait plus partie. */
  items: RoutineItem[]
  products: RoutineProduct[]
  metrics: RoutineMetrics
  fit: RoutineFit
  note: RoutineNote | null
}

export function useRoutineNote(): RoutineReading {
  const { items: all, isLoading } = useRoutine()
  const items = useMemo(() => all.filter((it) => it.analysis), [all])
  const products = useMemo(
    () =>
      items.flatMap((it): RoutineProduct[] => {
        const result = parseAnalyseResponse(it.analysis?.result_json)
        if (!result || !it.analysis) return []
        const name = decodeHtml(displayTitle(it.analysis, '')) || 'Produit'
        return [{ id: it.analysis.id, name, frequency: it.frequency, score: it.analysis.score, result }]
      }),
    [items],
  )
  const metrics = useMemo(() => computeRoutineMetrics(products), [products])
  const fit = useRoutineFit(items)
  const note = useMemo(() => routineNote(metrics.exposureScore, fit.scores, fit.personal), [metrics, fit])
  return { isLoading: isLoading || !fit.ready, items, products, metrics, fit, note }
}
