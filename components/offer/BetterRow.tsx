/**
 * Les alternatives encore fermées : leur vraie photo floutée, un cadenas, et leur vrai
 * score, net (01/01/2027, demande de Brian). On devine qu'il y a un produit, on ne peut
 * pas le reconnaître ; le score, lui, donne envie. Un « % » avec ses réponses, sinon les
 * étoiles de leur fiche.
 *
 * Ce sont exactement les produits que Premium ouvre, dans le même ordre (`rowTiles`).
 * Seule chose dite en plus : ce que c'est, quand ce n'est pas le même objet (« En stick »).
 * Le nom n'est nulle part à l'écran, pas même pour un lecteur d'écran : à sa place, une
 * trace floue qui ne dit rien.
 *
 * La même rangée partout : fiche d'un produit, en haut ou en bas, et parcours.
 */
import type { FC } from 'react'
import { PixelRatio, Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'

import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { NoteStars } from '@/components/analysis/NoteStars'
import { FilledPhoto } from '@/components/design/FilledPhoto'
import { starsLabel } from '@/components/history/HistoryStars'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { scoreColor } from '@/components/offer/ProductTile'
import { shortFormat } from '@/lib/catalog/nextShelf'
import { blurFor, noteOf, rowTiles, ROW_MAX, type RowProduct } from '@/lib/offer/betterRow'
import { scoreText } from '@/lib/offer/words'

const NAMES = [
  require('@/assets/images/offer/closed-name-1.webp'),
  require('@/assets/images/offer/closed-name-2.webp'),
  require('@/assets/images/offer/closed-name-3.webp'),
]

const TILE_MAX = 88
/** Calculé une fois pour la plus grande case : sur une plus petite, c'est un peu plus flou. */
const BLUR = blurFor(Platform.OS, TILE_MAX, PixelRatio.get())

/** La photo d'un produit fermé : floutée au décodage, une seule fois. La nette ne passe jamais à l'écran, et rien ne coûte au défilement. */
export const ClosedPhoto: FC<{ imageUrl: string | null; style?: StyleProp<ViewStyle> }> = ({ imageUrl, style }) => (
  <View style={[styles.photo, style]}>
    {imageUrl ? <FilledPhoto uri={imageUrl} blurRadius={BLUR} /> : null}
    <View style={styles.lock}>
      <Ionicons name="lock-closed" size={11} color={colors.ink} />
    </View>
  </View>
)

/** À la place de son nom : une trace floue, la même image pour tous. Elle ne dit rien. */
export const ClosedName: FC<{ name: number }> = ({ name }) => (
  <Image source={NAMES[name % NAMES.length]} style={styles.name} contentFit="contain" accessible={false} />
)

const Tile: FC<{ product: RowProduct; personal: boolean; name: number }> = ({ product, personal, name }) => (
  <View style={styles.tile}>
    <ClosedPhoto imageUrl={product.imageUrl} />
    <ClosedName name={name} />
    {personal ? (
      <Text style={[styles.score, { color: scoreColor(product.score) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {scoreText(product.score, true)}
      </Text>
    ) : (
      <View style={styles.stars}>
        <NoteStars note={noteOf(product)} />
      </View>
    )}
    {product.instead ? (
      <Text style={styles.format} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
        {shortFormat(product.instead)}
      </Text>
    ) : null}
  </View>
)

export const BetterRow: FC<{
  /** Tous ceux qui restent fermés : leur nombre est le vrai. */
  products: readonly RowProduct[]
  /** Ce que lit un lecteur d'écran : « 5 autres te vont mieux ». */
  label: string
  /** Notés avec ses réponses : des « % ». Sinon leurs étoiles, jamais « pour toi ». */
  personal: boolean
  onPress: () => void
}> = ({ products, label, personal, onPress }) => {
  const { shown, more } = rowTiles(products)
  if (shown.length === 0) return null
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label} : ${shown.map((p) => `${p.instead ? `${p.instead}, ` : ''}${personal ? scoreText(p.score, true) : starsLabel(noteOf(p))}`).join(', ')}. ${
        products.length > 1 ? 'Leur nom est fermé' : 'Son nom est fermé'
      }.`}
      style={styles.row}
    >
      {shown.map((p, i) => (
        <Tile key={p.ean} product={p} name={i} personal={personal} />
      ))}
      {more > 0 ? (
        <View style={styles.tile}>
          <View style={[styles.photo, styles.morePhoto]}>
            <Text style={styles.more}>{`+${more}`}</Text>
          </View>
        </View>
      ) : null}
    </Pressable>
  )
}

/** Pendant la recherche : la même place, pour que rien ne saute quand les produits arrivent. */
export const WaitingRow: FC = () => (
  <View style={styles.row} accessible={false} importantForAccessibility="no-hide-descendants">
    {Array.from({ length: ROW_MAX }, (_, i) => (
      <View key={i} style={styles.tile}>
        <View style={[styles.photo, styles.morePhoto]} />
        <View style={styles.waitingName} />
        <View style={styles.waitingScore} />
      </View>
    ))}
  </View>
)

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: 10, alignSelf: 'stretch' },
  tile: { flex: 1, maxWidth: TILE_MAX, alignItems: 'center' },
  // Un filet : sur fond blanc, une photo blanche garde son bord.
  photo: {
    alignSelf: 'stretch',
    aspectRatio: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  lock: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  name: { width: 76, height: 34, marginTop: 1 },
  score: { alignSelf: 'stretch', textAlign: 'center', fontFamily: fontFamilies.bold, fontSize: 17, lineHeight: 22 },
  // La même hauteur que le « % » : rien ne bouge d'un cas à l'autre.
  stars: { alignSelf: 'stretch', height: 22, justifyContent: 'center' },
  format: { alignSelf: 'stretch', marginTop: 2, textAlign: 'center', fontFamily: fontFamilies.medium, fontSize: 12, lineHeight: 16, color: colors.inkMuted },
  morePhoto: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.gray50 },
  more: { fontFamily: fontFamilies.bold, fontSize: 18, lineHeight: 23, color: colors.ink },
  waitingName: { width: '70%', height: 10, marginTop: 13, marginBottom: 12, borderRadius: 5, backgroundColor: colors.gray100 },
  waitingScore: { width: '46%', height: 14, marginVertical: 4, borderRadius: 7, backgroundColor: colors.gray100 },
})
