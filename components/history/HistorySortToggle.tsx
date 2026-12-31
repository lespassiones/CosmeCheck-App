/**
 * HistorySortToggle : « Par date » / « Par note ».
 *
 * Plus discret que le sélecteur d'onglets juste au-dessus, pour ne pas en paraître
 * un second.
 */
import { memo } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import type { HistorySort } from '@/lib/history/historyView'

const SORTS: ReadonlyArray<{ key: HistorySort; label: string }> = [
  { key: 'date', label: 'Par date' },
  { key: 'note', label: 'Par note' },
]

interface Props {
  value: HistorySort
  onChange: (sort: HistorySort) => void
}

export const HistorySortToggle = memo(function HistorySortToggle({ value, onChange }: Props) {
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Trier l'historique">
      {SORTS.map(({ key, label }) => {
        const active = key === value
        return (
          <Pressable
            key={key}
            onPress={() => onChange(key)}
            haptic="selection"
            style={[styles.chip, active && styles.chipActive]}
            hitSlop={{ top: 6, bottom: 6 }}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
          >
            <Text style={[styles.label, active && styles.labelActive]}>{label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
})

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  chip: {
    height: 32,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
  },
  chipActive: { backgroundColor: colors.gray200 },
  label: { ...typography.xsMedium, color: colors.inkMuted },
  labelActive: { ...typography.xsSemiBold, color: colors.ink },
})
