/**
 * Chaque produit de sa routine et son score sur 100 : celui de sa fiche s'il existe, sinon
 * calculé ici, sans IA et sans réponse dépensée. C'est la règle qui décide aussi de ce qui
 * se remplace : la note, la phrase et le bouton ne peuvent pas se contredire.
 */
import { useMemo } from 'react'

import { useProfile } from '@/hooks/useProfile'
import type { RoutineItem } from '@/hooks/useRoutine'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { knowsHer } from '@/lib/offer/person'
import { routineProduct } from '@/lib/offer/routineSwaps'

export interface RoutineFit {
  /** Ses réponses sont lues : avant, un score pourrait encore changer. */
  ready: boolean
  personal: boolean
  scores: number[]
  /** Combien peuvent être remplacés. */
  low: number
}

export function useRoutineFit(items: readonly RoutineItem[]): RoutineFit {
  const { profile, isLoading } = useProfile()
  const preferences = profile?.preferences
  return useMemo(() => {
    const scores = items.flatMap((it) => {
      const mine = it.analysis && routineProduct(preferences, it.analysis)
      return mine ? [mine.score] : []
    })
    return {
      ready: !isLoading,
      personal: knowsHer(preferences),
      scores,
      low: scores.filter((s) => s < GOOD_FOR_YOU).length,
    }
  }, [items, preferences, isLoading])
}
