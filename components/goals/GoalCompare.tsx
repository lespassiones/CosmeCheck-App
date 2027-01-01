/**
 * « Compare-les » : une carte par usage, la première ouverte. Trois colonnes, le sien
 * d'abord quand elle en a un, et une ligne par objectif.
 */
import { useState, type FC, type ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { NoteStars } from '@/components/analysis/NoteStars'
import { SectionHead } from '@/components/design/SectionHead'
import { WhiteCard } from '@/components/design/WhiteCard'
import { comparePage, placesFor } from '@/components/goals/pages'
import { GoalPhoto, Tick } from '@/components/goals/parts'
import { saidLevel, saidMine, saidTile, saidYes } from '@/components/goals/spoken'
import { starsLabel } from '@/components/history/HistoryStars'
import { ClosedName } from '@/components/offer/BetterRow'
import { scoreColor } from '@/components/offer/ProductTile'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { useProductImage } from '@/hooks/useProductImage'
import type { GoalGroupView, GoalMine, GoalTile, Levels } from '@/lib/goals/contract'
import { GOALS } from '@/lib/goals/words'
import { scoreText } from '@/lib/offer/words'

interface Gestures {
  onOpen: (tile: GoalTile) => void
  onMine: (mine: GoalMine) => void
  onClosed: () => void
}

/** Le haut d'une colonne : ce qu'on touche. */
const Top: FC<{ kind: string; photo: ReactNode; name: ReactNode; score: number; label: string; onPress: () => void }> = ({ kind, photo, name, score, label, onPress }) => (
  <Pressable style={[styles.cell, styles.top]} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
    <Text style={styles.kind}>{kind}</Text>
    {photo}
    <View style={styles.names}>{name}</View>
    <Text style={[styles.score, { color: scoreColor(score) }]}>{scoreText(score, true)}</Text>
  </Pressable>
)

const Name: FC<{ brand: string | null; name: string | null }> = ({ brand, name }) => (
  <Text style={styles.name} numberOfLines={2}>{[brand, name].filter(Boolean).join(' ')}</Text>
)

const MineTop: FC<{ mine: GoalMine; onPress: () => void }> = ({ mine, onPress }) => {
  const photo = useProductImage(mine.analysisId, mine.ean, mine.fallbackImage)
  return (
    <Top
      kind={GOALS.mine}
      photo={<GoalPhoto imageUrl={photo} />}
      name={<Name brand={mine.brand} name={mine.name} />}
      score={mine.score}
      label={saidMine(mine)}
      onPress={onPress}
    />
  )
}

/** Une colonne, vue par les lignes du tableau. */
interface Column {
  key: string
  said: string
  levels: Levels
  note: number | null
  clean: boolean
}

const Row: FC<{ label: string; columns: readonly Column[]; empty: number; cell: (c: Column) => ReactNode; said: (c: Column) => string }> = ({ label, columns, empty, cell, said }) => (
  <View style={styles.row} accessible accessibilityLabel={`${label}. ${columns.map((c) => `${c.said} : ${said(c)}`).join('. ')}`}>
    <Text style={styles.rowLabel}>{label}</Text>
    <View style={styles.cells}>
      {columns.map((c) => (
        <View key={c.key} style={styles.cell}>{cell(c)}</View>
      ))}
      <Places count={empty} />
    </View>
  </View>
)

/** La place d'un produit qui manque sur la dernière page : les autres ne bougent pas. */
const Places: FC<{ count: number }> = ({ count }) => (
  <>
    {Array.from({ length: count }, (_, i) => (
      <View key={i} style={styles.cell} />
    ))}
  </>
)

const Table: FC<Gestures & { group: GoalGroupView }> = ({ group: { mine, picks, rows, without }, onOpen, onMine, onClosed }) => {
  const [page, setPage] = useState(0)
  const { shown, next } = comparePage(picks, mine !== null, page)
  const empty = placesFor(picks.length, mine !== null) - shown.length
  const columns: Column[] = [
    ...(mine ? [{ key: 'mine', said: GOALS.mine, levels: mine.levels, note: mine.note, clean: !mine.avoided }] : []),
    ...shown.map((t) => ({ key: t.ean, said: saidTile(t), levels: t.levels, note: t.note, clean: true })),
  ]
  const paged = picks.length > placesFor(picks.length, mine !== null)
  return (
    <View style={styles.table}>
      <View style={styles.cells}>
        {mine ? <MineTop mine={mine} onPress={() => onMine(mine)} /> : null}
        {shown.map((t, i) => (
          <Top
            key={t.ean}
            kind={t.kind}
            photo={<GoalPhoto imageUrl={t.imageUrl} closed={t.closed} />}
            name={t.closed ? <View style={styles.closedName}><ClosedName name={i} /></View> : <Name brand={t.brand} name={t.name} />}
            score={t.score}
            label={saidTile(t)}
            onPress={() => (t.closed ? onClosed() : onOpen(t))}
          />
        ))}
        <Places count={empty} />
      </View>
      {rows.map((r) => (
        <Row key={r.key} label={r.label} columns={columns} empty={empty} cell={(c) => <Tick level={c.levels[r.key]} />} said={(c) => saidLevel(c.levels[r.key])} />
      ))}
      {without ? (
        <Row
          label={without}
          columns={columns}
          empty={empty}
          cell={(c) => (c.clean ? <Tick level={1} /> : <Ionicons name="close" size={22} color={colors.rating.rouge.DEFAULT} />)}
          said={(c) => saidYes(c.clean)}
        />
      ) : null}
      <Row
        label={GOALS.composition}
        columns={columns}
        empty={empty}
        cell={(c) => (c.note === null ? <Tick level={undefined} /> : <View style={styles.stars}><NoteStars note={c.note} /></View>)}
        said={(c) => starsLabel(c.note)}
      />
      {paged ? (
        <Pressable style={styles.more} onPress={() => setPage(next > 0 ? page + 1 : 0)} accessibilityRole="button">
          <Text style={styles.moreText}>{next > 0 ? GOALS.next(next) : GOALS.first}</Text>
          <Ionicons name={next > 0 ? 'chevron-forward' : 'arrow-undo'} size={18} color={colors.rating.vert.DEFAULT} />
        </Pressable>
      ) : null}
    </View>
  )
}

const Group: FC<Gestures & { group: GoalGroupView; first: boolean }> = ({ group, first, ...gestures }) => {
  const [open, setOpen] = useState(first)
  return (
    <WhiteCard padding={0}>
      <Pressable style={styles.head} onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${group.title}, ${group.count}`}>
        <View style={styles.headTexts}>
          <Text style={styles.title}>{group.title}</Text>
          <Text style={styles.count}>{group.count}</Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={22} color={colors.rating.vert.DEFAULT} />
      </Pressable>
      {open ? <Table group={group} {...gestures} /> : null}
    </WhiteCard>
  )
}

export const GoalCompare: FC<Gestures & { groups: readonly GoalGroupView[] }> = ({ groups, ...gestures }) => (
  <View>
    <SectionHead title={GOALS.compare} />
    <View style={styles.groups}>
      {groups.map((g, i) => (
        <View key={g.use}>
          <Group group={g} first={i === 0} {...gestures} />
          {i === 0 ? <Text style={styles.legend}>{GOALS.legend}</Text> : null}
        </View>
      ))}
    </View>
  </View>
)

const styles = StyleSheet.create({
  groups: { gap: spacing.md },
  head: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.base, paddingVertical: spacing.md },
  headTexts: { flex: 1, minWidth: 0 },
  title: { ...typography.bodySemiBold, color: colors.ink },
  count: { ...typography.xs, color: colors.inkMuted },
  table: { paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  // Les mêmes cases sur toutes les lignes : les colonnes tombent l'une sous l'autre.
  cells: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm },
  cell: { flex: 1, minWidth: 0, maxWidth: 116, alignItems: 'center' },
  top: { paddingBottom: spacing.sm },
  kind: { ...typography.caption, color: colors.inkMuted, textAlign: 'center', marginBottom: 4 },
  // Deux lignes de nom ou sa trace floue : le % reste à la même hauteur, même en gros caractères.
  names: { flexGrow: 1, alignSelf: 'stretch', minHeight: 35, justifyContent: 'center', marginTop: 4 },
  name: { ...typography.caption, color: colors.ink, textAlign: 'center' },
  closedName: { alignItems: 'center' },
  score: { fontFamily: fontFamilies.bold, fontSize: 17, lineHeight: 22, textAlign: 'center' },
  row: { borderTopWidth: 1, borderTopColor: colors.borderMuted, paddingVertical: spacing.sm, gap: 4 },
  rowLabel: { ...typography.xs, color: colors.inkMuted, textAlign: 'center' },
  stars: { width: '100%', maxWidth: 84, minHeight: 22, justifyContent: 'center' },
  more: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  moreText: { ...typography.smallSemiBold, color: colors.roseDeep, flexShrink: 1, textAlign: 'center' },
  legend: { ...typography.xs, color: colors.inkMuted, textAlign: 'center', marginTop: spacing.sm, paddingHorizontal: spacing.xs },
})
