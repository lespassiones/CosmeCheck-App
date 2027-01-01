/**
 * Une question du jour : l'énoncé, les réponses, puis l'explication. Trois réponses
 * courtes (Vrai, Faux, Ça dépend) tiennent sur une ligne ; sinon, une par ligne.
 *
 * Partagée par le questionnaire (`DailyPicksCard`) et la page de la notification (`/quiz/[id]`).
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'

import { QuietButton } from '@/components/design/QuietButton'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { answerLabel, revealText, type DailyPickItem } from '@/lib/dailyPicks/select'

interface Props {
  item: DailyPickItem
  /** Réponse choisie, `null` tant que la personne n'a pas répondu. */
  picked: number | null
  onPick: (index: number) => void
  /** Bouton sous l'explication. */
  action?: { label: string; onPress: () => void }
}

/** Au-delà, trois réponses ne tiennent plus côte à côte sur un petit téléphone. */
const SHORT = 10

export const PickQuestion: FC<Props> = ({ item, picked, onPick, action }) => {
  const answered = picked !== null
  const right = picked === item.correct_index
  const inLine = item.options.length <= 3 && item.options.every((o) => answerLabel(o).length <= SHORT)
  return (
    <>
      <Text style={styles.question}>{item.question}</Text>
      <View style={inLine ? styles.line : styles.list}>
        {item.options.map((option, i) => {
          const good = answered && i === item.correct_index
          const wrong = answered && !good && i === picked
          return (
            <Pressable
              key={option}
              disabled={answered}
              onPress={() => onPick(i)}
              haptic="selection"
              style={[styles.option, inLine ? styles.short : styles.long, good && styles.good, wrong && styles.wrong]}
              accessibilityRole="button"
              accessibilityLabel={good ? `${answerLabel(option)}, bonne réponse` : answerLabel(option)}
              accessibilityState={{ selected: i === picked, disabled: answered }}
            >
              <Text
                // Côte à côte, un mot ne se coupe pas : il rétrécit un peu.
                numberOfLines={inLine ? 1 : undefined}
                adjustsFontSizeToFit={inLine}
                minimumFontScale={0.7}
                style={[
                  styles.optionText,
                  answered && styles.out,
                  good && styles.goodText,
                  wrong && styles.wrongText,
                ]}
              >
                {answerLabel(option)}
              </Text>
            </Pressable>
          )
        })}
      </View>

      {answered ? (
        <Animated.View entering={FadeIn.duration(220).reduceMotion(ReduceMotion.System)} accessibilityLiveRegion="polite">
          <View style={styles.verdict}>
            <Ionicons
              name={right ? 'checkmark-circle' : 'close-circle'}
              size={22}
              color={right ? colors.rating.vert.DEFAULT : colors.rating.rouge.DEFAULT}
            />
            <Text style={styles.verdictText}>{right ? 'Bien vu !' : 'Pas cette fois.'}</Text>
          </View>
          <Text style={styles.reveal}>{revealText(item.reveal)}</Text>
          {action ? <QuietButton label={action.label} after="arrow-forward" onPress={action.onPress} style={styles.next} /> : null}
        </Animated.View>
      ) : null}
    </>
  )
}

const styles = StyleSheet.create({
  question: { fontFamily: fontFamilies.semiBold, fontSize: 17, lineHeight: 24, color: colors.ink },
  line: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.base },
  list: { gap: spacing.sm, marginTop: spacing.base },
  option: {
    minHeight: 48,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.gray200,
    backgroundColor: colors.surface,
  },
  short: { flex: 1, alignItems: 'center', borderRadius: radius.full, paddingHorizontal: 4 },
  long: { borderRadius: radius.lg, paddingHorizontal: spacing.base, paddingVertical: spacing.md },
  good: { backgroundColor: colors.rating.vert.bg, borderColor: colors.rating.vert.DEFAULT },
  wrong: { backgroundColor: colors.rating.rouge.bg, borderColor: colors.rating.rouge.DEFAULT },
  optionText: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.ink },
  out: { color: colors.inkLight },
  goodText: { color: colors.rating.vert.text },
  wrongText: { color: colors.rating.rouge.text },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.base },
  verdictText: { fontFamily: fontFamilies.bold, fontSize: 16, lineHeight: 22, color: colors.ink },
  reveal: { ...typography.small, color: colors.ink, marginTop: 4 },
  next: { marginTop: spacing.base },
})
