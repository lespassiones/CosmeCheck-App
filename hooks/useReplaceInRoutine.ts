/**
 * Mettre un produit à la place d'un autre dans sa routine, et revenir en arrière : le seul
 * chemin, pour l'écran « Tes remplacements » et pour la page d'un produit de sa routine.
 *
 * L'ancien sort du compte « à remplacer » (`lib/offer/replaced.ts`), et y revient si elle
 * annule. Les deux écritures tiennent ensemble : si la seconde échoue, la routine est remise.
 */
import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { useAuth } from '@/hooks/useAuth'
import { useProfile } from '@/hooks/useProfile'
import { useRoutine } from '@/hooks/useRoutine'
import { withReplaced } from '@/lib/offer/replaced'
import type { UserProfileRow } from '@/lib/supabase/types'

export interface InRoutine {
  analysisId: string
  /** `productKey`. */
  key: string
}

export function useReplaceInRoutine(): (p: {
  itemId: string
  from: InRoutine
  to: InRoutine
  /** Elle annule : `to` est l'ancien, et `from` n'a jamais été à elle. */
  undo?: boolean
}) => Promise<void> {
  const { user } = useAuth()
  const { updateProfile } = useProfile()
  const { replaceInRoutine } = useRoutine()
  const queryClient = useQueryClient()
  const userId = user?.id ?? null

  return useCallback(
    async ({ itemId, from, to, undo = false }) => {
      await replaceInRoutine(itemId, to.analysisId)
      try {
        // Lu maintenant : le profil a pu changer pendant l'écriture de la routine.
        const { preferences } = queryClient.getQueryData<UserProfileRow | null>(['profile', userId]) ?? {}
        await updateProfile(withReplaced(preferences, { out: undo ? undefined : from.key, back: to.key }))
      } catch (error) {
        await replaceInRoutine(itemId, from.analysisId).catch(() => {})
        throw error
      }
    },
    [replaceInRoutine, updateProfile, queryClient, userId],
  )
}
