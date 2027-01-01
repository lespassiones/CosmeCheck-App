/**
 * Sous la caméra : les deux autres façons de trouver un produit, et l'analyse restée en
 * route s'il y en a une.
 *
 * Mêmes mots et mêmes dessins que l'ancienne feuille « Comment veux-tu analyser ? », qui
 * posait une question avant de laisser scanner (01/01/2027).
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { NIGHT_TILE, ROSE_ON_NIGHT, SOFT_ON_NIGHT } from '@/components/offer/theme'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'

/** Une analyse coupée en route (appli fermée, réseau perdu) : on la reprend d'un toucher. */
export interface PendingAnalysis {
  name: string | null
  onResume: () => void
  onDismiss: () => void
}

const Way: FC<{ icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }> = ({
  icon,
  label,
  onPress,
}) => (
  <Pressable onPress={onPress} style={styles.way} accessibilityRole="button" accessibilityLabel={label}>
    <Ionicons name={icon} size={20} color={colors.surface} />
    <Text style={styles.wayText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
      {label}
    </Text>
  </Pressable>
)

export const OtherWays: FC<{
  onSearch: () => void
  onPaste: () => void
  pending?: PendingAnalysis | null
}> = ({ onSearch, onPaste, pending = null }) => (
  <View style={styles.ways}>
    {pending ? (
      <View style={styles.pending}>
        <View style={styles.pendingTexts}>
          <Text style={styles.pendingLabel}>Analyse pas finie</Text>
          <Text style={styles.wayText} numberOfLines={1}>
            {pending.name?.trim() || 'Ton dernier produit'}
          </Text>
        </View>
        <Pressable onPress={pending.onResume} haptic="primary" style={styles.resume} accessibilityRole="button">
          <Text style={styles.resumeText}>Reprendre</Text>
        </Pressable>
        <Pressable
          onPress={pending.onDismiss}
          style={styles.dismiss}
          accessibilityRole="button"
          accessibilityLabel="Ne pas la reprendre"
        >
          <Ionicons name="close" size={20} color={SOFT_ON_NIGHT} />
        </Pressable>
      </View>
    ) : null}
    <Way icon="search-outline" label="Rechercher un produit" onPress={onSearch} />
    <Way icon="document-text-outline" label="Coller la composition" onPress={onPaste} />
  </View>
)

const styles = StyleSheet.create({
  ways: { gap: spacing.sm },
  way: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.base,
    borderRadius: radius.full,
    backgroundColor: NIGHT_TILE,
  },
  wayText: { ...typography.smallSemiBold, fontSize: 16, color: colors.surface, flexShrink: 1 },
  pending: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: spacing.base,
    borderRadius: radius.lg,
    backgroundColor: NIGHT_TILE,
  },
  pendingTexts: { flex: 1, minWidth: 0, paddingVertical: spacing.sm },
  pendingLabel: { ...typography.xs, color: SOFT_ON_NIGHT },
  resume: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.md },
  resumeText: { ...typography.smallSemiBold, color: ROSE_ON_NIGHT },
  dismiss: { width: 44, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
})
