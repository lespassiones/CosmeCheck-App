/** L'écran « Pour toi » (`OBJECTIFS.md`, 9.4). */
import type { GoalScreen } from '@/lib/goals/contract'

export function useGoalScreen(): GoalScreen {
  return { state: { kind: 'loading' }, draft: {}, save: async () => {} }
}
