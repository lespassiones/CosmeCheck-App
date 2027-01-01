/**
 * Juste après l'achat : « Tu reprends le pouvoir sur ta beauté. », puis le geste qui
 * sert tout de suite (`OFFRE.md`, partie 5). L'essai dure 7 jours : la valeur doit
 * arriver le premier. Le bouton mène donc au produit suivant, jamais à une liste de
 * promesses. Abonnée depuis l'écran « Pour toi » (`from`), elle retrouve ses produits.
 *
 * Le passage en Premium se joue à deux endroits, et l'écran attend les deux :
 *   - le magasin confirme l'achat au SDK RevenueCat, côté appareil ;
 *   - RevenueCat appelle notre webhook, qui bascule `user_profiles.tier`.
 * Le second arrive avec quelques centaines de millisecondes de retard. On redemande
 * donc le profil pendant un court moment, sans jamais bloquer le bouton : ce qui
 * vient d'être payé s'ouvre déjà par la preuve du magasin (`useIsPremium`).
 */

import { useEffect, useState, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { router, type Href, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaView } from 'react-native-safe-area-context'
import Animated from 'react-native-reanimated'
import { useQueryClient } from '@tanstack/react-query'

import { Slots } from '@/components/offer/OfferHero'
import { PAYWALL_NIGHT, ROSE_ON_NIGHT, SOFT_ON_NIGHT } from '@/components/offer/theme'
import { fadeUp } from '@/components/onboarding/flow/motion'
import { FLOW_MAX_WIDTH, PrimaryButton } from '@/components/onboarding/flow/ui'
import { Confetti } from '@/components/premium/Confetti'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { fontFamilies } from '@/constants/typography'
import { useFirstSwap } from '@/hooks/useFirstSwap'
import { useOfferPerson } from '@/hooks/useOfferPerson'
import { useProfile } from '@/hooks/useProfile'
import { useScreenFocused } from '@/hooks/useScreenActive'
import { haptic } from '@/lib/haptics'
import { planFor } from '@/lib/offer/plan'
import { bilanSlots } from '@/lib/offer/view'
import { AFTER_PURCHASE } from '@/lib/offer/words'

const PERLE = require('../../assets/images/onboarding/perle.webp')

/** Combien de fois on redemande le profil, et à quel rythme. */
const TIER_POLL_TRIES = 6
const TIER_POLL_MS = 1200

const PremiumWelcomeScreen: FC = () => {
  const fromGoals = useLocalSearchParams<{ from?: string }>().from === 'goal_products'
  const queryClient = useQueryClient()
  const { profile } = useProfile()
  const { person } = useOfferPerson()
  const [tick, setTick] = useState(0)
  const focused = useScreenFocused()

  useEffect(() => haptic.success(), [])

  const waiting = profile?.tier !== 'premium' && tick < TIER_POLL_TRIES
  useEffect(() => {
    if (!waiting) return
    const t = setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: ['profile'] })
      void queryClient.invalidateQueries({ queryKey: ['credits'] })
      setTick((n) => n + 1)
    }, TIER_POLL_MS)
    return () => clearTimeout(t)
  }, [waiting, tick, queryClient])

  const { bilan, personal } = person
  const { swap } = useFirstSwap(bilan.checked, bilan.replace > 0 && !bilan.left)
  const plan = planFor({ bilan, personal, premium: true, answers: null, when: null, swappable: swap?.kind !== 'none' })
  const slots = bilanSlots(bilan)
  const [before, after] = AFTER_PURCHASE.title.text.split(AFTER_PURCHASE.title.strong)

  // Retour aux onglets EXISTANTS : l'écran d'achat ne reste pas derrière, et
  // `replace` vers les onglets en empilait une deuxième copie.
  const goHome = () => router.dismissTo(ROUTES.TABS.HOME)
  const goOn = () => {
    if (fromGoals) return router.dismissTo(ROUTES.GOALS as Href)
    if (plan.does !== 'swaps') {
      return router.dismissTo({ pathname: ROUTES.TABS.SCAN, params: { mode: 'barcode' } })
    }
    goHome()
    router.push(ROUTES.REMPLACEMENTS.FROM('purchase'))
  }

  return (
    <View style={styles.root}>
      {focused ? <StatusBar style="light" /> : null}
      <Confetti />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.center}>
          <Animated.View entering={fadeUp(0)} style={styles.head}>
            <Image source={PERLE} style={styles.perle} contentFit="contain" />
            <Text style={styles.title} accessibilityRole="header">
              {before}
              <Text style={styles.strong}>{AFTER_PURCHASE.title.strong}</Text>
              {after}
            </Text>
          </Animated.View>
          {slots ? <Slots slots={slots} /> : null}
          <Animated.View entering={fadeUp(260)}>
            <Text style={styles.line}>{fromGoals ? AFTER_PURCHASE.goals.line : AFTER_PURCHASE.line(bilan)}</Text>
          </Animated.View>
        </View>

        <View style={styles.footer}>
          <PrimaryButton label={fromGoals ? AFTER_PURCHASE.goals.button : plan.button} onPress={goOn} />
          <Pressable onPress={goHome} style={styles.later} accessibilityRole="button" hitSlop={6}>
            <Text style={styles.laterText}>{AFTER_PURCHASE.later}</Text>
          </Pressable>
          <Text style={styles.waiting}>{waiting ? AFTER_PURCHASE.waiting : ' '}</Text>
        </View>
      </SafeAreaView>
    </View>
  )
}

export default PremiumWelcomeScreen

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PAYWALL_NIGHT },
  safe: { flex: 1, width: '100%', maxWidth: FLOW_MAX_WIDTH, alignSelf: 'center' },
  center: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.xl },
  head: { alignItems: 'center' },
  perle: { width: 120, height: 139 },
  title: {
    fontFamily: fontFamilies.bold,
    fontSize: 30,
    lineHeight: 37,
    letterSpacing: -0.6,
    color: colors.surface,
    textAlign: 'center',
    marginTop: spacing.base,
  },
  strong: { color: ROSE_ON_NIGHT },
  line: {
    fontFamily: fontFamilies.regular,
    fontSize: 18,
    lineHeight: 26,
    color: SOFT_ON_NIGHT,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
  footer: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  later: { alignSelf: 'center', paddingVertical: spacing.md, paddingHorizontal: spacing.lg, marginTop: spacing.xs },
  laterText: { fontFamily: fontFamilies.semiBold, fontSize: 16, lineHeight: 22, color: colors.surface },
  waiting: { fontFamily: fontFamilies.regular, fontSize: 13, lineHeight: 18, color: SOFT_ON_NIGHT, textAlign: 'center' },
})

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
