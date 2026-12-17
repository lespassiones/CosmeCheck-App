/**
 * PurchaseLinker : donne l'abonnement au compte, quoi qu'il arrive.
 *
 * Monté à la racine. Dès qu'une personne est connectée ET qu'un achat attend un
 * compte (ou que le magasin voit un abonnement que le serveur ignore), il :
 *   1. rattache l'achat à son identifiant chez RevenueCat ;
 *   2. demande au serveur de le vérifier et d'ouvrir Premium ;
 *   3. recommence jusqu'à confirmation, puis à chaque retour dans l'app.
 * Peu importe la connexion choisie (Apple, Google, e-mail) : c'est le compte
 * ouvert qui reçoit l'abonnement.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AppState } from 'react-native'
import { useQueryClient } from '@tanstack/react-query'

import { useAuth } from '@/hooks/useAuth'
import { useProfile } from '@/hooks/useProfile'
import { trackPaywall } from '@/lib/analytics/funnel'
import { LINK_DELAYS_MS, linkStep, type ServerAnswer } from '@/lib/paywall/purchaseLink'
import {
  clearPendingPurchase,
  getPendingPurchase,
  loadPendingPurchase,
  subscribePendingPurchase,
} from '@/lib/paywall/pendingPurchase'
import { reportMessage } from '@/lib/reporting/report'
import { attachPurchasesTo } from '@/lib/revenucat/client'
import { isStoreEntitled, subscribeStoreEntitlement } from '@/lib/revenucat/entitlementStore'
import { supabase } from '@/lib/supabase/client'

async function askServer(): Promise<ServerAnswer> {
  const { data, error } = await supabase.functions.invoke('subscription-sync', { body: {}, timeout: 15000 })
  if (error || typeof data?.premium !== 'boolean') return null
  return data as ServerAnswer
}

export function PurchaseLinker(): null {
  const { user, isAuthenticated } = useAuth()
  const { profile } = useProfile()
  const queryClient = useQueryClient()
  const pending = useSyncExternalStore(subscribePendingPurchase, getPendingPurchase, getPendingPurchase)
  const entitled = useSyncExternalStore(subscribeStoreEntitlement, isStoreEntitled, isStoreEntitled)

  const [wake, setWake] = useState(0)
  useEffect(() => {
    void loadPendingPurchase()
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setWake((n) => n + 1)
    })
    return () => sub.remove()
  }, [])

  const userId = isAuthenticated ? (user?.id ?? null) : null
  const isPremium = profile?.tier === 'premium'
  const needed = Boolean(userId && profile && (pending || (entitled && !isPremium)))
  // Achat de test : le serveur dira toujours non, inutile de redemander.
  const sandboxFor = useRef<string | null>(null)

  useEffect(() => {
    if (!needed || !userId) return
    if (!getPendingPurchase() && sandboxFor.current === userId) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const wait = (ms: number) => new Promise<void>((r) => (timer = setTimeout(r, ms)))

    void (async () => {
      let last: ServerAnswer = null
      for (const delay of LINK_DELAYS_MS) {
        if (delay) await wait(delay)
        if (!alive) return
        const owned = await attachPurchasesTo(userId)
        if (!alive) return
        last = await askServer().catch(() => null)
        if (!alive) return
        const step = linkStep({ pending: getPendingPurchase(), entitled: owned, server: last, now: Date.now() })
        if (step === 'retry') continue
        if (step === 'sandbox') sandboxFor.current = userId
        if (step === 'linked') {
          trackPaywall('purchase_linked', {})
          // Le profil relu dit « premium » AVANT que la note ne s'efface : sinon
          // la garde verrait, un instant, un compte sans abonnement.
          await queryClient.refetchQueries({ queryKey: ['profile', userId] }).catch(() => {})
          void queryClient.invalidateQueries({ queryKey: ['credits'] })
        }
        await clearPendingPurchase()
        return
      }
      // La note reste : nouvel essai au prochain retour dans l'app.
      reportMessage('PURCHASE_LINK_RETRY_LATER', { userId, server: last })
    })()

    return () => {
      alive = false
      if (timer) clearTimeout(timer)
    }
  }, [needed, userId, wake, queryClient])

  return null
}
