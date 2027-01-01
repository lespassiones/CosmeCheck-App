/** Les petites pièces communes aux blocs de « Pour toi » : photo, coche, phrase avec son morceau rose. */
import type { FC } from 'react'
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { FilledPhoto } from '@/components/design/FilledPhoto'
import { ClosedPhoto } from '@/components/offer/BetterRow'
import { colors } from '@/constants/colors'
import { isNoPhoto } from '@/lib/catalog/photo'
import type { Said } from '@/lib/goals/contract'
import type { Level } from '@/lib/goals/proof'

/** Au-delà, le flou d'un produit fermé laisserait lire la marque (`BetterRow`). */
export const PHOTO_MAX = 88

/** Carrée, à la largeur de sa colonne, et remplie. */
export const GoalPhoto: FC<{ imageUrl: string | null; closed?: boolean }> = ({ imageUrl, closed = false }) => {
  const url = isNoPhoto(imageUrl) ? null : imageUrl
  return (
    <View style={styles.room}>
      {closed ? (
        <ClosedPhoto imageUrl={url} />
      ) : (
        <View style={styles.photo}>
          {url ? <FilledPhoto uri={url} /> : <Ionicons name="flask-outline" size={28} color={colors.inkLight} />}
        </View>
      )}
    </View>
  )
}

/** Une coche, deux coches, ou un trait gris. Muette : sa ligne la lit. */
export const Tick: FC<{ level: Level | undefined }> = ({ level }) =>
  level ? (
    <Ionicons name={level === 2 ? 'checkmark-done' : 'checkmark'} size={22} color={colors.rating.vert.DEFAULT} />
  ) : (
    <Ionicons name="remove" size={22} color={colors.gray400} />
  )

export const SaidText: FC<{ said: Said; style: StyleProp<TextStyle> }> = ({ said: { text, strong }, style }) => {
  const at = strong ? text.indexOf(strong) : -1
  return (
    <Text style={style} accessibilityRole="header" textBreakStrategy="balanced">
      {at < 0 ? text : (
        <>
          {text.slice(0, at)}
          <Text style={styles.strong}>{strong}</Text>
          {text.slice(at + strong.length)}
        </>
      )}
    </Text>
  )
}

const styles = StyleSheet.create({
  room: { width: '100%', maxWidth: PHOTO_MAX },
  photo: {
    alignSelf: 'stretch',
    aspectRatio: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  strong: { color: colors.roseDeep },
})
