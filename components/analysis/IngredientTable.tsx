/**
 * IngredientTable : filtres par couleur + liste numérotée des ingrédients,
 * contenu de la page « Liste des ingrédients » (/analyse/ingredients/[id]).
 *
 * Filtres : pilules blanches avec le trait de leur couleur, sur une seule rangée qui
 * glisse ; pilule active pleine foncée. Une couleur absente n'a pas de filtre. La liste est
 * la bande du produit posée debout (`ProductRow`).
 *
 * `focusPosition` (un trait touché sur la bande) : la liste s'ouvre déjà positionnée sur
 * cet ingrédient, mis en avant.
 */

import { useCallback, useMemo, useRef, useState, type FC } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'

import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { SHADE_NAMES, SHADES, traitColor, type Shade } from '@/lib/analysis/colorWords'
import { colorCounts, colorOf, isTrace } from '@/lib/analysis/composition'
import type { AnalyseItem } from '@/lib/analysis/types'
import { COMPOSITION } from '@/lib/offer/words'

import { ProductRow } from './ProductRow'

type TabKey = 'all' | Shade

interface Props {
  items: AnalyseItem[]
  /** Positions des ingrédients qui touchent une restriction de l'utilisateur. */
  restrictedPositions: Set<number>
  onIngredientPress: (slug: string) => void
  focusPosition?: number | null
  bottomInset?: number
}

export const IngredientTable: FC<Props> = ({
  items,
  restrictedPositions,
  onIngredientPress,
  focusPosition = null,
  bottomInset = 0,
}) => {
  const [filter, setFilter] = useState<TabKey>('all')

  const counts = useMemo(() => colorCounts(items), [items])
  const filteredItems = useMemo(
    () => (filter === 'all' ? items : items.filter((i) => (colorOf(i) ?? 'unknown') === filter)),
    [items, filter],
  )
  const tabs: TabKey[] = ['all', ...SHADES.filter((shade) => counts[shade] > 0)]
  const firstTrace = filteredItems.find(isTrace)

  // ── Ouverture positionnée sur un ingrédient (un trait de la bande) ─────────
  const scrollRef = useRef<ScrollView>(null)
  const tableY = useRef(0)
  const focusDone = useRef(focusPosition == null)
  const onFocusRowLayout = useCallback((y: number) => {
    if (focusDone.current) return
    focusDone.current = true
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, tableY.current + y - spacing.base), animated: false })
    })
  }, [])

  return (
    <View style={styles.root}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabsRow} contentContainerStyle={styles.tabs}>
        {tabs.map((t) => (
          <FilterChip
            key={t}
            label={t === 'all' ? 'Tous' : SHADE_NAMES[t]}
            count={t === 'all' ? items.length : counts[t]}
            active={t === filter}
            trait={t === 'all' ? null : traitColor(t)}
            onPress={() => setFilter(t)}
          />
        ))}
      </ScrollView>

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: bottomInset + spacing.xl }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={styles.table}
          onLayout={(e) => {
            tableY.current = e.nativeEvent.layout.y
          }}
        >
          {filteredItems.map((item, index) => (
            <View
              key={`${item.position}-${item.input}`}
              onLayout={
                item.position === focusPosition
                  ? (e) => onFocusRowLayout(e.nativeEvent.layout.y)
                  : undefined
              }
            >
              {item === firstTrace ? <Text style={styles.fromHere}>{COMPOSITION.fromHere}</Text> : null}
              <ProductRow
                item={item}
                first={index === 0 || item === firstTrace}
                onPress={onIngredientPress}
                isRestricted={restrictedPositions.has(item.position)}
                isHighlighted={item.position === focusPosition}
              />
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  )
}

// ── Filtre ───────────────────────────────────────────────────────────────────

const FilterChip: FC<{
  label: string
  count: number
  active: boolean
  trait: string | null
  onPress: () => void
}> = ({ label, count, active, trait, onPress }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={`${label}, ${count}`}
    accessibilityState={{ selected: active }}
    onPress={onPress}
    haptic="selection"
    style={[styles.chip, active && styles.chipActive]}
  >
    {trait ? <View style={[styles.trait, { backgroundColor: trait }]} /> : null}
    <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>{`${label} ${count}`}</Text>
  </Pressable>
)

const styles = StyleSheet.create({
  root: { flex: 1 },
  tabsRow: { flexGrow: 0, marginBottom: spacing.md },
  tabs: { gap: spacing.sm, paddingHorizontal: spacing.base },
  chip: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.gray200,
    borderRadius: radius.full,
    paddingHorizontal: 14,
  },
  chipActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  trait: { width: 5, height: 16, borderRadius: 1 },
  chipLabel: { ...typography.smallMedium, color: colors.ink },
  chipLabelActive: { ...typography.smallSemiBold, color: colors.surface },
  scroll: { flex: 1 },
  fromHere: {
    ...typography.xsMedium,
    color: colors.ink,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.gray50,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.borderMuted,
  },
  table: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    marginHorizontal: spacing.base,
  },
})
