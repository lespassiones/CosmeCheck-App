/**
 * La suite des questions du jour, sur la page ouverte par la notification
 * (`/quiz/[id]`). Même progression que « Aujourd'hui » sur l'accueil.
 */
import { useEffect, useRef, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { QuietButton } from '@/components/design/QuietButton'
import { WhiteCard } from '@/components/design/WhiteCard'
import { PickQuestion } from '@/components/home/PickQuestion'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { useDailyPicks } from '@/hooks/useDailyPicks'

/** `onReveal` : la réponse vient d'apparaître, la page peut la montrer en entier. */
export const DailyPicksCard: FC<{ onReveal?: () => void }> = ({ onReveal }) => {
  const { isLoading, item, picked, good, total, answer, next, restart } = useDailyPicks()
  const reveal = useRef(onReveal)
  reveal.current = onReveal
  useEffect(() => {
    if (picked === null) return
    const t = setTimeout(() => reveal.current?.(), 80)
    return () => clearTimeout(t)
  }, [picked])

  if (isLoading) return <WhiteCard style={styles.waiting}>{null}</WhiteCard>
  if (!item) {
    return (
      <WhiteCard padding={spacing.base}>
        <View style={styles.head}>
          <Ionicons name="checkmark-circle" size={24} color={colors.rating.vert.DEFAULT} />
          <Text style={styles.title}>C&apos;est tout pour aujourd&apos;hui</Text>
        </View>
        <Text style={styles.text}>{`${good} bonnes réponses sur ${total}. Il y en a dix nouvelles demain.`}</Text>
        <QuietButton label="Je recommence" onPress={restart} style={styles.button} />
      </WhiteCard>
    )
  }
  return (
    <WhiteCard padding={spacing.base}>
      <PickQuestion item={item} picked={picked} onPick={answer} action={{ label: 'Encore une', onPress: next }} />
    </WhiteCard>
  )
}

const styles = StyleSheet.create({
  waiting: { height: 220 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 6 },
  title: { ...typography.cardTitle, color: colors.ink, flexShrink: 1 },
  text: { ...typography.small, color: colors.ink },
  button: { marginTop: spacing.base },
})
