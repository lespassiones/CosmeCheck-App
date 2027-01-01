/**
 * Ce que l'offre, le bilan et l'accueil savent de la personne connectée : ses
 * réponses (profil) et ses produits déjà vérifiés (analyses). Une seule lecture,
 * partagée, gardée en cache : l'offre s'ouvre avec ses vrais nombres.
 */
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'

import { useAuth } from '@/hooks/useAuth'
import { useProfile } from '@/hooks/useProfile'
import { readCheckedProducts } from '@/lib/offer/checkedProducts'
import { CHECKED_PRODUCTS_KEY } from '@/lib/offer/keys'
import { readOfferPerson, type OfferPerson } from '@/lib/offer/person'

export function useOfferPerson(): {
  person: OfferPerson
  isLoading: boolean
  /** Ses produits n'ont pas pu être lus : ne pas dire qu'elle n'en a aucun. */
  failed: boolean
  retry: () => void
} {
  const { user } = useAuth()
  const { profile, firstName, isLoading: profileLoading } = useProfile()
  const userId = user?.id ?? null
  const { data: checked, isLoading, isError, refetch } = useQuery({
    queryKey: [CHECKED_PRODUCTS_KEY, userId],
    enabled: Boolean(userId),
    staleTime: 5 * 60 * 1000,
    queryFn: () => readCheckedProducts(userId as string),
  })
  const person = useMemo(
    () => readOfferPerson(profile?.preferences, { firstName, checked: checked ?? [] }),
    [profile?.preferences, firstName, checked],
  )
  return { person, isLoading: isLoading || profileLoading, failed: isError && !checked, retry: () => void refetch() }
}
