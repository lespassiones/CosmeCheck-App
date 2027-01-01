/**
 * La carte de l'accueil (`OBJECTIFS.md`, 9.4). Sa routine est lue dans ce qui est déjà sur
 * le téléphone : l'accueil ne télécharge rien de plus que la recherche.
 */
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'

import { useAuth } from '@/hooks/useAuth'
import { onlyUnknown, useGoalFacts, useGoalPicks } from '@/hooks/useGoalPicks'
import type { RoutineItem } from '@/hooks/useRoutine'
import type { GoalCardState } from '@/lib/goals/contract'
import { chooseCard, goalCard } from '@/lib/goals/view'

/** L'accueil s'affiche d'abord, la recherche part ensuite. */
const WAIT_MS = 1200

export function useGoalCard(): GoalCardState {
  const { user } = useAuth()
  const state = useGoalPicks(WAIT_MS)
  const { data: items } = useQuery<RoutineItem[]>({ queryKey: ['routine', user?.id ?? null], enabled: false })
  const facts = useGoalFacts(state, items)
  const { kind } = state
  const unknown = state.kind === 'ask' && onlyUnknown(state.needs)
  return useMemo((): GoalCardState => {
    if (facts) return goalCard(facts)
    if (kind === 'loading' || kind === 'searching') return { kind: 'waiting' }
    return kind === 'ask' && !unknown ? chooseCard() : { kind: 'none' }
  }, [facts, kind, unknown])
}
