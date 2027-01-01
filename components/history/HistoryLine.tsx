/**
 * Une ligne de l'historique : un produit analysé ou seulement scanné, dessiné comme
 * partout (`ProductLine`), sur la carte de sa journée. La première et la dernière ligne
 * en portent les arrondis : chaque ligne reste seule dans la liste, qui peut en avoir
 * des centaines.
 *
 * L'écran passe toujours les mêmes fonctions, et `memo` évite de redessiner toute la
 * liste à chaque lettre tapée.
 */
import { memo, useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { ProductLine } from '@/components/design/ProductLine'
import { colors } from '@/constants/colors'
import { radius } from '@/constants/spacing'
import type { HistoryItem } from '@/lib/history/analysisItem'
import type { HistoryEntry } from '@/lib/history/timeline'
import { getProductImage } from '@/lib/storage/productImageCache'

interface Props {
  entry: HistoryEntry<HistoryItem>
  /** Son score « pour toi ». `null` : pas vérifié, ses étoiles. */
  score: number | null
  first: boolean
  last: boolean
  /** On choisit des produits : une coche à la place du menu. `undefined` : on ne choisit pas. */
  selected?: boolean
  opening: boolean
  onPress: (entry: HistoryEntry<HistoryItem>) => void
  onMore?: (item: HistoryItem) => void
}

/** Un produit hors catalogue (lien collé, photo) garde la photo trouvée à l'analyse. */
function usePhoto(entry: HistoryEntry<HistoryItem>): string | null {
  const known = entry.kind === 'scan' ? entry.product.imageUrl : entry.item.imageUrl
  const ask = entry.kind === 'analysis' && !known ? entry.item.id : null
  const [kept, setKept] = useState<string | null>(null)
  useEffect(() => {
    if (!ask) return
    let here = true
    void getProductImage(ask).then((url) => {
      if (here && url) setKept(url)
    })
    return () => {
      here = false
    }
  }, [ask])
  return known ?? kept
}

export const HistoryLine = memo(function HistoryLine({
  entry,
  score,
  first,
  last,
  selected,
  opening,
  onPress,
  onMore,
}: Props) {
  const photo = usePhoto(entry)
  const item = entry.kind === 'analysis' ? entry.item : null
  return (
    <View style={[styles.side, first && styles.first, last && styles.last]}>
      <ProductLine
        brand={entry.kind === 'scan' ? entry.product.brand : entry.item.brand}
        name={entry.kind === 'scan' ? entry.product.name : entry.item.title}
        imageUrl={photo}
        rating={entry.score}
        score={score}
        band={item?.band}
        selected={selected}
        busy={opening}
        divided={!first}
        onPress={() => onPress(entry)}
        onMore={item && onMore ? () => onMore(item) : undefined}
      />
    </View>
  )
})

const styles = StyleSheet.create({
  side: {
    backgroundColor: colors.surface,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  first: { borderTopWidth: 1, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  last: { borderBottomWidth: 1, borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
})
