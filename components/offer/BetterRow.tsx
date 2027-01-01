/**
 * Les autres produits qui lui vont mieux : leur vraie photo et leur vrai score, sans
 * leur nom (01/01/2027). Des cartes pleines, jamais floues : ce qu'on voit ici est
 * exactement ce que Premium ouvre, et rien ne s'affiche quand il n'y en a pas.
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'

import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { scoreColor } from '@/components/offer/ProductTile'
import { rowTiles, type RowProduct } from '@/lib/offer/betterRow'

const Tile: FC<{ product: RowProduct; text: string }> = ({ product, text }) => (
  <View style={styles.tile}>
    <Ionicons name="lock-closed" size={11} color={colors.inkLight} style={styles.lock} />
    <View style={styles.photo}>
      {product.imageUrl ? (
        <Image
          source={{ uri: product.imageUrl }}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
          cachePolicy="memory-disk"
          transition={150}
        />
      ) : (
        <Ionicons name="flask-outline" size={22} color={colors.inkLight} />
      )}
    </View>
    <Text
      style={[styles.score, { color: scoreColor(product.score) }]}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.8}
    >
      {text}
    </Text>
  </View>
)

export const BetterRow: FC<{
  /** Tous ceux qui restent fermés : leur nombre est le vrai. */
  products: readonly RowProduct[]
  /** Ce que lit un lecteur d'écran : « 5 autres te vont mieux ». */
  label: string
  /** Sans accord santé : la note du produit sur 20, jamais « pour toi ». */
  personal?: boolean
  onPress: () => void
}> = ({ products, label, personal = true, onPress }) => {
  const { shown, more } = rowTiles(products)
  if (shown.length === 0) return null
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label} : ${shown.map((p) => `${p.score} sur 100`).join(', ')}. Leur nom est fermé.`}
      style={styles.row}
    >
      {shown.map((p) => (
        <Tile key={p.ean} product={p} text={personal ? `${p.score}\u00a0%` : `${Math.round(p.score / 5)}/20`} />
      ))}
      {more > 0 ? (
        <View style={[styles.tile, styles.moreTile]}>
          <Text style={styles.more}>{`+${more}`}</Text>
        </View>
      ) : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: 8, alignSelf: 'stretch' },
  tile: {
    flex: 1,
    maxWidth: 76,
    alignItems: 'center',
    gap: 5,
    paddingTop: 9,
    paddingBottom: 7,
    paddingHorizontal: 6,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  lock: { position: 'absolute', top: 6, right: 6, zIndex: 1 },
  photo: { width: '86%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  // Toute la largeur de la case : « 100 % » tient en entier sur un petit écran.
  score: {
    alignSelf: 'stretch',
    marginHorizontal: -5,
    textAlign: 'center',
    fontFamily: fontFamilies.bold,
    fontSize: 14,
    lineHeight: 18,
  },
  moreTile: { justifyContent: 'center', backgroundColor: colors.gray50 },
  more: { fontFamily: fontFamilies.bold, fontSize: 17, lineHeight: 22, color: colors.ink },
})
