/**
 * « Ce qu'on y trouve » : une ligne par famille, avec un trait par ingrédient, de la même
 * couleur que dans la bande ; puis, en une ligne, ce qui n'y est pas (01/01/2027).
 *
 * Elle remplace « Observations » et « Allergènes de contact UE » : une ligne par absence, et
 * les mêmes allergènes écrits jusqu'à quatre fois. Toucher une ligne donne ses ingrédients,
 * toucher un ingrédient ouvre sa fiche.
 */
import { useMemo, useState, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { Band } from '@/components/design/Band'
import { WhiteCard } from '@/components/design/WhiteCard'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { traitColor } from '@/lib/analysis/colorWords'
import { contentsOf, type Found } from '@/lib/analysis/composition'
import type { AnalyseResponse } from '@/lib/analysis/types'
import { COMPOSITION } from '@/lib/offer/words'
import { inciName } from '@/lib/utils/inciName'

/** Au-delà, elles attendent derrière « Voir les autres ». */
const SHOWN = 5
/** « Sans parabens, silicones ni sulfates », puis « et 9 autres familles ». */
const NAMED = 3

const FoundRow: FC<{ found: Found; first: boolean; onIngredientPress: (slug: string) => void }> = ({
  found,
  first,
  onIngredientPress,
}) => {
  const [open, setOpen] = useState(false)
  const { label, ingredients, count } = found
  const opens = ingredients.length > 0
  return (
    <View style={!first && styles.divided}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        disabled={!opens}
        pressScale={false}
        haptic="selection"
        style={styles.row}
        accessibilityRole={opens ? 'button' : 'text'}
        accessibilityLabel={`${label} : ${COMPOSITION.count(count)}`}
        accessibilityState={opens ? { expanded: open } : undefined}
      >
        <Text style={styles.label}>{label}</Text>
        {opens ? (
          <>
            <Band band={ingredients.map((i) => i.color)} height={16} silent style={{ width: ingredients.length * 7 }} />
            <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.inkLight} />
          </>
        ) : (
          <Text style={styles.count}>{count}</Text>
        )}
      </Pressable>
      {open ? (
        <View style={styles.names}>
          {ingredients.map((i) => (
            <Pressable
              key={i.name}
              onPress={() => i.slug && onIngredientPress(i.slug)}
              disabled={!i.slug}
              style={styles.nameRow}
              accessibilityRole={i.slug ? 'button' : 'text'}
              accessibilityLabel={i.slug ? `Voir la fiche de ${inciName(i.name)}` : inciName(i.name)}
            >
              <View style={[styles.trait, { backgroundColor: traitColor(i.color) }]} />
              <Text style={styles.name}>{inciName(i.name)}</Text>
              {i.slug ? <Ionicons name="chevron-forward" size={15} color={colors.inkLight} /> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  )
}

export const ContentsCard: FC<{
  result: Pick<AnalyseResponse, 'items' | 'observations' | 'euFragranceAllergens'>
  onIngredientPress: (slug: string) => void
}> = ({ result, onIngredientPress }) => {
  const { found, without } = useMemo(() => contentsOf(result), [result])
  const [all, setAll] = useState(false)
  const [allWithout, setAllWithout] = useState(false)
  if (found.length === 0 && without.length === 0) return null

  // Une seule de plus : autant la montrer.
  const shown = all || found.length <= SHOWN + 1 ? found : found.slice(0, SHOWN)
  const named = allWithout || without.length <= NAMED + 1 ? without : without.slice(0, NAMED)
  const hidden = without.length - named.length

  return (
    <WhiteCard padding={spacing.lg}>
      <Text style={styles.title} accessibilityRole="header">
        {found.length > 0 ? COMPOSITION.found : COMPOSITION.onlyWithout}
      </Text>

      {shown.map((f, i) => (
        <FoundRow key={f.key} found={f} first={i === 0} onIngredientPress={onIngredientPress} />
      ))}
      {shown.length < found.length ? (
        <Pressable onPress={() => setAll(true)} style={[styles.row, styles.divided]} accessibilityRole="button">
          <Text style={styles.more}>{COMPOSITION.moreFound(found.length - shown.length)}</Text>
        </Pressable>
      ) : null}

      {without.length > 0 ? (
        <Pressable
          onPress={() => setAllWithout(true)}
          disabled={hidden === 0}
          pressScale={false}
          haptic="selection"
          style={[styles.row, styles.without, found.length > 0 && styles.divided]}
          accessibilityRole={hidden > 0 ? 'button' : 'text'}
        >
          <Ionicons name="checkmark-circle" size={22} color={colors.rating.vert.DEFAULT} />
          <View style={styles.fill}>
            <Text style={styles.withoutText}>{COMPOSITION.without(named)}</Text>
            {hidden > 0 ? <Text style={styles.small}>{COMPOSITION.moreWithout(hidden)}</Text> : null}
          </View>
          {hidden > 0 ? <Ionicons name="chevron-down" size={16} color={colors.inkLight} /> : null}
        </Pressable>
      ) : null}
    </WhiteCard>
  )
}

const styles = StyleSheet.create({
  title: { ...typography.cardTitle, color: colors.ink, marginBottom: spacing.xs },
  fill: { flex: 1, minWidth: 0 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  divided: { borderTopWidth: 1, borderTopColor: colors.borderMuted },
  label: { ...typography.smallMedium, flex: 1, minWidth: 0, color: colors.ink },
  count: { ...typography.smallMedium, color: colors.inkMuted },
  names: { paddingBottom: spacing.sm },
  nameRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  trait: { width: 5, height: 20, borderRadius: 1 },
  name: { ...typography.small, flex: 1, minWidth: 0, color: colors.ink },
  more: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.roseDeep },
  without: { gap: 10 },
  withoutText: { ...typography.smallMedium, color: colors.ink },
  small: { ...typography.xs, color: colors.inkMuted, marginTop: 1 },
})
