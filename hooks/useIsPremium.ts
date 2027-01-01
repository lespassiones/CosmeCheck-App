/**
 * Abonnée, d'où que vienne la preuve : le serveur, le magasin (entre l'achat et le
 * webhook qui met le compte à jour), ou un achat fait avant le compte, qui attend
 * d'être rattaché. Ce qui vient d'être payé s'ouvre donc tout de suite.
 */
import { useSyncExternalStore } from 'react'

import { useProfile } from '@/hooks/useProfile'
import { getPendingPurchase, subscribePendingPurchase } from '@/lib/paywall/pendingPurchase'
import { isStoreEntitled, subscribeStoreEntitlement } from '@/lib/revenucat/entitlementStore'

export function useIsPremium(): boolean {
  const { profile } = useProfile()
  const inStore = useSyncExternalStore(subscribeStoreEntitlement, isStoreEntitled, isStoreEntitled)
  const pending = useSyncExternalStore(subscribePendingPurchase, getPendingPurchase, getPendingPurchase)
  return profile?.tier === 'premium' || inStore || pending !== null
}
