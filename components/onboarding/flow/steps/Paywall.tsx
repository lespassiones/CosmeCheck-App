/**
 * Paywall du parcours, AVANT le compte (12/12/2026) : on paie, puis on crée
 * son compte. L'achat part sous l'identifiant anonyme de RevenueCat ; il est noté
 * sur l'appareil puis rattaché au compte ouvert ensuite, quel que soit le mode
 * de connexion (`components/paywall/PurchaseLinker.tsx`).
 *
 * Aucune sortie sans payer. « J'ai déjà un compte » mène à la connexion : un
 * ancien compte y retrouve son accès, un compte neuf retombe sur /offre.
 */
import { useEffect, useMemo, useRef, type FC } from 'react'

import { OnboardingPaywall, type PaywallPerson } from '@/components/onboarding/flow/OnboardingPaywall'
import type { StepProps } from '@/components/onboarding/flow/types'
import { trackPaywall } from '@/lib/analytics/funnel'
import { usePaywallCheckout } from '@/hooks/usePaywallCheckout'
import {
  buildOnboardingPreferences,
  draftRestrictionFamilies,
  draftToSkinPatch,
} from '@/lib/onboarding/buildPreferences'
import { markPurchaseToLink } from '@/lib/paywall/pendingPurchase'

export const PaywallStep: FC<StepProps & { onPaid: () => void; onSignIn: () => void }> = ({
  draft,
  update,
  firstName,
  onPaid,
  onSignIn,
}) => {
  const left = useRef(false)
  const paid = () => {
    if (left.current) return
    left.current = true
    update({ purchased: true, paywallSeen: true })
    onPaid()
  }
  const checkout = usePaywallCheckout({ guest: true, onPurchased: paid })

  // Déjà abonné sans compte : app fermée entre le paiement et la suite.
  useEffect(() => {
    if (!checkout.isPremium || checkout.isPurchasing || left.current) return
    void markPurchaseToLink().then(paid)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkout.isPremium, checkout.isPurchasing])

  const person = useMemo<PaywallPerson>(() => {
    const skin = draft.consent?.granted ? draftToSkinPatch(draft) : {}
    return {
      firstName: firstName || null,
      skinTypeFace: skin.skinTypeFace,
      concerns: skin.concerns ?? [],
      goals: skin.goals ?? [],
      restrictionFamilies: draft.consent?.granted ? draftRestrictionFamilies(draft) : [],
      onboarding: buildOnboardingPreferences({}, draft, new Date().toISOString()).onboarding,
    }
  }, [draft, firstName])

  return (
    <OnboardingPaywall
      checkout={checkout}
      person={person}
      onSignIn={() => {
        trackPaywall('paywall_signin_tapped', {})
        onSignIn()
      }}
    />
  )
}
