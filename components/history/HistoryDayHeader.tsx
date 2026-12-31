/**
 * HistoryDayHeader : « Hier » à gauche, « 12 produits » à droite.
 *
 * Le nombre n'est écrit que s'il est exact (`count` null = des scans de cette
 * journée manquent peut-être).
 */
import { memo } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { productsLabel } from '@/lib/history/timeline'

interface Props {
  label: string
  count: number | null
}

export const HistoryDayHeader = memo(function HistoryDayHeader({ label, count }: Props) {
  return (
    <View style={styles.row} accessible accessibilityRole="header">
      <Text style={styles.label}>{label}</Text>
      {count ? <Text style={styles.count}>{productsLabel(count)}</Text> : null}
    </View>
  )
})

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  label: { ...typography.bodySemiBold, color: colors.ink, flexShrink: 1 },
  count: { ...typography.xs, color: colors.inkMuted },
})
