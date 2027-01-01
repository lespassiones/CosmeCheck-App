/**
 * Un compte d'avant la nouvelle règle garde ouvert tout ce qu'il a déjà analysé,
 * remplaçants compris (`OFFRE.md`, « Les comptes déjà créés »). Ce composant note, une
 * fois, quand la règle a commencé pour lui (`preferences.offer_since`, lu par
 * `madeBefore`). Un compte neuf l'a déjà : le parcours l'écrit.
 *
 * Le profil est relu sur le serveur juste avant d'écrire : `preferences` part en
 * entier, et la copie du téléphone peut dater (des ingrédients à éviter choisis sur
 * le site depuis). Raté : on réessaie au prochain lancement, sans rien dire.
 */
import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { useAuth } from '@/hooks/useAuth'
import { useProfile } from '@/hooks/useProfile'
import { db } from '@/lib/supabase/client'
import type { UserProfileRow } from '@/lib/supabase/types'

type Prefs = Record<string, unknown> | null | undefined

async function markStart(userId: string): Promise<UserProfileRow['preferences'] | null> {
  const { data, error } = await db().from('user_profiles').select('preferences').eq('id', userId).maybeSingle()
  const current = (data as { preferences?: Prefs } | null)?.preferences
  if (error || !current) return null
  if (current.offer_since) return current as UserProfileRow['preferences']
  const next = { ...current, offer_since: new Date().toISOString() } as UserProfileRow['preferences']
  const { error: failed } = await db().from('user_profiles').update({ preferences: next }).eq('id', userId)
  return failed ? null : next
}

export function OfferSince(): null {
  const { user } = useAuth()
  const { profile, onboardingShown } = useProfile()
  const queryClient = useQueryClient()
  const userId = user?.id
  const missing = onboardingShown && !(profile?.preferences as Prefs)?.offer_since

  useEffect(() => {
    if (!userId || !missing) return
    void markStart(userId)
      .then((preferences) => {
        if (!preferences) return
        queryClient.setQueryData<UserProfileRow | null>(['profile', userId], (old) => (old ? { ...old, preferences } : old))
      })
      .catch(() => {})
  }, [userId, missing, queryClient])

  return null
}
