/**
 * Toast — notification éphémère bas d'écran. Store zustand module-level pour
 * pouvoir l'appeler depuis n'importe où (mutations, catch) via `showToast()`,
 * sans context. `<ToastHost/>` est monté une fois dans `_layout`.
 *
 * Il se pose au-dessus de la barre d'onglets, jamais dessus. Réussi : une coche.
 */

import { useEffect, useRef, type FC } from 'react'
import { Animated, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { create } from 'zustand'
import { Ionicons } from '@expo/vector-icons'

import { TAB_BAR_HEIGHT } from '@/components/navigation/BottomTabBar'
import { colors } from '@/constants/colors'
import { floating } from '@/constants/shadows'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'

type ToastType = 'error' | 'success' | 'info'

interface ToastState {
  message: string | null
  type: ToastType
  seq: number
  show: (message: string, type?: ToastType) => void
  hide: () => void
}

const useToastStore = create<ToastState>((set) => ({
  message: null,
  type: 'info',
  seq: 0,
  show: (message, type = 'info') => set((s) => ({ message, type, seq: s.seq + 1 })),
  hide: () => set({ message: null }),
}))

/** Affiche un toast depuis n'importe où (hooks, mutations, catch). */
export function showToast(message: string, type: ToastType = 'info'): void {
  useToastStore.getState().show(message, type)
}

const DURATION_MS = 3200

export const ToastHost: FC = () => {
  const message = useToastStore((s) => s.message)
  const type = useToastStore((s) => s.type)
  const seq = useToastStore((s) => s.seq)
  const hide = useToastStore((s) => s.hide)
  const insets = useSafeAreaInsets()
  const opacity = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (!message) return
    Animated.timing(opacity, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start()
    const t = setTimeout(() => {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 220,
        useNativeDriver: true,
      }).start(() => hide())
    }, DURATION_MS)
    return () => clearTimeout(t)
  }, [seq, message, opacity, hide])

  if (!message) return null

  const bg =
    type === 'error'
      ? colors.roseDeep
      : type === 'success'
        ? colors.successDeep
        : colors.ink

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.wrap, { bottom: insets.bottom + TAB_BAR_HEIGHT + spacing.md, opacity }]}
      accessibilityLiveRegion="polite"
    >
      <View style={[styles.toast, { backgroundColor: bg }]}>
        {type === 'success' ? <Ionicons name="checkmark-circle" size={20} color={colors.surface} /> : null}
        <Text style={styles.text} numberOfLines={3}>
          {message}
        </Text>
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: spacing.base,
    right: spacing.base,
    alignItems: 'center',
    zIndex: 9999,
  },
  toast: {
    maxWidth: 480,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.xl,
    ...floating,
  },
  text: {
    ...typography.smallSemiBold,
    flexShrink: 1,
    color: colors.surface,
  },
})
