/**
 * ProductRow : ligne d'ingrédient dans la liste détaillée d'une analyse.
 *
 * La liste, c'est la bande du produit posée debout (01/01/2027) : à gauche, le trait de
 * l'ingrédient, à la même couleur et à la même place, presque collé au suivant. Puis :
 *   - sa place dans la liste, et son nom en gras ;
 *   - « traduction · fonction » sur une seule ligne, ou « Non reconnu », ou « Tu l'évites » ;
 *   - à droite, le chevron vers sa fiche.
 * Le filet ne passe que sous les mots : rien ne coupe la bande. « Moins de 1 % » est dit une
 * fois pour toutes, au-dessus du premier concerné (`IngredientTable`).
 *
 * Purement présentationnel : `onPress(slug)` est émis uniquement si un slug
 * existe. Tap sur toute la ligne.
 */

import { memo, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { Ionicons } from '@expo/vector-icons'

import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { traitColor } from '@/lib/analysis/colorWords'
import { colorOf } from '@/lib/analysis/composition'
import type { AnalyseItem } from '@/lib/analysis/types'
import { inciName } from '@/lib/utils/inciName'

interface Props {
  item: AnalyseItem
  onPress: (slug: string) => void
  isRestricted?: boolean
  /** Celui qu'elle vient de toucher sur la bande. */
  isHighlighted?: boolean
  /** Première ligne du tableau : pas de filet au-dessus. */
  first?: boolean
}

const ProductRowBase: FC<Props> = ({
  item,
  onPress,
  isRestricted = false,
  isHighlighted = false,
  first = false,
}) => {
  const slug = item.slug
  const displayName = inciName(item.name ?? item.input ?? '-')

  // Sous-titre sur une ligne : ce qu'elle évite d'abord, sinon « traduction · fonction ».
  const sub = isRestricted
    ? "Tu l'évites"
    : [item.translationFr, item.primaryFunction].filter(Boolean).join(' · ') ||
      (item.matchKind == null ? 'Non reconnu' : '')

  return (
    <Pressable
      onPress={() => slug && onPress(slug)}
      disabled={!slug}
      accessibilityRole={slug ? 'button' : 'text'}
      accessibilityLabel={`${item.position}. ${displayName}${sub ? `, ${sub}` : ''}`}
      accessibilityHint={slug ? 'Ouvre sa fiche' : undefined}
      style={({ pressed }) => [
        styles.row,
        isHighlighted && styles.rowHighlighted,
        pressed && slug && styles.rowPressed,
      ]}
    >
      <View style={[styles.trait, { backgroundColor: traitColor(colorOf(item)) }]} />
      <View style={[styles.words, !first && styles.divided]}>
        <Text style={styles.rank}>{item.position}</Text>
        <View style={styles.nameCol}>
          <Text style={styles.name} numberOfLines={1}>
            {displayName}
          </Text>
          {sub ? (
            <Text style={[styles.sub, isRestricted && styles.subRestricted]} numberOfLines={1}>
              {sub}
            </Text>
          ) : null}
        </View>
        {isRestricted ? <Ionicons name="alert-circle" size={18} color={colors.rating.rouge.DEFAULT} /> : null}
        {slug ? <Ionicons name="chevron-forward" size={16} color={colors.inkLight} /> : null}
      </View>
    </Pressable>
  )
}

export const ProductRow = memo(ProductRowBase)

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingLeft: spacing.md },
  rowHighlighted: { backgroundColor: colors.gray100 },
  rowPressed: { opacity: 0.6 },
  trait: { width: 7, alignSelf: 'stretch', marginVertical: 1, borderRadius: 1 },
  words: {
    flex: 1,
    minWidth: 0,
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginLeft: spacing.sm,
    paddingVertical: spacing.sm,
    paddingRight: spacing.md,
  },
  divided: { borderTopWidth: 1, borderTopColor: colors.borderMuted },
  rank: { ...typography.xs, minWidth: 20, color: colors.inkMuted, textAlign: 'center', fontVariant: ['tabular-nums'] },
  nameCol: { flex: 1, minWidth: 0 },
  name: { ...typography.smallSemiBold, color: colors.ink },
  sub: { ...typography.xs, color: colors.inkMuted },
  subRestricted: { ...typography.xsSemiBold, color: colors.rating.rouge.text },
})
