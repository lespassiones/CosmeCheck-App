/**
 * Chaque produit de sa routine et son score sur 100 : celui de sa vérification s'il existe,
 * sinon calculé ici avec ses réponses, sans IA et sans réponse dépensée. C'est la règle qui
 * décide aussi de ce qui se remplace : la note, la phrase, le bouton et l'écran « Tes
 * remplacements » ne peuvent pas se contredire.
 */
import { useMemo } from 'react'

import { useAnswers } from '@/hooks/useAnswers'
import { useOfferPerson } from '@/hooks/useOfferPerson'
import type { RoutineItem } from '@/hooks/useRoutine'
import { readSavedCheck } from '@/lib/analysis/personalBlocks'
import { canonicalCode } from '@/lib/history/codes'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { knowsHer } from '@/lib/offer/person'
import { routineProduct } from '@/lib/offer/routineSwaps'

export interface RoutineLow {
  item: RoutineItem
  score: number
  /** Vérifié pour elle. Sinon le score sert à trier, et ne s'affiche pas comme le sien. */
  checked: boolean
}

export interface RoutineFit {
  /** Ses réponses sont lues : avant, un score pourrait encore changer. */
  ready: boolean
  personal: boolean
  scores: number[]
  /** Combien sont à remplacer. */
  low: number
  /** Lesquels, dans l'ordre de sa routine. */
  lows: RoutineLow[]
}

export function useRoutineFit(items: readonly RoutineItem[]): RoutineFit {
  const { answers: preferences, settled } = useAnswers()
  const { person, isLoading } = useOfferPerson()
  const { checked } = person.bilan
  return useMemo(() => {
    const personal = knowsHer(preferences)
    // Le même produit vérifié sur une autre de ses analyses : son score vaut ici aussi.
    const known = new Map(personal ? checked.map((c) => [c.key, c.score]) : [])
    const all = items.flatMap((item): RoutineLow[] => {
      const { analysis } = item
      const mine = analysis && routineProduct(preferences, analysis)
      if (!mine) return []
      const seen = known.get(canonicalCode(analysis.ean) ?? analysis.id)
      const saved = readSavedCheck(analysis.result_json)?.compatibility?.score
      return [{ item, score: seen ?? mine.score, checked: (seen ?? saved) !== undefined }]
    })
    const lows = all.filter((a) => a.score < GOOD_FOR_YOU)
    return { ready: settled && !isLoading, personal, scores: all.map((a) => a.score), low: lows.length, lows }
  }, [items, preferences, settled, checked, isLoading])
}
