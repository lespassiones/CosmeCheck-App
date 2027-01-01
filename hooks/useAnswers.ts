/**
 * Ses réponses, telles que le serveur les lit pour calculer un score : son profil, et ce
 * que le serveur en a déduit (« peau qui réagit : les huiles essentielles »). Sans cette
 * seconde partie, un score annoncé ici serait plus haut que celui de sa vérification.
 *
 * Pour calculer seulement : ne jamais réécrire `answers` dans le profil.
 */
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'

import { useAuth } from '@/hooks/useAuth'
import { useProfile } from '@/hooks/useProfile'
import { INFERRED } from '@/lib/offer/profileDraft'
import { secretKey } from '@/lib/storage/secretKey'
import { db } from '@/lib/supabase/client'

/** Le serveur les refait quelques minutes après un changement de profil. */
const STALE_MS = 60 * 1000

async function readInferred(userId: string): Promise<unknown[]> {
  const { data, error } = await db()
    .from('profile_restriction_inference' as never)
    .select('items')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  const items = (data as { items?: unknown } | null)?.items
  return Array.isArray(items) ? items : []
}

export interface Answers {
  answers: Record<string, unknown> | undefined
  /** Tout est lu : un score calculé maintenant est le bon. */
  ready: boolean
  /** Plus rien à attendre, même si le profil n'a pas pu être lu. */
  settled: boolean
}

export function useAnswers(): Answers {
  const { user } = useAuth()
  const { profile, isLoading } = useProfile()
  const preferences = profile?.preferences as Record<string, unknown> | undefined
  const userId = user?.id ?? null
  const { data, isPending } = useQuery({
    queryKey: ['inferred-sensitivities', userId, secretKey(preferences?.skin)],
    enabled: Boolean(userId && profile),
    staleTime: STALE_MS,
    retry: 1,
    queryFn: () => readInferred(userId as string),
  })
  const waiting = Boolean(userId && profile) && isPending
  return useMemo(
    () => ({
      answers: preferences && data && data.length > 0 ? { ...preferences, [INFERRED]: data } : preferences,
      ready: Boolean(profile) && !waiting,
      settled: !isLoading && !waiting,
    }),
    [preferences, data, profile, waiting, isLoading],
  )
}
