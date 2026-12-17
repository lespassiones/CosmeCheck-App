/**
 * usePaywallCheckout : la logique d'achat commune aux deux paywalls.
 *
 * Extraite de `app/offre/index.tsx` le 28/09/2026, quand le paywall de fin
 * d'onboarding (« Le diagnostic de Perle », A21) a reçu son propre design :
 * les deux écrans partagent désormais exactement les mêmes règles.
 *
 *   - Les prix viennent du MAGASIN, jamais du code (`lib/paywall/prices.ts`).
 *     Un prix de repli (`priceSource === 'fallback'`) est affiché comme
 *     indicatif et l'achat est refusé : on propose de recharger.
 *   - On achète le plan dont on a affiché le prix, sans repli silencieux.
 *   - L'essai n'est promis que si le magasin l'accorde à CETTE personne.
 *   - Après un achat, `paywall_shown` est posé avant de quitter, et le profil
 *     et les crédits sont rechargés (le tier bascule par le webhook).
 */

import { useEffect, useState } from 'react'
import { Alert, Platform } from 'react-native'
import { router } from 'expo-router'
import { useQueryClient } from '@tanstack/react-query'

import { ROUTES } from '@/constants/routes'
import { usePurchases } from '@/hooks/usePurchases'
import { useRestorePurchases } from '@/hooks/useRestorePurchases'
import { useProfile } from '@/hooks/useProfile'
import {
  annualPerDayLabel,
  annualPerMonthLabel,
  legalDisclosure,
  planPriceLabel,
  renewLine,
  savingsPercent,
  trialLabel,
  type PlanId,
} from '@/lib/paywall/prices'
import { trackPaywall } from '@/lib/analytics/funnel'
import { isPremium } from '@/lib/revenucat/client'
import { classifyPurchaseError, purchaseErrorMessage } from '@/lib/paywall/purchaseError'

/** Le magasin qui encaisse. Une app iOS qui parle de Google Play se fait remarquer. */
export const STORE_NAME = Platform.OS === 'ios' ? 'App Store' : 'Google Play'

export function usePaywallCheckout(options?: {
  onPurchased?: () => void
  /**
   * Paywall d'onboarding vu avant le compte : autorise l'achat sans session
   * (voir `usePurchases.purchase`) et laisse l'appelant décider de la suite.
   */
  guest?: boolean
}) {
  const [selected, setSelected] = useState<PlanId>('yearly')
  const [retrying, setRetrying] = useState(false)
  const purchases = usePurchases()
  const { monthly, yearly, priceSource, isLoadingPrices, isPurchasing, canPurchase, purchase, retry } = purchases
  const { updateProfile } = useProfile()
  const queryClient = useQueryClient()

  const selectedPkg = selected === 'yearly' ? yearly : monthly
  const isFallbackPrice = priceSource === 'fallback' && !isLoadingPrices
  const guest = options?.guest === true

  useEffect(() => {
    if (isFallbackPrice) trackPaywall('paywall_prices_unavailable', { guest })
  }, [isFallbackPrice, guest])

  const selectPlan = (plan: PlanId) => {
    if (plan !== selected) trackPaywall('paywall_plan_selected', { plan })
    setSelected(plan)
  }

  const labels = {
    monthlyPrice: planPriceLabel(monthly),
    yearlyPrice: planPriceLabel(yearly),
    yearlyPerMonth: annualPerMonthLabel(yearly),
    /** Annuel ramené à la journée (« 0,16 € »), mis en avant sur sa carte. */
    yearlyPerDay: annualPerDayLabel(yearly),
    savePercent: savingsPercent(monthly, yearly),
    priceLine: renewLine(selected, selectedPkg),
    /** « 3 jours », ou `null` si la personne n'a pas droit à l'essai. */
    trial: trialLabel(selectedPkg),
    /** Essai du plan annuel, affiché sur sa carte même s'il n'est pas choisi. */
    yearlyTrial: trialLabel(yearly),
    legal: legalDisclosure(selected, isFallbackPrice ? null : selectedPkg, STORE_NAME),
  }

  const handleRetryPrices = async () => {
    setRetrying(true)
    try {
      await retry()
    } finally {
      setRetrying(false)
    }
  }

  const { restore } = useRestorePurchases(STORE_NAME)
  /** `true` si un abonnement actif a été retrouvé. */
  const handleRestore = async (): Promise<boolean> => {
    const ok = isPremium(await restore())
    trackPaywall('paywall_restored', { found: ok })
    if (ok && options?.guest) options.onPurchased?.()
    return ok
  }

  /** `true` seulement si l'achat a abouti. */
  const handlePurchase = async (): Promise<boolean> => {
    if (!canPurchase) {
      trackPaywall('checkout_blocked', { reason: 'prices_unavailable', plan: selected })
      void handleRetryPrices()
      return false
    }
    if (!selectedPkg) {
      trackPaywall('checkout_blocked', { reason: 'no_plan', plan: selected })
      Alert.alert('Plan introuvable', "Ce plan n'est pas configuré dans la boutique pour le moment.")
      return false
    }
    trackPaywall('checkout_started', { plan: selected, guest })
    try {
      const ok = await purchase(selected, { allowAnonymous: guest })
      // `false` = la personne a fermé la feuille de paiement : on ne dit rien.
      if (!ok) {
        trackPaywall('checkout_cancelled', { plan: selected, guest })
        return false
      }
      trackPaywall('purchase_completed', { plan: selected, guest })
      if (options?.guest) {
        // Pas encore de compte : la suite (création du compte) appartient au parcours.
        options.onPurchased?.()
        return true
      }
      // Sans attendre le réseau (écriture optimiste, cache à jour tout de suite) :
      // sur un réseau lent, la personne qui venait de PAYER restait sur le
      // paywall, bouton réactivé, et pouvait racheter. Le profil est relu une
      // fois l'écriture faite (le relire avant la ramènerait à « non vu »).
      void updateProfile({ paywall_shown: true }, { keepOnError: true })
        .catch(() => {})
        .finally(() => void queryClient.invalidateQueries({ queryKey: ['profile'] }))
      void queryClient.invalidateQueries({ queryKey: ['credits'] })
      options?.onPurchased?.()
      router.replace(ROUTES.PREMIUM.WELCOME as never)
      return true
    } catch (err) {
      const outcome = classifyPurchaseError(err)
      if (outcome === 'cancelled') trackPaywall('checkout_cancelled', { plan: selected, guest })
      else trackPaywall('checkout_failed', { plan: selected, guest, outcome })
      // Le magasin dit « déjà abonné » (réinstallation, changement de compte) :
      // on récupère l'abonnement au lieu d'envoyer chercher le bon lien.
      if (outcome === 'already_owned') return handleRestore()
      const msg = purchaseErrorMessage(outcome, STORE_NAME)
      if (msg) Alert.alert(msg.title, msg.body)
      return false
    }
  }


  return {
    ...purchases,
    selected,
    setSelected: selectPlan,
    selectedPkg,
    isFallbackPrice,
    isPurchasing,
    retrying,
    labels,
    handlePurchase,
    handleRestore,
    handleRetryPrices,
  }
}
