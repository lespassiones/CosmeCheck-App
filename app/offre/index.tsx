/**
 * OffreScreen : paywall Premium de Cosme Check (RevenueCat).
 *
 * Depuis le 28/09/2026, UN SEUL paywall dans l'app : celui de fin d'onboarding
 * (`OnboardingPaywall`, prix du magasin). L'ancienne vue « Plans » (jauge,
 * 6 bénéfices, « 100 crédits/mois » devenu faux) a été retirée.
 *
 *   - HARD PAYWALL (12/12/2026, `lib/paywall/hardPaywall.ts`) : compte ouvert
 *     avec la nouvelle version et pas abonné. Aucune sortie sans payer : pas de
 *     « Plus tard », seulement l'achat, la restauration, les documents légaux,
 *     la déconnexion et la suppression du compte (Apple 5.1.1 v). L'AuthGuard
 *     ramène ici depuis n'importe quelle autre page.
 *   - `fromOnboarding=1` (comptes d'avant la bascule) : « Plus tard » pose
 *     `paywall_shown` pour que l'AuthGuard ne reboucle pas.
 *   - Ouvert ailleurs (pastille crédits, crédits épuisés, profil, menu) :
 *     « Plus tard » revient simplement en arrière.
 *   - Membre Premium : page « Mon abonnement » (`MySubscriptionView`).
 *     Sauf le compte de review Apple, qui doit VOIR l'offre (voir
 *     `lib/auth/reviewReplay.ts`).
 *
 * Toute la logique d'achat vit dans `usePaywallCheckout` : ne rien dupliquer ici.
 */

import { useCallback, useEffect, useState, useSyncExternalStore, type FC } from 'react'
import { Alert } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'

import { ROUTES } from '@/constants/routes'
import { usePaywallCheckout } from '@/hooks/usePaywallCheckout'
import { OnboardingPaywall } from '@/components/onboarding/flow/OnboardingPaywall'
import { MySubscriptionView } from '@/components/profile/MySubscriptionView'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { useAuth } from '@/hooks/useAuth'
import { useProfile } from '@/hooks/useProfile'
import { isReviewReplayAccount } from '@/lib/auth/reviewReplay'
import { getPendingPurchase, subscribePendingPurchase } from '@/lib/paywall/pendingPurchase'
import { isHardPaywallLocked } from '@/lib/paywall/hardPaywall'
import { isStoreEntitled, subscribeStoreEntitlement } from '@/lib/revenucat/entitlementStore'
import { supabase } from '@/lib/supabase/client'
import { runAfterModalClose, waitForModalClose } from '@/lib/navigation/afterModalClose'

const OffreScreen: FC = () => {
  const baseCheckout = usePaywallCheckout()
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
  const { user, signOut } = useAuth()
  const { profile, updateProfile } = useProfile()
  const inStore = useSyncExternalStore(subscribeStoreEntitlement, isStoreEntitled, isStoreEntitled)
  const pendingPurchase = useSyncExternalStore(subscribePendingPurchase, getPendingPurchase, getPendingPurchase)
  const storeEntitled = inStore || pendingPurchase !== null
  const isPremium = !buying && (profile?.tier === 'premium' || storeEntitled)
  const locked =
    !!profile &&
    isHardPaywallLocked({
      preferences: profile.preferences,
      userCreatedAt: user?.created_at ?? null,
      tier: buying ? 'free' : profile.tier,
      storeEntitled: !buying && storeEntitled,
    })

  const params = useLocalSearchParams<{ fromOnboarding?: string }>()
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

  // ── Hard paywall : déconnexion et suppression du compte ──────────────────
  const [confirm, setConfirm] = useState<'signout' | 'delete' | null>(null)
  const [deleting, setDeleting] = useState(false)

  const doSignOut = useCallback(async () => {
    setConfirm(null)
    await waitForModalClose()
    await signOut()
  }, [signOut])

  const doDelete = useCallback(async () => {
    if (deleting) return
    setDeleting(true)
    try {
      const { error } = await supabase.functions.invoke('delete-account', { body: {} })
      if (error) throw error
      setConfirm(null)
      await waitForModalClose()
      await signOut()
    } catch {
      setDeleting(false)
      setConfirm(null)
      runAfterModalClose(() =>
        Alert.alert('Suppression impossible', 'Vérifie ta connexion et réessaie.'),
      )
    }
  }, [deleting, signOut])

  if (!isPremium || isReviewAccount) {
    return (
      <>
        <OnboardingPaywall
          checkout={checkout}
          onLater={locked ? undefined : leave}
          account={
            locked
              ? { onSignOut: () => setConfirm('signout'), onDelete: () => setConfirm('delete') }
              : undefined
          }
        />
        <ConfirmDialog
          visible={confirm === 'signout'}
          title="Se déconnecter ?"
          message="Tu pourras te reconnecter avec le même compte."
          confirmLabel="Se déconnecter"
          cancelLabel="Annuler"
          centered
          onConfirm={() => void doSignOut()}
          onCancel={() => setConfirm(null)}
        />
        <ConfirmDialog
          visible={confirm === 'delete'}
          title="Supprimer ton compte ?"
          message="Ton compte, ton profil et tes réponses seront supprimés. C'est définitif."
          confirmLabel="Supprimer"
          loadingLabel="Suppression"
          loading={deleting}
          cancelLabel="Annuler"
          destructive
          centered
          onConfirm={() => void doDelete()}
          onCancel={() => setConfirm(null)}
        />
      </>
    )
  }

  return <MySubscriptionView initialCustomerInfo={checkout.customerInfo} onClose={leave} />
}

export default OffreScreen
