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
 *   - L'essai (7 jours sur l'annuel, 01/01/2027) n'est promis que si le magasin
 *     l'accorde à CETTE personne. Sa durée et le prix qui suit sont lus, jamais
 *     écrits.
 *   - Un échec du magasin dit quoi vérifier et propose « Réessayer » sur place :
 *     fermer l'alerte ne doit pas être la seule issue de quelqu'un qui voulait
 *     s'abonner.
 *   - Après un achat, `paywall_shown` est posé avant de quitter, et le profil
 *     et les crédits sont rechargés (le tier bascule par le webhook).
 *   - `source` (31/12/2026) : ce que la personne voulait juste avant. Elle change
 *     le titre de l'offre et part avec chaque évènement de l'achat.
 *   - Fenêtre du magasin refermée (6 fois sur 8 en décembre) : `paymentClosed`
 *     dit à l'offre de répondre, avec la formule au mois. On ne disait rien.
 */

import { useEffect, useState } from 'react'
import { Alert, Linking, Platform } from 'react-native'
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
  savingsPercent,
  trialOffer,
  type PlanId,
} from '@/lib/paywall/prices'
import { trackPaywall, type PaywallSource } from '@/lib/analytics/funnel'
import { getPermissionStatus } from '@/lib/notifications/scheduler'
import { scheduleTrialReminder } from '@/lib/notifications/trialReminder'
import { getCustomerInfo, getStorefrontCountry, isPremium, withTimeout } from '@/lib/revenucat/client'
import {
  classifyPurchaseError,
  isRetryable,
  paymentMethodsUrl,
  purchaseErrorMessage,
  purchaseErrorTrace,
  type PurchaseOutcome,
} from '@/lib/paywall/purchaseError'
import { markPurchaseToLink } from '@/lib/paywall/pendingPurchase'
import { reportMessage } from '@/lib/reporting/report'

/** Le magasin qui encaisse. Une app iOS qui parle de Google Play se fait remarquer. */
export const STORE_NAME = Platform.OS === 'ios' ? 'App Store' : 'Google Play'

/** Pays du compte magasin, pour comprendre un échec. Ne bloque jamais l'écran. */
const readStorefront = () => withTimeout(getStorefrontCountry(), 2000, null)

/**
 * Le magasin annonce un échec, mais l'abonnement a pu passer quand même (réponse
 * perdue). On vérifie avant de proposer de repayer.
 */
const alreadyEntitled = async () => isPremium(await withTimeout(getCustomerInfo(), 4000, null))

/** Alerte d'échec avec « Réessayer ». `true` = la personne veut recommencer. */
function askRetry(outcome: PurchaseOutcome): Promise<boolean> {
  const msg = purchaseErrorMessage(outcome, STORE_NAME)
  if (!msg) return Promise.resolve(false)
  return new Promise((resolve) => {
    const answer = (choice: 'retry' | 'payment_method' | 'close') => {
      trackPaywall('checkout_retry_choice', { choice, outcome })
      if (choice === 'payment_method') void Linking.openURL(paymentMethodsUrl(Platform.OS)).catch(() => {})
      resolve(choice === 'retry')
    }
    Alert.alert(
      msg.title,
      msg.body,
      [
        { text: 'Fermer', style: 'cancel', onPress: () => answer('close') },
        ...(outcome === 'store'
          ? [{ text: 'Moyen de paiement', onPress: () => answer('payment_method') }]
          : []),
        { text: 'Réessayer', onPress: () => answer('retry') },
      ],
      { cancelable: true, onDismiss: () => answer('close') },
    )
  })
}

export function usePaywallCheckout(options: {
  /** D'où vient l'offre : ce que la personne voulait faire juste avant. */
  source: PaywallSource
  onPurchased?: () => void
  /**
   * Paywall d'onboarding vu avant le compte : autorise l'achat sans session
   * (voir `usePurchases.purchase`) et laisse l'appelant décider de la suite.
   */
  guest?: boolean
}) {
  const [selected, setSelected] = useState<PlanId>('yearly')
  const [retrying, setRetrying] = useState(false)
  const [paymentClosed, setPaymentClosed] = useState(false)
  const purchases = usePurchases()
  const { monthly, yearly, priceSource, isLoadingPrices, isPurchasing, canPurchase, purchase, retry } = purchases
  const { updateProfile } = useProfile()
  const queryClient = useQueryClient()

  const selectedPkg = selected === 'yearly' ? yearly : monthly
  const isFallbackPrice = priceSource === 'fallback' && !isLoadingPrices
  const guest = options.guest === true
  const { source } = options

  useEffect(() => {
    if (!isFallbackPrice) return
    void readStorefront().then((storefront) => trackPaywall('paywall_prices_unavailable', { guest, storefront }))
  }, [isFallbackPrice, guest])

  const selectPlan = (plan: PlanId) => {
    if (plan !== selected) trackPaywall('paywall_plan_selected', { plan })
    setSelected(plan)
  }

  const trial = trialOffer(selected, selectedPkg)

  const labels = {
    monthlyPrice: planPriceLabel(monthly),
    yearlyPrice: planPriceLabel(yearly),
    yearlyPerMonth: annualPerMonthLabel(yearly),
    /** Annuel ramené à la journée (« 0,16 € »), mis en avant sur sa carte. */
    yearlyPerDay: annualPerDayLabel(yearly),
    savePercent: savingsPercent(monthly, yearly),
    /** Essai de la formule CHOISIE, `null` si la personne n'y a pas droit. */
    trial,
    /** Essai du plan annuel, affiché sur sa carte même s'il n'est pas choisi. */
    yearlyTrial: trialOffer('yearly', yearly),
    legal: legalDisclosure(selected, isFallbackPrice ? null : selectedPkg, STORE_NAME),
  }

  const handleRetryPrices = async () => {
    setRetrying(true)
    let ok = false
    try {
      ok = await retry()
    } finally {
      setRetrying(false)
    }
    // Toujours muet : le dire, avec ce qui peut l'expliquer. Le bouton
    // « Recharger les tarifs » reste là pour recommencer.
    if (!ok) {
      Alert.alert(
        `${STORE_NAME} ne répond pas`,
        `Vérifie ta connexion internet et que tu es bien connecté à ton compte ${STORE_NAME}, puis recharge les tarifs.`,
      )
    }
  }

  const { restore } = useRestorePurchases(STORE_NAME)
  /** `true` si un abonnement actif a été retrouvé. */
  const handleRestore = async (): Promise<boolean> => {
    const ok = isPremium(await restore())
    trackPaywall('paywall_restored', { found: ok })
    if (ok && options.guest) options.onPurchased?.()
    return ok
  }

  /** La suite d'un achat confirmé par le magasin. */
  const finishPurchase = async (): Promise<true> => {
    trackPaywall('purchase_completed', { plan: selected, guest, trial: trial !== null, source })
    // Rappel promis par le paywall, seulement si les notifications sont permises.
    if (trial?.days) {
      const days = trial.days
      void getPermissionStatus().then((s) => (s === 'granted' ? scheduleTrialReminder(days) : false))
    }
    if (options.guest) {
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
    options.onPurchased?.()
    router.replace({ pathname: ROUTES.PREMIUM.WELCOME, params: { from: source } } as never)
    return true
  }

  /** `true` seulement si l'achat a abouti. */
  const handlePurchase = async (): Promise<boolean> => {
    if (!canPurchase) {
      trackPaywall('checkout_blocked', { reason: 'prices_unavailable', plan: selected, source })
      void handleRetryPrices()
      return false
    }
    if (!selectedPkg) {
      trackPaywall('checkout_blocked', { reason: 'no_plan', plan: selected, source })
      Alert.alert('Plan introuvable', "Ce plan n'est pas configuré dans la boutique pour le moment.")
      return false
    }
    const seen = { plan: selected, guest, trial: trial !== null, source }
    setPaymentClosed(false)
    // « Réessayer » recommence ICI, dans le même appel : l'écran /offre garde
    // son état « achat en cours » et mène bien à la bienvenue Premium.
    for (let attempt = 0; ; attempt++) {
      trackPaywall('checkout_started', { ...seen, retry: attempt > 0 })
      let ok = false
      try {
        ok = await purchase(selected, { allowAnonymous: guest })
      } catch (err) {
        const outcome = classifyPurchaseError(err)
        if (outcome === 'cancelled') {
          trackPaywall('checkout_cancelled', seen)
          setPaymentClosed(true)
          return false
        }
        const trace = purchaseErrorTrace(err)
        void readStorefront().then((storefront) => {
          trackPaywall('checkout_failed', { ...seen, outcome, ...trace, storefront })
          reportMessage('CHECKOUT_FAILED', { ...seen, outcome, ...trace, storefront })
        })
        // Le magasin dit « déjà abonné » (réinstallation, changement de compte) :
        // on récupère l'abonnement au lieu d'envoyer chercher le bon lien.
        if (outcome === 'already_owned') return handleRestore()
        if (!isRetryable(outcome)) {
          const msg = purchaseErrorMessage(outcome, STORE_NAME)
          if (msg) Alert.alert(msg.title, msg.body)
          return false
        }
        if (await alreadyEntitled()) {
          await markPurchaseToLink()
          return finishPurchase()
        }
        if (await askRetry(outcome)) continue
        return false
      }
      // `false` = la personne a fermé la feuille de paiement.
      if (!ok) {
        trackPaywall('checkout_cancelled', seen)
        setPaymentClosed(true)
        return false
      }
      // Hors du `try` : un souci APRÈS le paiement ne doit jamais proposer de repayer.
      return finishPurchase()
    }
  }

  return {
    ...purchases,
    source,
    /** La fenêtre du magasin vient d'être refermée sans payer. */
    paymentClosed,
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
