/**
 * Le haut de toutes les pages ouvertes depuis un onglet : « Retour » à gauche, toujours
 * au même endroit et toujours écrit, puis le nom de la page en grand.
 *
 * `inline` : le nom reste sur la ligne du bouton, pour les pages qui ont besoin de toute
 * la hauteur (la discussion avec Perle, la fiche, la comparaison).
 */
import type { FC, ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'

export const BackPill: FC<{ onPress: () => void }> = ({ onPress }) => (
  <Pressable
    onPress={onPress}
    hitSlop={8}
    style={styles.pill}
    accessibilityRole="button"
    accessibilityLabel="Retour"
  >
    <Ionicons name="chevron-back" size={18} color={colors.ink} />
    <Text style={styles.pillText}>Retour</Text>
  </Pressable>
)

/** Un geste rangé en haut à droite : son dessin, et son mot dessous. */
export const TopAction: FC<{
  icon: keyof typeof Ionicons.glyphMap
  label: string
  /** Le nom complet, quand le mot seul ne suffit pas. */
  accessibilityLabel?: string
  onPress: () => void
  disabled?: boolean
}> = ({ icon, label, accessibilityLabel = label, onPress, disabled = false }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    style={[styles.action, disabled && styles.actionOff]}
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel}
    accessibilityState={{ disabled }}
  >
    <Ionicons name={icon} size={20} color={colors.ink} />
    <Text style={styles.actionText}>{label}</Text>
  </Pressable>
)

interface Props {
  onBack: () => void
  title?: string
  /** Une phrase courte sous le nom de la page. */
  subtitle?: string
  /** À droite, sur la ligne du bouton. */
  right?: ReactNode
  inline?: boolean
  /** Sur la ligne du bouton, un titre qui choisit sa forme courte (`OneLineTitle`). */
  heading?: ReactNode
}

export const PageTop: FC<Props> = ({ onBack, title, subtitle, right, inline = false, heading }) => (
  <View style={styles.wrap}>
    <View style={styles.row}>
      <BackPill onPress={onBack} />
      {heading ? (
        <View style={styles.fill}>{heading}</View>
      ) : inline && title ? (
        <Text style={styles.inlineTitle} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
      ) : (
        <View style={styles.fill} />
      )}
      {right}
    </View>
    {!inline && title ? (
      <Text style={styles.title} numberOfLines={2} accessibilityRole="header">
        {title}
      </Text>
    ) : null}
    {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
  </View>
)

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.base, paddingTop: spacing.sm, paddingBottom: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44 },
  fill: { flex: 1 },
  pill: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 12,
    paddingRight: 18,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillText: { ...typography.smallSemiBold, fontSize: 14, color: colors.ink },
  action: { minWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 2 },
  actionOff: { opacity: 0.35 },
  actionText: { ...typography.caption, fontFamily: fontFamilies.medium, color: colors.ink },
  inlineTitle: { flex: 1, minWidth: 0, fontFamily: fontFamilies.bold, fontSize: 17, lineHeight: 23, color: colors.ink },
  title: { ...typography.h2, color: colors.ink, marginTop: spacing.base },
  subtitle: { ...typography.small, color: colors.inkMuted, marginTop: 4 },
})
