/** La note de sa routine et ce qui la compose, lus une fois pour l'onglet et pour la page de détail. */
import { useMemo } from 'react'

import { useRoutine, type RoutineItem } from '@/hooks/useRoutine'
import { useRoutineFit, type RoutineFit } from '@/hooks/useRoutineFit'
import { computeRoutineMetrics, type RoutineMetrics, type RoutineProduct } from '@/lib/routine/engine'
import { routineNote, type RoutineNote } from '@/lib/routine/note'
import { routineProducts } from '@/lib/routine/products'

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
  const products = useMemo(() => routineProducts(items), [items])
  const metrics = useMemo(() => computeRoutineMetrics(products), [products])
  const fit = useRoutineFit(items)
  const note = useMemo(() => routineNote(metrics.exposureScore, fit.scores, fit.personal), [metrics, fit])
  return { isLoading: isLoading || !fit.ready, items, products, metrics, fit, note }
}
