/**
 * CreditsExhaustedModal : la feuille qui monte du bas quand une fonction est refusée
 * faute de réponse de Perle. Depuis le 01/01/2027, elle montre « Ton bilan »
 * (`components/offer/BilanSheet.tsx`) ; ici, la fenêtre et ses gestes.
 *
 *   - Fermeture : « Continuer lundi », tap sur le fond, retour Android, ou glisser la
 *     feuille vers le bas. On reste sur l'écran en cours.
 *   - Motion : timings seulement (pas de ressort), ReduceMotion.System.
 *   - Mesure : vue, et ce qu'elle a choisi (jamais pour une abonnée).
 *
 * Pilotée par `useExhaustedStore` (lib/credits/exhaustedStore.ts), qui écoute
 * l'évènement 'cosmecheck:credits-exhausted'. Montée une fois à la racine
 * (app/_layout.tsx).
 */

import { useCallback, useEffect, useRef, useState, type FC } from 'react'
import { Modal, Platform, StyleSheet, View } from 'react-native'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useQueryClient } from '@tanstack/react-query'
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'

import { BilanSheet, type BilanChoice } from '@/components/offer/BilanSheet'
import { NIGHT_LINE, PAYWALL_NIGHT } from '@/components/offer/theme'
import { colors } from '@/constants/colors'
import { floatingUp } from '@/constants/shadows'
import { spacing } from '@/constants/spacing'
import { useIsPremium } from '@/hooks/useIsPremium'
import { phCapture } from '@/lib/analytics/posthog'
import { openOffer } from '@/lib/offer/openOffer'
import { haptic } from '@/lib/haptics'
import { useExhaustedStore } from '@/lib/credits/exhaustedStore'
import { runAfterModalClose } from '@/lib/navigation/afterModalClose'

/** Hors écran : assez pour cacher la feuille, quelle que soit sa hauteur. */
const HIDDEN_Y = 520
const OPEN = { duration: 280, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System }
const CLOSE = { duration: 220, easing: Easing.in(Easing.cubic), reduceMotion: ReduceMotion.System }
const DISMISS_DISTANCE = 90
const DISMISS_VELOCITY = 900
/** Sans animation native, iOS confirme la présentation (onShow) quasi tout de suite. */
const SHOW_WATCHDOG_MS = 1500

export const CreditsExhaustedModal: FC = () => {
  const insets = useSafeAreaInsets()
  const queryClient = useQueryClient()
  const open = useExhaustedStore((s) => s.open)
  const hide = useExhaustedStore((s) => s.hide)
  const premium = useIsPremium()

  // Gardée montée le temps de l'animation de fermeture.
  const [mounted, setMounted] = useState(false)
  const translateY = useSharedValue(HIDDEN_Y)
  const backdrop = useSharedValue(0)
  // iOS présente cette Modal depuis le contrôleur racine : si une autre fenêtre
  // est déjà ouverte (feuille Promesses, /promesses/nouvelle, /offre), UIKit
  // refuse EN SILENCE. Sans `onShow`, le store restait « ouvert » et plus aucun
  // refus de crédits ne montrait la feuille jusqu'au redémarrage.
  const shownRef = useRef(false)

  // Démonte si la fenêtre est toujours censée être fermée (pas de réouverture
  // entre-temps). Appelée à la fin de la fermeture, qu'elle soit allée au bout
  // ou non, et par un minuteur de secours.
  const finishClose = useCallback(() => {
    if (useExhaustedStore.getState().open) return
    setMounted(false)
    // Démontée = plus présentée : la prochaine ouverture attendra un vrai onShow.
    shownRef.current = false
  }, [])

  useEffect(() => {
    if (open) {
      setMounted(true)
      haptic.warning()
      if (!premium) phCapture('credits_exhausted_viewed')
      // La pastille crédits doit afficher 0 dès maintenant.
      void queryClient.invalidateQueries({ queryKey: ['credits'] })
      translateY.value = HIDDEN_Y
      backdrop.value = withTiming(1, OPEN)
      translateY.value = withTiming(0, OPEN)
      // Rouverte pendant sa fermeture : la Modal est restée présentée (pas de
      // nouvel onShow à attendre), pas de surveillance.
      if (Platform.OS !== 'ios' || shownRef.current) return undefined
      // Présentation refusée (pas de `onShow`) : on referme, l'écran appelant
      // garde son propre message, et la prochaine ouverture repart de zéro.
      const watchdog = setTimeout(() => {
        if (!shownRef.current && useExhaustedStore.getState().open) hide()
      }, SHOW_WATCHDOG_MS)
      return () => clearTimeout(watchdog)
    } else if (mounted) {
      backdrop.value = withTiming(0, CLOSE)
      // Démonter à la fin de la fermeture, MÊME interrompue : un doigt posé ou un
      // glissé pendant les 220 ms annulait l'animation, `mounted` restait vrai et
      // la Modal transparente restait au-dessus de toute l'app en avalant chaque
      // toucher (app « figée » jusqu'à sa fermeture).
      translateY.value = withTiming(HIDDEN_Y, CLOSE, () => {
        runOnJS(finishClose)()
      })
      const fallback = setTimeout(finishClose, 320)
      return () => clearTimeout(fallback)
    }
    return undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const choose = (choice: BilanChoice) => {
    // Déjà fermée côté store mais encore montée : on force le démontage.
    if (!useExhaustedStore.getState().open) return setMounted(false)
    if (!premium) phCapture('credits_exhausted_choice', { choice })
    hide()
    if (choice !== 'premium') return
    haptic.press()
    // /offre est un écran natif « modal » : l'ouvrir pendant la sortie de
    // cette fenêtre (220 ms) peut laisser un calque qui bloque tout (iOS).
    runAfterModalClose(() => openOffer('credits'))
  }
  const close = () => choose('close')

  // Glisser la feuille vers le bas pour la fermer.
  // Désactivé pendant la fermeture : un glissé l'aurait interrompue.
  const pan = Gesture.Pan()
    .enabled(open)
    .onUpdate((e) => {
      translateY.value = Math.max(0, e.translationY)
    })
    .onEnd((e) => {
      if (translateY.value > DISMISS_DISTANCE || e.velocityY > DISMISS_VELOCITY) {
        runOnJS(close)()
      } else {
        translateY.value = withTiming(0, OPEN)
      }
    })

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.value }] }))
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }))

  if (!mounted) return null

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}
      onShow={() => {
        shownRef.current = true
      }}
    >
      <GestureHandlerRootView style={styles.root}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={close}
            haptic="none"
            pressScale={false}
            accessibilityLabel="Fermer"
          />
        </Animated.View>

        <GestureDetector gesture={pan}>
          <Animated.View
            style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }, sheetStyle]}
            accessibilityViewIsModal
          >
            <View style={styles.handle} />

            <BilanSheet onChoice={choose} />
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: colors.scrim },
  sheet: {
    backgroundColor: PAYWALL_NIGHT,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    ...floatingUp,
  },
  handle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    alignSelf: 'center',
    backgroundColor: NIGHT_LINE,
    marginBottom: spacing.lg,
  },
})
