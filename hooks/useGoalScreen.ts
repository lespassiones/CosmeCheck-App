/** L'écran « Pour toi » (`OBJECTIFS.md`, 9.4) : ce qu'il montre, et ses objectifs à changer. */
import { useMemo } from 'react'

import { onlyUnknown, useGoalFacts, useGoalPicks } from '@/hooks/useGoalPicks'
import { useProfile } from '@/hooks/useProfile'
import { useRoutine } from '@/hooks/useRoutine'
import type { GoalScreen, GoalScreenState } from '@/lib/goals/contract'
import { goalsToStart } from '@/lib/goals/needs'
import { goalHonest, goalScreen, goalWants } from '@/lib/goals/view'
import { OTHER_GOALS } from '@/lib/onboarding/other'
import type { SkinProfile } from '@/lib/skin/profile'

export function useGoalScreen(): GoalScreen {
  const picks = useGoalPicks(0)
  const { items, isLoading } = useRoutine()
  const { profile, skin, saveSkin } = useProfile()
  const facts = useGoalFacts(picks, items)
  const ready = useMemo(() => facts && goalScreen(facts), [facts])
  const draft = useMemo(
    (): SkinProfile => ({
      goals: goalsToStart(profile?.preferences),
      otherGoals: skin.otherGoals ?? '',
      ...Object.fromEntries(OTHER_GOALS.map(({ key }) => [key, skin[key] ?? ''])),
    }),
    [profile?.preferences, skin],
  )

  const state = ((): GoalScreenState => {
    switch (picks.kind) {
      case 'off':
        return { kind: 'noConsent' }
      case 'ask':
        return onlyUnknown(picks.needs)
          ? { kind: 'empty', wants: goalWants(picks.needs, null), honest: goalHonest(picks.needs, null) }
          : { kind: 'choose' }
      case 'failed':
        return { kind: 'failed', retry: picks.retry }
      case 'ready':
        // Sa routine décide de ce qui est « le tien » et déjà ouvert : on l'attend.
        return ready && !(isLoading && items.length === 0) ? ready : { kind: 'searching' }
      default:
        return { kind: picks.kind }
    }
  })()

  return { state, draft, save: saveSkin }
}
