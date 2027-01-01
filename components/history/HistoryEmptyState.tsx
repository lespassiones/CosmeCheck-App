/**
 * HistoryEmptyState : liste sans ligne (rien scanné, rien trouvé, pas de réseau),
 * avec toujours une chose à faire.
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'

interface Props {
  icon: keyof typeof Ionicons.glyphMap
  title: string
  text: string
  action: string
  onAction: () => void
  /** Bouton plein (action phare) au lieu d'un lien. */
  primary?: boolean
}

export const HistoryEmptyState: FC<Props> = ({ icon, title, text, action, onAction, primary = false }) => (
  <View style={styles.wrap}>
    <Ionicons name={icon} size={42} color={colors.inkLight} />
    <Text style={styles.title}>{title}</Text>
    <Text style={styles.text}>{text}</Text>
    <Pressable
      onPress={onAction}
      haptic={primary ? 'primary' : 'secondary'}
      hitSlop={8}
      style={primary ? styles.button : styles.link}
      accessibilityRole="button"
    >
      <Text style={primary ? styles.buttonText : styles.linkText}>{action}</Text>
    </Pressable>
  </View>
)

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  title: { ...typography.h4, color: colors.ink, marginTop: spacing.sm, textAlign: 'center' },
  text: { ...typography.small, color: colors.inkMuted, textAlign: 'center' },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { ...typography.smallSemiBold, color: colors.roseDeep },
  button: {
    minHeight: 48,
    justifyContent: 'center',
    marginTop: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    backgroundColor: colors.rose,
  },
  buttonText: { ...typography.button, color: colors.surface, textAlign: 'center' },
})
