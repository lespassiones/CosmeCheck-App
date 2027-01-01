/**
 * Les règles du gratuit, telles que le serveur les applique aujourd'hui : combien
 * de réponses, quand elles reviennent, combien de remplaçants. Serveur muet : les
 * valeurs de la sortie (`DEFAULT_RULES`).
 */
import { useMemo } from 'react'

import { useAppConfig } from '@/hooks/useAppConfig'
import { useCreditTiers } from '@/hooks/useCreditTiers'
import { readOfferRules, type OfferRules } from '@/lib/offer/rules'

export function useOfferRules(): OfferRules {
  const { data: tiers } = useCreditTiers()
  const { config } = useAppConfig()
  return useMemo(() => readOfferRules(tiers, config), [tiers, config])
}
