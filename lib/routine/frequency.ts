/** Combien de fois elle utilise un produit, dit comme on le dit. */
import type { RoutineFrequency } from '@/lib/supabase/types'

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
