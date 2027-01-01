/**
 * « Ses 26 ingrédients » : la bande en grand, ce qu'elle veut dire, et l'entrée de la
 * liste (01/01/2027).
 *
 * Elle remplace quatre blocs qui montraient les mêmes couleurs : le demi-anneau, ses trois
 * pourcentages, les carrés des premiers ingrédients et la carte « Liste des ingrédients ».
 * Toucher la bande ouvre la liste à cet endroit-là.
 */
import { useMemo, useState, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { Band } from '@/components/design/Band'
import { QuietButton } from '@/components/design/QuietButton'
import { WhiteCard } from '@/components/design/WhiteCard'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { bandOf } from '@/lib/analysis/band'
import { colorCounts, inOrder, inTraces, mainIngredients } from '@/lib/analysis/composition'
import { SHADES, shadeCount, traitColor } from '@/lib/analysis/colorWords'
import type { AnalyseItem } from '@/lib/analysis/types'
import { COMPOSITION } from '@/lib/offer/words'
import { inciName } from '@/lib/utils/inciName'

export const IngredientsCard: FC<{
  items: readonly AnalyseItem[]
  /** `position` : l'ingrédient touché sur la bande. */
  onOpenList: (position?: number) => void
}> = ({ items, onOpenList }) => {
  const [width, setWidth] = useState(0)
  const band = useMemo(() => bandOf(items), [items])
  const counts = useMemo(() => colorCounts(items), [items])
  const main = useMemo(() => mainIngredients(items), [items])
  const traces = useMemo(() => {
    const { traces: n, total } = inTraces(items)
    return COMPOSITION.traces(n, total)
  }, [items])
  if (items.length === 0) return null

  const bad = main.bad.length > 0 ? COMPOSITION.mainBad(main.bad.map(inciName), main.total) : null

  return (
    <WhiteCard padding={spacing.lg}>
      <Text style={styles.title} accessibilityRole="header">{COMPOSITION.title(items.length)}</Text>
      <Text style={styles.text}>{COMPOSITION.order(main.water)}</Text>

      {band ? (
        <Pressable
          onPress={(e) => {
            const at = width > 0 ? Math.floor((e.nativeEvent.locationX / width) * items.length) : 0
            onOpenList(inOrder(items)[Math.max(0, Math.min(items.length - 1, at))]?.position)
          }}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          haptic="selection"
          pressScale={false}
          style={styles.band}
          accessibilityRole="button"
          accessibilityLabel={COMPOSITION.open(items.length)}
        >
          <View pointerEvents="none">
            <Band band={band} height={30} draw={120} silent />
          </View>
        </Pressable>
      ) : null}

      <View style={styles.legend}>
        {SHADES.filter((shade) => counts[shade] > 0).map((shade) => (
          <View key={shade} style={styles.word} accessible>
            <View style={[styles.trait, { backgroundColor: traitColor(shade) }]} />
            <Text style={styles.wordText}>
              <Text style={styles.strong}>{counts[shade]}</Text> {shadeCount(shade, counts[shade])}
            </Text>
          </View>
        ))}
      </View>

      {bad ? (
        <View style={[styles.alert, main.red && styles.alertRed]}>
          <Text style={[styles.alertText, main.red && styles.alertTextRed]}>
            <Text style={styles.alertStrong}>{bad.strong}</Text>
            {bad.after}
          </Text>
        </View>
      ) : main.clean ? (
        <View style={styles.good}>
          <Ionicons name="checkmark-circle" size={20} color={colors.rating.vert.DEFAULT} />
          <Text style={[styles.text, styles.fill]}>{COMPOSITION.mainClean(main.total)}</Text>
        </View>
      ) : null}
      {traces ? <Text style={[styles.text, styles.traces]}>{traces}</Text> : null}

      <QuietButton
        label={COMPOSITION.open(items.length)}
        after="chevron-forward"
        onPress={() => onOpenList()}
        style={styles.button}
      />
    </WhiteCard>
  )
}

const styles = StyleSheet.create({
  title: { ...typography.cardTitle, color: colors.ink },
  text: { ...typography.small, color: colors.inkMuted },
  fill: { flex: 1, minWidth: 0 },
  band: { marginTop: spacing.sm, paddingVertical: spacing.sm },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.base, rowGap: spacing.sm, marginTop: spacing.xs },
  word: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  trait: { width: 5, height: 16, borderRadius: 1 },
  wordText: { ...typography.small, color: colors.ink },
  strong: { fontFamily: fontFamilies.bold },
  alert: {
    marginTop: spacing.base,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.rating.orange.bg,
  },
  alertRed: { backgroundColor: colors.rating.rouge.bg },
  alertText: { ...typography.small, color: colors.rating.orange.ink },
  alertTextRed: { color: colors.rating.rouge.ink },
  alertStrong: { fontFamily: fontFamilies.bold },
  good: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginTop: spacing.base },
  traces: { marginTop: spacing.md },
  button: { marginTop: spacing.base },
})
