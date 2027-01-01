/**
 * OffreScreen : paywall Premium de Cosme Check (RevenueCat).
 *
 * Depuis le 28/09/2026, UN SEUL paywall dans l'app : celui de fin d'onboarding
 * (`OnboardingPaywall`, prix du magasin). L'ancienne vue « Plans » (jauge,
 * 6 bénéfices, « 100 crédits/mois » devenu faux) a été retirée.
 *
 *   - « Plus tard » ferme TOUJOURS l'offre, pour tout le monde. Le mur sans
 *     sortie du 12/12/2026 a été retiré le 31/12/2026 (aucune vente) : un
 *     compte marqué `hard_paywall` par une ancienne version n'est plus retenu.
 *   - `fromOnboarding=1` (envoyé par l'AuthGuard à un compte qui n'a pas encore
 *     vu l'offre) : « Plus tard » pose `paywall_shown` et ouvre l'accueil.
 *   - Ouvert ailleurs (pastille crédits, crédits épuisés, profil, menu) :
 *     « Plus tard » revient simplement en arrière.
 *   - Membre Premium : page « Mon abonnement » (`MySubscriptionView`).
 *     Sauf le compte de review Apple, qui doit VOIR l'offre (voir
 *     `lib/auth/reviewReplay.ts`).
 *
 * Toute la logique d'achat vit dans `usePaywallCheckout` : ne rien dupliquer ici.
 */

import { useEffect, useState, useSyncExternalStore, type FC } from 'react'
import { router, useLocalSearchParams } from 'expo-router'

import { ROUTES } from '@/constants/routes'
import { useCredits } from '@/hooks/useCredits'
import { useOfferPerson } from '@/hooks/useOfferPerson'
import { usePaywallCheckout } from '@/hooks/usePaywallCheckout'
import { OnboardingPaywall } from '@/components/onboarding/flow/OnboardingPaywall'
import { MySubscriptionView } from '@/components/profile/MySubscriptionView'
import { useProfile } from '@/hooks/useProfile'
import { isReviewReplayAccount } from '@/lib/auth/reviewReplay'
import { readOffer } from '@/lib/offer/openOffer'
import { isFirstAnswerPending, subscribeFirstAnswer } from '@/lib/onboarding/firstProduct'
import { getPendingPurchase, subscribePendingPurchase } from '@/lib/paywall/pendingPurchase'
import { isStoreEntitled, subscribeStoreEntitlement } from '@/lib/revenucat/entitlementStore'

const OffreScreen: FC = () => {
  const params = useLocalSearchParams<Record<string, string>>()
  const offer = readOffer(params)
  const { person } = useOfferPerson()
  const { credits } = useCredits()
  // Juste après l'inscription, son premier produit prend sa réponse : elle est déjà comptée.
  const firstAnswer = useSyncExternalStore(subscribeFirstAnswer, isFirstAnswerPending, isFirstAnswerPending)
  const baseCheckout = usePaywallCheckout({ source: offer.source })
  // Achat lancé ICI : le SDK annonce l'abonnement avant que `handlePurchase` ait
  // fini. Sans ce drapeau, l'écran se croyait « déjà abonné » et partait vers
  // l'accueil, par-dessus la bienvenue Premium ouverte dans la foulée. Il reste
  // posé après un achat réussi : c'est `handlePurchase` qui quitte l'écran.
  const [buying, setBuying] = useState(false)
  const checkout = {
    ...baseCheckout,
    handlePurchase: async () => {
      setBuying(true)
      const ok = await baseCheckout.handlePurchase()
      if (!ok) setBuying(false)
      return ok
    },
  }
  const { profile, updateProfile } = useProfile()
  const inStore = useSyncExternalStore(subscribeStoreEntitlement, isStoreEntitled, isStoreEntitled)
  const pendingPurchase = useSyncExternalStore(subscribePendingPurchase, getPendingPurchase, getPendingPurchase)
  const storeEntitled = inStore || pendingPurchase !== null
  const isPremium = !buying && (profile?.tier === 'premium' || storeEntitled)

  const fromOnboarding = params.fromOnboarding === '1'

  const dismissOnboardingPaywall = () => {
    // Le drapeau est écrit dans le cache tout de suite (updateProfile optimiste) :
    // on part sans attendre le réseau, sinon « Plus tard » paraissait mort sur
    // un réseau lent. Un échec d'écriture affiche déjà son toast.
    void updateProfile({ paywall_shown: true }, { keepOnError: true }).catch(() => {})
    router.dismissTo(ROUTES.TABS.HOME)
  }

  const isReviewAccount = isReviewReplayAccount(
    profile?.preferences as Record<string, unknown> | null | undefined,
  )

  // Déjà premium pendant l'onboarding (edge) → on ne bloque pas sur le paywall.
  useEffect(() => {
    if (fromOnboarding && isPremium && !isReviewAccount) void dismissOnboardingPaywall()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromOnboarding, isPremium, isReviewAccount])

  const leave = () => {
    if (fromOnboarding) void dismissOnboardingPaywall()
    else if (router.canGoBack()) router.back()
    else router.dismissTo(ROUTES.TABS.HOME)
  }

  if (!isPremium || isReviewAccount) {
    return (
      <OnboardingPaywall
        checkout={checkout}
        person={person}
        numbers={offer}
        answersLeft={credits?.remaining === undefined ? null : credits.remaining - (firstAnswer ? 1 : 0)}
        onLater={leave}
      />
    )
  }

  return <MySubscriptionView initialCustomerInfo={checkout.customerInfo} onClose={leave} />
}

export default OffreScreen
