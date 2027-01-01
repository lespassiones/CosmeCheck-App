/**
 * Le titre d'un bloc, posé sur le papier, et à sa droite la seule chose qu'on peut y
 * faire, en un mot : « Tout voir », « Ajouter ». Le mot a une vraie zone de 44 points.
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'

interface Props {
  title: string
  action?: string
  icon?: keyof typeof Ionicons.glyphMap
  onAction?: () => void
}

export const SectionHead: FC<Props> = ({ title, action, icon, onAction }) => (
  <View style={styles.head}>
    <Text style={styles.title} accessibilityRole="header">
      {title}
    </Text>
    {action && onAction ? (
      <Pressable onPress={onAction} style={styles.action} accessibilityRole="button" accessibilityLabel={`${action} : ${title}`}>
        {icon ? <Ionicons name={icon} size={18} color={colors.roseDeep} /> : null}
        <Text style={styles.actionText}>{action}</Text>
      </Pressable>
    ) : null}
  </View>
)

const styles = StyleSheet.create({
  head: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.xs,
    paddingLeft: spacing.xs,
  },
  title: { ...typography.cardTitle, color: colors.ink, flexShrink: 1 },
  action: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: spacing.xs },
  actionText: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.roseDeep },
})
