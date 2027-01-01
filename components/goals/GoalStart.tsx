/** « Commence par ces 2 » : le plus petit nombre de produits qui coche le plus. Une carte chacun. */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { QuietButton } from '@/components/design/QuietButton'
import { SectionHead } from '@/components/design/SectionHead'
import { WhiteCard } from '@/components/design/WhiteCard'
import { GoalPhoto, PHOTO_MAX, Tick } from '@/components/goals/parts'
import { saidLevel, saidTile } from '@/components/goals/spoken'
import { ClosedName } from '@/components/offer/BetterRow'
import { scoreColor } from '@/components/offer/ProductTile'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import type { GoalStart as Start, GoalTile } from '@/lib/goals/contract'
import { GOALS } from '@/lib/goals/words'
import { scoreText } from '@/lib/offer/words'

interface Gestures {
  onOpen: (tile: GoalTile) => void
  onAdd: (tile: GoalTile) => void
  onClosed: () => void
  /** Un ajout est en cours : aucun autre ne part. */
  adding: boolean
  /** Ajoutés à l'instant, avant que sa routine soit relue. */
  added: ReadonlySet<string>
}

const Card: FC<Gestures & { item: Start['items'][number]; index: number }> = ({ item: { tile, ticks }, index, onOpen, onAdd, onClosed, adding, added }) => {
  const owned = tile.owned || added.has(tile.ean)
  const label = [saidTile(tile), ...ticks.map((t) => `${t.label} : ${saidLevel(t.level)}`)].join(', ')
  const face = (
    <>
      <View style={styles.face}>
        <View style={styles.photo}>
          <GoalPhoto imageUrl={tile.imageUrl} closed={tile.closed} />
        </View>
        <View style={styles.texts}>
          <Text style={styles.kind}>{tile.kind}</Text>
          {tile.closed ? (
            <View style={styles.closedName}>
              <ClosedName name={index} />
            </View>
          ) : (
            <Text style={styles.name} numberOfLines={2}>
              {tile.brand ? <Text style={styles.brand}>{`${tile.brand} `}</Text> : null}
              {tile.name}
            </Text>
          )}
          <Text style={[styles.score, { color: scoreColor(tile.score) }]}>{scoreText(tile.score, true)}</Text>
        </View>
      </View>
      <View style={styles.ticks}>
        {ticks.map((t) => (
          <View key={t.key} style={styles.tick}>
            <Tick level={t.level} />
            <Text style={styles.tickText}>{t.label}</Text>
          </View>
        ))}
      </View>
    </>
  )
  if (tile.closed) {
    return (
      <WhiteCard padding={spacing.base} onPress={onClosed} accessibilityLabel={label}>
        {face}
      </WhiteCard>
    )
  }
  return (
    <WhiteCard padding={spacing.base}>
      <View accessible accessibilityLabel={label}>{face}</View>
      <View style={styles.buttons}>
        <QuietButton style={styles.button} label={GOALS.sheet} onPress={() => onOpen(tile)} />
        {owned ? (
          <QuietButton style={styles.button} icon="checkmark" iconColor={colors.rating.vert.DEFAULT} label={GOALS.added} onPress={() => {}} disabled />
        ) : (
          <QuietButton style={[styles.button, adding && styles.off]} label={GOALS.add} onPress={() => onAdd(tile)} disabled={adding} />
        )}
      </View>
    </WhiteCard>
  )
}

export const GoalStart: FC<Gestures & { start: Start }> = ({ start, ...gestures }) => (
  <View>
    <SectionHead title={start.title} />
    <View style={styles.cards}>
      {start.items.map((item, i) => (
        <Card key={item.tile.ean} item={item} index={i} {...gestures} />
      ))}
    </View>
    {start.notes.length > 0 ? (
      <View style={styles.notes}>
        {start.notes.map((n) => (
          <Text key={n} style={styles.note}>{n}</Text>
        ))}
      </View>
    ) : null}
  </View>
)

const styles = StyleSheet.create({
  cards: { gap: spacing.md },
  face: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  photo: { width: PHOTO_MAX },
  texts: { flex: 1, minWidth: 0, alignItems: 'flex-start' },
  kind: { ...typography.xs, color: colors.inkMuted },
  name: { ...typography.small, color: colors.ink },
  // La trace est centrée dans son image : ici, elle se cale à gauche comme un vrai nom.
  closedName: { marginLeft: -9 },
  brand: { fontFamily: fontFamilies.semiBold },
  score: { ...typography.cardTitle, marginTop: 2 },
  ticks: { marginTop: spacing.md, gap: 6 },
  tick: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  tickText: { ...typography.small, color: colors.ink, flex: 1 },
  // Trop étroit, ils passent l'un sous l'autre.
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.base },
  button: { flexGrow: 1, maxWidth: '100%' },
  off: { backgroundColor: colors.gray100 },
  notes: { marginTop: spacing.md, gap: 2 },
  note: { ...typography.small, color: colors.inkMuted, textAlign: 'center' },
})
