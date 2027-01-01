/**
 * « Voir par quoi les remplacer » a-t-il quelque chose à montrer (`lib/offer/firstSwap.ts`) ?
 * Cherché au repos, une fois l'écran posé. La même recherche que « Tes remplacements » et la
 * fiche (`findBetter`, qui garde ses réponses) : ce qui est trouvé ici s'y affiche aussitôt.
 * Aucune IA, aucune réponse de Perle dépensée.
 */
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { useProfile } from '@/hooks/useProfile'
import type { CheckedProduct } from '@/lib/offer/bilan'
import { findFirstSwap, lowProducts, type FirstSwap, type HasSwap } from '@/lib/offer/firstSwap'
import { routineProduct, type RoutineAnalysis } from '@/lib/offer/routineSwaps'
import { findBetter } from '@/lib/onboarding/alternative'
import { db } from '@/lib/supabase/client'

const DAY_MS = 24 * 60 * 60 * 1000
/** L'écran s'affiche d'abord. */
const REST_MS = 1200
const FIELDS = 'id,name,product_label,brand,score,result_json,category_precise,ean,created_at'

async function search(preferences: unknown, product: CheckedProduct): Promise<HasSwap> {
  const { data, error } = await db().from('analyses').select(FIELDS).eq('id', product.analysisId as string).maybeSingle()
  const mine = error || !data ? null : routineProduct(preferences, data as unknown as RoutineAnalysis)
  if (!mine) return 'unread'
  const found = await findBetter(mine.draft, mine.score)
  return found.list.length > 0 ? 'yes' : found.why === 'network' ? 'unread' : 'no'
}

/** `on` : le bouton est à l'écran. */
export function useFirstSwap(
  checked: readonly CheckedProduct[],
  on: boolean,
): { swap: FirstSwap | null } {
  const { profile } = useProfile()
  const preferences = profile?.preferences
  const [rested, setRested] = useState(false)
  useEffect(() => {
    if (!on) return
    const t = setTimeout(() => setRested(true), REST_MS)
    return () => clearTimeout(t)
  }, [on])

  const options = useMemo(
    () => ({
      // Ses réponses comptent dans la recherche : changer de peau la relance.
      queryKey: ['first-swap', lowProducts(checked).map((c) => `${c.analysisId}:${c.score}`), preferences ?? null],
      staleTime: DAY_MS,
      queryFn: () => findFirstSwap(checked, (product) => search(preferences, product)),
    }),
    [checked, preferences],
  )
  const { data } = useQuery({ ...options, enabled: on && rested && Boolean(profile) })

  return { swap: data ?? null }
}
