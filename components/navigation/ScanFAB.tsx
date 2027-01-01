/**
 * ScanFAB : le bouton central « Scan », posé à cheval sur la barre d'onglets.
 *
 * Un rond rose plein, cerclé de blanc, le viseur et son mot dessous. C'est le seul rose
 * plein de la barre : on le trouve sans lire. Ni dégradé, ni halo (01/01/2027).
 *
 * Au toucher : une vibration, et un enfoncement court, sans rebond.
 */

import type { FC } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import * as Haptics from 'expo-haptics'

import { ScanIcon } from '@/components/navigation/NavIcons'
import { colors } from '@/constants/colors'
import { floating } from '@/constants/shadows'
import { typography } from '@/constants/typography'

interface Props {
  onPress: () => void
  focused?: boolean
}

const SIZE = 64

export const ScanFAB: FC<Props> = ({ onPress, focused = false }) => {
  const scale = useSharedValue(1)
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))
  const press = (to: number) => {
    scale.value = withTiming(to, { duration: 120, reduceMotion: ReduceMotion.System })
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Scanner un produit"
      accessibilityState={{ selected: focused }}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {})
        onPress()
      }}
      onPressIn={() => press(0.94)}
      onPressOut={() => press(1)}
      hitSlop={8}
    >
      <Animated.View style={[styles.round, animStyle]}>
        <View style={styles.face}>
          <ScanIcon size={22} color={colors.surface} />
          <Text allowFontScaling={false} style={styles.label}>
            Scan
          </Text>
        </View>
      </Animated.View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  round: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    padding: 4,
    backgroundColor: colors.surface,
    ...floating,
  },
  face: {
    flex: 1,
    borderRadius: SIZE / 2,
    backgroundColor: colors.rose,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { ...typography.tabLabelActive, color: colors.surface, lineHeight: 13 },
})
