/**
 * La note de sa routine : la réponse, en haut de l'onglet. Un trait par produit, du mieux
 * au moins bien noté : on voit d'un coup d'œil combien la tirent vers le bas. Touchée, elle
 * ouvre ce qui la fait monter ou descendre.
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { WhiteCard } from '@/components/design/WhiteCard'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { exposureChangeText, type ExposureChange } from '@/lib/routine/exposureDelta'
import { NOTE_FULL, noteColor, noteSize, noteText, type RoutineNote } from '@/lib/routine/note'

interface Props {
  note: RoutineNote
  /** Ce qui a bougé depuis son dernier changement. */
  change?: ExposureChange
  /** Sur la page de détail : comment elle se calcule. */
  how?: string
  onPress?: () => void
}

export const RoutineNoteCard: FC<Props> = ({ note, change, how, onPress }) => {
  const color = noteColor(note.score)
  const moved = change ? exposureChangeText(change) : null
  const better = change?.kind === 'up'
  return (
    <WhiteCard
      onPress={onPress}
      accessibilityLabel={`La note de ta routine : ${noteText(note.score)} sur 20, ${note.word}. ${note.line} Voir le détail`}
    >
      <View style={styles.head}>
        <Text style={styles.title}>La note de ta routine</Text>
        {onPress ? <Ionicons name="chevron-forward" size={18} color={colors.inkLight} /> : null}
      </View>
      <View style={styles.scoreLine}>
        <Text style={[styles.score, { color, fontSize: noteSize(note.score) }]}>{noteText(note.score)}</Text>
        <Text style={styles.outOf}>/20</Text>
        <Text style={[styles.word, { color }]}>{note.word}</Text>
      </View>
      <View style={styles.strokes}>
        {note.strokes.map((tone, i) => (
          <View key={i} style={[styles.stroke, { backgroundColor: colors.halfDonut[tone] }]} />
        ))}
      </View>
      <Text style={styles.line}>{note.line}</Text>
      {how ? <Text style={styles.how}>{how}</Text> : null}
      {moved ? (
        <View style={styles.moved}>
          {better ? <Ionicons name="checkmark-circle" size={18} color={colors.success} /> : null}
          <Text style={[styles.movedText, better && styles.better]}>{better ? `${moved}. Bien joué !` : moved}</Text>
        </View>
      ) : null}
    </WhiteCard>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  title: { ...typography.smallMedium, color: colors.inkMuted, flexShrink: 1 },
  scoreLine: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  score: { fontFamily: fontFamilies.bold, lineHeight: 48, letterSpacing: -1 },
  // Collé à la note : « 11,1/20 » (Brian, 01/01/2027).
  outOf: { fontFamily: fontFamilies.bold, fontSize: NOTE_FULL, lineHeight: 48, letterSpacing: -1, color: noteColor(20), marginLeft: -4 },
  // Le mot va au bout de la ligne, à droite (Brian, 01/01/2027).
  word: { fontFamily: fontFamilies.bold, fontSize: 20, lineHeight: 26, marginLeft: 'auto' },
  // Un vide fixe entre deux traits : deux produits ou vingt, chacun garde le sien.
  strokes: { flexDirection: 'row', gap: 4, marginTop: spacing.md },
  stroke: { flex: 1, height: 10 },
  line: { ...typography.small, color: colors.ink, marginTop: spacing.md },
  how: { ...typography.small, color: colors.inkMuted, marginTop: spacing.xs },
  moved: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.sm },
  movedText: { ...typography.small, color: colors.inkMuted, flexShrink: 1 },
  better: { fontFamily: fontFamilies.semiBold, color: colors.rating.vert.text },
})
