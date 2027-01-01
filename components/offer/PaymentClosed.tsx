/**
 * La fenêtre du magasin vient d'être refermée sans payer (6 fois sur 8 en
 * décembre). On ne disait rien. Pas d'alerte : elle garde ce qu'elle a, et la
 * formule au mois est à un geste.
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { SOFT_ON_NIGHT } from '@/components/offer/theme'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { fadeUp } from '@/components/onboarding/flow/motion'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { PAYMENT_CLOSED } from '@/lib/offer/words'

export const PaymentClosed: FC<{
  /** La formule au mois n'a pas encore été essayée. */
  monthlyLeft: boolean
  onPlans: () => void
  onFree: () => void
}> = ({ monthlyLeft, onPlans, onFree }) => (
  <Animated.View entering={fadeUp(0, 12, 320)} accessibilityLiveRegion="polite">
    <Text style={styles.title}>{PAYMENT_CLOSED.title}</Text>
    <Text style={styles.text}>{PAYMENT_CLOSED.text}</Text>
    <View style={styles.actions}>
      <PrimaryButton label={monthlyLeft ? PAYMENT_CLOSED.monthly : PAYMENT_CLOSED.again} onPress={onPlans} />
      <Pressable onPress={onFree} haptic="secondary" hitSlop={8} accessibilityRole="button" style={styles.free}>
        <Text style={styles.freeText}>{PAYMENT_CLOSED.free}</Text>
      </Pressable>
    </View>
  </Animated.View>
)

const styles = StyleSheet.create({
  title: { fontFamily: fontFamilies.bold, fontSize: 21, lineHeight: 27, color: colors.surface, textAlign: 'center' },
  text: {
    fontFamily: fontFamilies.regular,
    fontSize: 15.5,
    lineHeight: 22,
    color: SOFT_ON_NIGHT,
    textAlign: 'center',
    marginTop: 4,
  },
  actions: { marginTop: 16 },
  free: { alignSelf: 'center', paddingVertical: 14, paddingHorizontal: 20 },
  freeText: { fontFamily: fontFamilies.semiBold, fontSize: 16, color: colors.surface },
})
