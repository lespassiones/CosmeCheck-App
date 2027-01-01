/**
 * Le questionnaire du jour : dix questions, une à la fois. On répond, on lit pourquoi, on
 * passe à la suivante ; au bout, son résultat, l'astuce du jour, et recommencer.
 *
 * Entier et comme avant (Brian, 01/01/2027) : tout en bas de l'accueil, et sur la page
 * ouverte par la notification (`/quiz/[id]`), avec la même progression.
 */
import { useEffect, useRef, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { QuietButton } from '@/components/design/QuietButton'
import { WhiteCard } from '@/components/design/WhiteCard'
import { PickQuestion } from '@/components/home/PickQuestion'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { useDailyPicks } from '@/hooks/useDailyPicks'
import { quizResult } from '@/lib/dailyPicks/select'
import { tipOfDay } from '@/lib/tips'

/** `onReveal` : la réponse vient d'apparaître, la page peut la montrer en entier. */
export const DailyPicksCard: FC<{ onReveal?: () => void }> = ({ onReveal }) => {
  const { isLoading, item, picked, rank, answered, good, total, answer, next, restart } = useDailyPicks()
  const reveal = useRef(onReveal)
  reveal.current = onReveal
  useEffect(() => {
    if (picked === null) return
    const t = setTimeout(() => reveal.current?.(), 80)
    return () => clearTimeout(t)
  }, [picked])

  if (isLoading) return <WhiteCard style={styles.waiting}>{null}</WhiteCard>
  if (!item) {
    const { tone, words } = quizResult(good, total)
    return (
      <WhiteCard padding={spacing.base}>
        <View style={styles.doneHead}>
          <Ionicons name="checkmark-circle" size={24} color={colors.success} />
          <Text style={styles.title} accessibilityRole="header">
            C&apos;est tout pour aujourd&apos;hui !
          </Text>
        </View>
        <Text style={styles.result}>
          <Text style={{ color: colors.rating[tone].text }}>{`${good} sur ${total}`}</Text>
          {`. ${words}`}
        </Text>
        <Text style={styles.text}>10 nouvelles questions t&apos;attendent demain.</Text>
        <View style={styles.tip}>
          <Text style={styles.tipTitle}>L&apos;astuce du jour</Text>
          <Text style={styles.text}>{tipOfDay()}</Text>
        </View>
        <QuietButton label="Recommencer la série du jour" onPress={restart} style={styles.button} />
      </WhiteCard>
    )
  }
  return (
    <WhiteCard padding={spacing.base}>
      <View style={styles.head}>
        <Text style={styles.title} accessibilityRole="header">
          {item.kind === 'myth' ? 'Vrai ou faux ?' : 'Quiz du jour'}
        </Text>
        <Text style={styles.count} accessibilityLabel={`Question ${rank} sur ${total}`}>{`${rank} sur ${total}`}</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${(answered / total) * 100}%` }]} />
      </View>
      <PickQuestion
        item={item}
        picked={picked}
        onPick={answer}
        action={{ label: rank < total ? 'Suivant' : 'Voir mon résultat', onPress: next }}
      />
    </WhiteCard>
  )
}

const styles = StyleSheet.create({
  // Une question sur deux lignes et ses trois réponses.
  waiting: { height: 322 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  title: { ...typography.cardTitle, color: colors.ink, flexShrink: 1 },
  count: { ...typography.xsMedium, color: colors.inkMuted, fontVariant: ['tabular-nums'] },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.track, overflow: 'hidden', marginTop: spacing.md, marginBottom: spacing.base },
  fill: { height: '100%', borderRadius: 2, backgroundColor: colors.rose },
  // La fin : une coche, son résultat, et de quoi repartir content.
  doneHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 6 },
  result: { fontFamily: fontFamilies.semiBold, fontSize: 17, lineHeight: 24, color: colors.ink },
  text: { ...typography.small, color: colors.ink },
  tip: { marginTop: spacing.base, paddingTop: spacing.base, borderTopWidth: 1, borderTopColor: colors.borderMuted },
  tipTitle: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 21, color: colors.ink, marginBottom: 2 },
  button: { marginTop: spacing.base },
})
