/**
 * Les deux morceaux communs à toutes les feuilles : en haut, leur nom et la croix qui les
 * ferme ; à la fin, la coche verte et un mot de merci.
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { PopIn, PrimaryButton } from '@/components/onboarding/flow/ui'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { haptic } from '@/lib/haptics'

export const SheetTop: FC<{ title: string; onClose: () => void }> = ({ title, onClose }) => (
  <View style={styles.top}>
    <Text style={styles.title} accessibilityRole="header">
      {title}
    </Text>
    <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Fermer" style={styles.close}>
      <Ionicons name="close" size={24} color={colors.ink} />
    </Pressable>
  </View>
)

export const SheetDone: FC<{ title: string; text: string; action?: string; onClose: () => void }> = ({
  title,
  text,
  action = 'Fermer',
  onClose,
}) => (
  <View style={styles.done}>
    <PopIn onShown={haptic.success}>
      <Ionicons name="checkmark-circle" size={64} color={colors.success} />
    </PopIn>
    <Text style={styles.doneTitle} accessibilityRole="header">
      {title}
    </Text>
    <Text style={styles.doneText}>{text}</Text>
    <View style={styles.doneButton}>
      <PrimaryButton label={action} onPress={onClose} />
    </View>
  </View>
)

const styles = StyleSheet.create({
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: spacing.base,
    paddingRight: spacing.sm,
    paddingTop: spacing.sm,
  },
  title: { ...typography.h4, color: colors.ink, flex: 1 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  done: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.lg },
  doneTitle: { ...typography.h4, color: colors.ink, textAlign: 'center' },
  doneText: { ...typography.small, color: colors.inkMuted, textAlign: 'center' },
  doneButton: { alignSelf: 'stretch', marginTop: spacing.md },
})
