/**
 * Les produits que Perle a trouvés, côte à côte sous sa réponse. Toucher une carte
 * ouvre sa fiche ; « Voir plus » ouvre la page complète.
 *
 * Composant « bête » : les produits, déjà filtrés, et les actions arrivent en props.
 */
import { type FC } from 'react'
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { ProductMiniCard } from '@/components/shared/ProductMiniCard'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import type { AlternativeProduct } from '@/lib/analysis/alternativesFilter'

interface Props {
  products: AlternativeProduct[]
  isInitialLoading: boolean
  isEmpty: boolean
  analyzing: boolean
  showSeeAll: boolean
  onSelect: (product: AlternativeProduct) => void
  onSeeAll: () => void
  /** Texte affiché quand la liste est vide (état isEmpty). */
  emptyText: string
}

const CARD = 156

export const AlternativesCarousel: FC<Props> = ({
  products,
  isInitialLoading,
  isEmpty,
  analyzing,
  showSeeAll,
  onSelect,
  onSeeAll,
  emptyText,
}) => {
  if (isInitialLoading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.rose} accessibilityLabel="Je cherche des produits" />
      </View>
    )
  }
  if (isEmpty) return <Text style={styles.empty}>{emptyText}</Text>
  return (
    <FlatList
      horizontal
      data={products}
      keyExtractor={(p) => p.ean}
      showsHorizontalScrollIndicator={false}
      // Les cartes glissent jusqu'aux bords de l'écran.
      style={styles.bleed}
      contentContainerStyle={styles.row}
      renderItem={({ item }) => (
        <ProductMiniCard product={item} disabled={analyzing} onPress={() => onSelect(item)} width={CARD} />
      )}
      ListFooterComponentStyle={styles.footer}
      ListFooterComponent={
        showSeeAll && products.length > 0 ? (
          <Pressable
            onPress={onSeeAll}
            style={styles.more}
            accessibilityRole="button"
            accessibilityLabel="Voir plus de produits"
          >
            <Text style={styles.moreText}>Voir plus</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.ink} />
          </Pressable>
        ) : null
      }
    />
  )
}

const styles = StyleSheet.create({
  loading: { height: 140, alignItems: 'center', justifyContent: 'center' },
  empty: { ...typography.small, color: colors.inkMuted },
  bleed: { marginHorizontal: -spacing.base },
  row: { gap: spacing.md, paddingHorizontal: spacing.base },
  footer: { justifyContent: 'center' },
  more: { minWidth: 110, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  moreText: { ...typography.smallSemiBold, color: colors.ink },
})
