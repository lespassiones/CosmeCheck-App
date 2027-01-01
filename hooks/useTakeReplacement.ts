/**
 * Prendre son remplaçant offert, un seul par compte : la fiche d'un produit et l'écran
 * « Tes remplacements » passent tous les deux par ici. Le serveur tient le compte
 * (`askAccess`), la mémoire du profil retient lequel elle a vu : il reste net partout.
 */
import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { useAuth } from '@/hooks/useAuth'
import { useProfile } from '@/hooks/useProfile'
import { askAccess } from '@/lib/offer/askAccess'
import { withGiven, type ReplacementAccess } from '@/lib/offer/replacementAccess'

export function useTakeReplacement(): (p: {
  /** Le produit à remplacer (`accessCode`). */
  code: string
  /** Ce que dit la mémoire du profil, quand le serveur ne répond pas. */
  local: ReplacementAccess
  /** Le remplaçant qu'elle va voir en entier. */
  given: string | null
}) => Promise<ReplacementAccess> {
  const { user } = useAuth()
  const { profile, updateProfile } = useProfile()
  const queryClient = useQueryClient()
  const userId = user?.id ?? null
  const preferences = profile?.preferences

  return useCallback(
    async ({ code, local, given }) => {
      const next = (await askAccess(code, true)) ?? (local === 'free' ? 'one' : local)
      // La mémoire du profil d'abord : elle décide quand le serveur ne répond pas.
      if (next === 'one' && given) void updateProfile(withGiven(preferences, code, given)).catch(() => {})
      queryClient.setQueryData(['replacement-access', userId, code], next)
      // Les autres produits proposaient encore celui qui est offert.
      void queryClient.invalidateQueries({
        predicate: (q) => q.queryKey[0] === 'replacement-access' && q.queryKey[2] !== code,
      })
      return next
    },
    [userId, preferences, updateProfile, queryClient],
  )
}
