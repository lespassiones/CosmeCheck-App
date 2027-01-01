/** Combien de fois elle utilise un produit, dit comme on le dit. */
import type { RoutineFrequency, RoutineTimeOfDay } from '@/lib/supabase/types'

export const EVERY: Record<RoutineFrequency, string> = {
  daily: 'Chaque jour',
  weekly: 'Chaque semaine',
  monthly: 'Chaque mois',
}

/** La suite de « Je l'utilise chaque… » */
export const EVERY_CHOICES: readonly { key: RoutineFrequency; label: string }[] = [
  { key: 'daily', label: 'Jour' },
  { key: 'weekly', label: 'Semaine' },
  { key: 'monthly', label: 'Mois' },
]

/** La suite de « Plutôt… » */
export const WHEN_CHOICES: readonly { key: RoutineTimeOfDay; label: string }[] = [
  { key: 'morning', label: 'Matin' },
  { key: 'evening', label: 'Soir' },
  { key: 'both', label: 'Les deux' },
]
