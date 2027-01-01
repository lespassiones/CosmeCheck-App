/**
 * La photo d'une ligne de produit : elle remplit toute la gauche de la ligne, du haut en bas,
 * collée au bord (Brian, 01/01/2027). Ni cadre ni filet : seuls les coins de la carte
 * l'arrondissent. Posée en absolu, elle ne change jamais la hauteur de la ligne, même
 * pendant qu'elle se charge.
 */
import { useState, type FC } from 'react'
import { StyleSheet, View } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'

import { ScoreChip } from '@/components/offer/ProductTile'
import { colors } from '@/constants/colors'
import { isNoPhoto, photoFit } from '@/lib/catalog/photo'

/** Sa largeur : le texte commence au même endroit qu'avant, 14 points plus loin. */
export const LINE_PHOTO = 76

/** Largeur sur hauteur des photos déjà vues : au retour, elles se posent tout de suite bien. */
const ratios = new Map<string, number>()

export const LinePhoto: FC<{
  imageUrl: string | null
  /** Son score « pour toi », posé en bas de la photo. `null` : pas encore vérifié. */
  score: number | null
}> = ({ imageUrl, score }) => {
  const url = isNoPhoto(imageUrl) ? null : imageUrl
  const [, setRead] = useState<string | null>(null)
  const fit = photoFit(url, url ? (ratios.get(url) ?? null) : null)
  return (
    <View style={styles.zone}>
      {url ? (
        <Image
          source={{ uri: url }}
          style={fit === 'cover' ? styles.cover : styles.whole}
          contentFit={fit}
          contentPosition="center"
          cachePolicy="memory-disk"
          recyclingKey={url}
          onLoad={(e) => {
            const { width, height } = e.source
            if (ratios.has(url) || !width || !height) return
            ratios.set(url, width / height)
            setRead(url)
          }}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Ionicons name="flask-outline" size={25} color={colors.inkLight} />
      )}
      {score === null ? null : (
        <View style={styles.score}>
          <ScoreChip score={score} />
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  zone: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: LINE_PHOTO,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  cover: { ...StyleSheet.absoluteFillObject },
  whole: { position: 'absolute', top: 6, bottom: 6, left: 6, right: 6 },
  score: { position: 'absolute', left: 0, right: 0, bottom: 8, alignItems: 'center' },
})
