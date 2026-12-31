/**
 * UnknownCodesRow : « 3 produits pas encore dans notre base », repliée.
 *
 * Une ligne par journée, discrète : beaucoup de ces codes sont des lectures
 * fausses de la caméra, pas de vrais produits. Dépliée, elle montre chaque code et
 * propose d'envoyer les deux photos (`ContributeProductSheet`).
 */
import { memo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'

import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import type { ScannedCode } from '@/lib/history/scanPages'
import { unknownLabel } from '@/lib/history/timeline'

interface Props {
  day: number
  codes: ScannedCode[]
  open: boolean
  onToggle: (day: number) => void
  onSendPhotos: (code: string) => void
}

export const UnknownCodesRow = memo(function UnknownCodesRow({
  day,
  codes,
  open,
  onToggle,
  onSendPhotos,
}: Props) {
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => onToggle(day)}
        haptic="selection"
        style={styles.toggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Text style={styles.label}>{unknownLabel(codes.length)}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.inkMuted} />
      </Pressable>

      {open ? (
        <Animated.View
          entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)}
          style={styles.codes}
        >
          {codes.map(({ code, raw }) => (
            <View key={code} style={styles.codeRow}>
              <Text style={styles.code} numberOfLines={1}>
                {raw}
              </Text>
              <Pressable
                onPress={() => onSendPhotos(raw)}
                style={styles.send}
                hitSlop={{ left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel={`Envoyer 2 photos du produit ${raw}`}
              >
                <Text style={styles.sendText}>Envoyer 2 photos</Text>
              </Pressable>
            </View>
          ))}
        </Animated.View>
      ) : null}
    </View>
  )
})

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.md },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 40,
    paddingHorizontal: spacing.sm,
  },
  label: { ...typography.xs, color: colors.inkMuted, flexShrink: 1 },
  codes: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  code: { ...typography.xs, color: colors.ink, fontVariant: ['tabular-nums'], flexShrink: 1 },
  send: { minHeight: 44, justifyContent: 'center' },
  sendText: { ...typography.xsSemiBold, color: colors.rose },
})
