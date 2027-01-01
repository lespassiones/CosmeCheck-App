/**
 * « Pourquoi 39 % ? » : des points rouges et verts, une phrase courte par point (Brian,
 * 01/01/2027). Les phrases sont faites par `lib/analysis/whyScore.ts`, d'après le vrai calcul.
 *
 * Les noms de l'étiquette ne sont pas sur les lignes : un seul toucher les montre tous.
 */
import { useState, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { WhiteCard } from '@/components/design/WhiteCard'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import type { WhyReason, WhyScore } from '@/lib/analysis/whyScore'
import { noOrphan } from '@/lib/utils/unbroken'

const Reason: FC<{ reason: WhyReason; apart: boolean; named: boolean }> = ({ reason, apart, named }) => {
  const { good, text, names } = reason
  const said = named && names.length > 0 ? `Sur l'étiquette : ${names.join(', ')}` : null
  return (
    <View
      style={[styles.row, apart && styles.apart]}
      accessible
      accessibilityLabel={`${good ? 'Fait monter' : 'Fait baisser'} ton score : ${text}${said ? `. ${said}` : ''}`}
    >
      <View style={[styles.dot, { backgroundColor: good ? colors.rating.vert.DEFAULT : colors.rating.rouge.DEFAULT }]} />
      <View style={styles.words}>
        <Text style={styles.text}>{noOrphan(text)}</Text>
        {said ? <Text style={styles.names}>{said}</Text> : null}
      </View>
    </View>
  )
}

export const WhyScoreCard: FC<{ why: WhyScore }> = ({ why }) => {
  const [named, setNamed] = useState(false)
  const { title, reasons, note } = why
  return (
    <WhiteCard padding={spacing.lg}>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {reasons.map((reason, i) => (
        <Reason key={reason.text} reason={reason} apart={i > 0 && reasons[i - 1].good !== reason.good} named={named} />
      ))}
      {note ? <Text style={styles.note}>{note}</Text> : null}
      {reasons.some((r) => r.names.length > 0) ? (
        <Pressable
          onPress={() => setNamed((v) => !v)}
          hitSlop={{ top: 12, bottom: 14, left: 12, right: 12 }}
          accessibilityRole="button"
          accessibilityState={{ expanded: named }}
          style={styles.more}
        >
          <Text style={styles.moreText}>{named ? 'Masquer les noms' : "Voir les noms sur l'étiquette"}</Text>
        </Pressable>
      ) : null}
    </WhiteCard>
  )
}

const DOT = 11

const styles = StyleSheet.create({
  title: { ...typography.cardTitle, color: colors.ink, marginBottom: spacing.xs },
  row: { flexDirection: 'row', gap: spacing.md, paddingVertical: 6 },
  // Ce qui le fait baisser d'un côté, ce qui le fait monter de l'autre.
  apart: { marginTop: spacing.sm },
  // En face de la première ligne du texte.
  dot: { width: DOT, height: DOT, borderRadius: DOT, marginTop: (22 - DOT) / 2 },
  words: { flex: 1, minWidth: 0 },
  text: { fontFamily: fontFamilies.medium, fontSize: 15.5, lineHeight: 22, color: colors.ink },
  names: { ...typography.xs, color: colors.inkMuted, marginTop: 1 },
  note: { ...typography.small, color: colors.inkMuted, marginTop: spacing.sm },
  more: { alignSelf: 'flex-start', marginTop: spacing.md },
  moreText: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.roseDeep },
})
