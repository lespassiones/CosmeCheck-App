/** La carte de l'accueil (`OBJECTIFS.md`, 9.4). */
import type { GoalCardState } from '@/lib/goals/contract'

export function useGoalCard(): GoalCardState {
  return { kind: 'none' }
}
