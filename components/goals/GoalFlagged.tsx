/** Ils cochent beaucoup, mais pas pour elle. Toujours en clair, même en gratuit, avec la raison. */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { LINE_PHOTO, LinePhoto } from '@/components/design/LinePhoto'
import { SectionHead } from '@/components/design/SectionHead'
import { WhiteCard } from '@/components/design/WhiteCard'
import { scoreColor } from '@/components/offer/ProductTile'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import type { GoalFlagged as Flagged } from '@/lib/goals/contract'
import { scoreText } from '@/lib/offer/words'

export const GoalFlagged: FC<{ title: string; items: readonly Flagged[]; onOpen: (item: Flagged) => void }> = ({ title, items, onOpen }) => (
  <View>
    <SectionHead title={title} />
    <WhiteCard padding={0} style={styles.card}>
      {items.map((p, i) => {
        const score = p.score === null ? null : scoreText(p.score, true)
        return (
          <Pressable
            key={p.ean}
            style={[styles.line, i > 0 && styles.divided]}
            onPress={() => onOpen(p)}
            accessibilityRole="button"
            accessibilityLabel={[p.brand, p.name, score, p.said, p.why].filter(Boolean).join(', ')}
          >
            <LinePhoto imageUrl={p.imageUrl} score={null} />
            <View style={styles.texts}>
              {p.brand ? <Text style={styles.brand} numberOfLines={1}>{p.brand}</Text> : null}
              <Text style={styles.name} numberOfLines={2}>{p.name}</Text>
              <Text style={styles.said}>{p.said}</Text>
              <Text style={styles.why}>{p.why}</Text>
              {score !== null && p.score !== null ? <Text style={[styles.score, { color: scoreColor(p.score) }]}>{score}</Text> : null}
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.inkLight} />
          </Pressable>
        )
      })}
    </WhiteCard>
  </View>
)

const styles = StyleSheet.create({
  // Son titre tient sur deux lignes : un peu d'air dessous.
  card: { marginTop: spacing.xs },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 88,
    paddingLeft: LINE_PHOTO + 14,
    paddingRight: spacing.md,
    paddingVertical: 14,
  },
  divided: { borderTopWidth: 1, borderTopColor: colors.borderMuted },
  texts: { flex: 1, minWidth: 0 },
  brand: { ...typography.xsMedium, color: colors.inkMuted },
  name: { ...typography.bodySemiBold, lineHeight: 21, color: colors.ink },
  said: { ...typography.small, color: colors.inkMuted, marginTop: 4 },
  why: { ...typography.small, color: colors.rating.rouge.text },
  score: { ...typography.smallSemiBold, marginTop: 2 },
})
