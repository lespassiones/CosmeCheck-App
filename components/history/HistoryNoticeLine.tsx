/**
 * HistoryNoticeLine : la phrase de l'historique (« 12 produits, 4 mal notés » et sa
 * période), ou ce qui se passe pendant que les scans arrivent, ou de quoi les
 * relancer.
 */
import type { FC } from 'react'
import { ActivityIndicator, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'

import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import type { HistoryNotice } from '@/lib/history/historyView'

interface Props {
  notice: HistoryNotice
  onRetry: () => void
  style?: StyleProp<ViewStyle>
}

export const HistoryNoticeLine: FC<Props> = ({ notice, onRetry, style }) => (
  <View style={[styles.row, style]} accessibilityLiveRegion="polite">
    {notice.kind === 'busy' ? <ActivityIndicator size="small" color={colors.rose} /> : null}
    <View style={styles.texts}>
      <Text style={notice.kind === 'info' ? styles.info : styles.text}>{notice.text}</Text>
      {notice.since ? <Text style={styles.since}>{notice.since}</Text> : null}
    </View>
    {notice.kind === 'failed' ? (
      <Pressable onPress={onRetry} hitSlop={10} accessibilityRole="button">
        <Text style={styles.retry}>Réessayer</Text>
      </Pressable>
    ) : null}
  </View>
)

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: spacing.sm,
    flexShrink: 1,
  },
  texts: { flexShrink: 1 },
  info: { ...typography.smallSemiBold, color: colors.ink },
  text: { ...typography.small, color: colors.inkMuted },
  since: { ...typography.xs, color: colors.inkMuted },
  retry: { ...typography.smallSemiBold, color: colors.roseDeep },
})
