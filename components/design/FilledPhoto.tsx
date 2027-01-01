/**
 * La photo d'un produit dans un cadre : elle le remplit, bord à bord, sans marge blanche
 * (Brian, 01/01/2027). La seule façon de montrer un produit encadré dans l'appli. Le cadre
 * (taille, arrondi, filet, `overflow: 'hidden'`) est celui qui la contient.
 *
 * Posée un peu au-dessus du milieu : sur un flacon haut, c'est là que se lit la marque. Une
 * photo de vitrine garde du blanc autour du flacon dans l'image même : elle est agrandie.
 */
import type { FC } from 'react'
import { StyleSheet } from 'react-native'
import { Image } from 'expo-image'

import { usePhotoRatio } from '@/hooks/usePhotoRatio'
import { PHOTO_TOP, photoZoom } from '@/lib/catalog/photo'

const POSITION = { top: `${PHOTO_TOP * 100}%`, left: '50%' } as const

export const FilledPhoto: FC<{
  uri: string
  /** Floutée au décodage : un produit encore fermé (`BetterRow`). */
  blurRadius?: number
  /** Sa taille d'origine, pour l'agrandir depuis son cadre. */
  onSize?: (size: { width: number; height: number }) => void
}> = ({ uri, blurRadius, onSize }) => {
  const { ratio, read } = usePhotoRatio(uri)
  const zoom = photoZoom(uri, ratio)
  return (
    <Image
      source={{ uri }}
      style={[StyleSheet.absoluteFill, zoom !== 1 && { transform: [{ scale: zoom }] }]}
      contentFit="cover"
      contentPosition={POSITION}
      cachePolicy="memory-disk"
      recyclingKey={uri}
      transition={150}
      blurRadius={blurRadius}
      enforceEarlyResizing={blurRadius !== undefined}
      onLoad={({ source }) => {
        read(source)
        onSize?.({ width: source.width, height: source.height })
      }}
      accessible={false}
      accessibilityIgnoresInvertColors
    />
  )
}
