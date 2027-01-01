/** La promesse déjà vérifiée d'un produit : « Vérifier sa promesse », ou « Revoir sa promesse ». */
import { useCallback } from 'react'
import { useFocusEffect } from 'expo-router'
import { useQuery } from '@tanstack/react-query'

import { useAuth } from '@/hooks/useAuth'
import { db } from '@/lib/supabase/client'

export function usePromiseOf(analysisId: string): {
  /** La dernière. `null` : aucune. `undefined` : pas encore lu. */
  promiseId: string | null | undefined
} {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const { data, isPending, fetchStatus, refetch } = useQuery({
    queryKey: ['promise-of', userId, analysisId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data: rows, error } = await db()
        .from('coherence_analyses')
        .select('id')
        .eq('user_id', userId as string)
        .eq('analysis_id', analysisId)
        .order('created_at', { ascending: false })
        .limit(1)
      if (error) throw error
      return (rows as { id: string }[] | null)?.[0]?.id ?? null
    },
  })
  // Elle vient peut-être d'être vérifiée, ici ou sur la fiche.
  useFocusEffect(
    useCallback(() => {
      if (userId) void refetch()
    }, [userId, refetch]),
  )
  // Réseau coupé : le bouton reste, comme sur la fiche.
  return { promiseId: isPending && fetchStatus === 'fetching' ? undefined : (data ?? null) }
}
