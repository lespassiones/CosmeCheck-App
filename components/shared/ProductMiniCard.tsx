/**
 * Un produit du catalogue en petite carte : sa photo en grand, sa marque, son nom, ses
 * étoiles. La même dans « Tout le rayon » et dans les propositions de Perle. Jamais de
 * chiffre : le produit n'est pas encore vérifié pour la personne.
 */
import { type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'

import { PressableScale } from '@/components/design/motion'
import { HistoryStars, starsLabel } from '@/components/history/HistoryStars'
import { colors } from '@/constants/colors'
import { cardEdge } from '@/constants/shadows'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import type { AlternativeProduct } from '@/lib/analysis/alternativesFilter'
import { applyColorCap } from '@/lib/analysis/scoreCap'

interface Props {
  product: AlternativeProduct
  disabled?: boolean
  onPress: () => void
  /** Sans largeur, elle remplit sa case (grille à deux colonnes). */
  width?: number
}

export const ProductMiniCard: FC<Props> = ({ product, disabled = false, onPress, width }) => {
  // Plafond couleur : la note affichée = celle qu'on verra en ouvrant le produit.
  const score =
    product.score === null ? null : applyColorCap(product.score, product.countOrange, product.countRouge)
  const name = product.name ?? 'Produit'
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      haptic="secondary"
      style={[styles.card, width ? { width } : styles.fill]}
      accessibilityRole="button"
      accessibilityLabel={[product.brand, name, starsLabel(score)].filter(Boolean).join(', ')}
    >
      <View style={styles.photo}>
        {product.imageUrl ? (
          <Image
            source={{ uri: product.imageUrl }}
            style={styles.image}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={120}
          />
        ) : (
          <Ionicons name="flask-outline" size={40} color={colors.inkLight} />
        )}
      </View>
      <View style={styles.body}>
        {product.brand ? (
          <Text style={styles.brand} numberOfLines={1}>
            {product.brand}
          </Text>
        ) : null}
        <Text style={styles.name} numberOfLines={2}>
          {name}
        </Text>
        <HistoryStars score={score} style={styles.stars} />
      </View>
    </PressableScale>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    overflow: 'hidden',
    ...cardEdge,
  },
  fill: { flex: 1 },
  // La photo touche les bords de la carte : jamais de bande blanche autour.
  photo: { height: 132, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  image: { width: '100%', height: '100%' },
  body: { flex: 1, paddingHorizontal: spacing.md, paddingTop: 10, paddingBottom: spacing.md },
  brand: { ...typography.xsMedium, color: colors.inkMuted },
  name: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.ink },
  // Toujours en bas de la carte, que le nom tienne sur une ligne ou deux.
  stars: { marginTop: 'auto', paddingTop: spacing.sm },
})
