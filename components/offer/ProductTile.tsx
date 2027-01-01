/**
 * Un produit, toujours montré de la même façon : sa photo qui remplit la case, bord à bord,
 * et, une fois vérifié, son score posé au bord. Une case « ? » quand il reste à
 * vérifier. Sur la nuit de l'offre, ou sur une carte blanche de l'appli.
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { FilledPhoto } from '@/components/design/FilledPhoto'
import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { NIGHT_LINE, NIGHT_TILE, ROSE_ON_NIGHT } from '@/components/offer/theme'
import { toneForScore } from '../../supabase/functions/personal-insights/compat'

/** Un score écrit sur du blanc : la couleur de sa note, assez foncée pour se lire. */
export const scoreColor = (score: number): string => colors.rating[toneForScore(score)].text
/** La même note en couleur pleine (pastille, jauge), et le chiffre qui se pose dessus. */
export const scoreFill = (score: number): string => colors.rating[toneForScore(score)].DEFAULT
const scoreInk = (score: number): string => colors.rating[toneForScore(score)].on

/** Un score sur la couleur de sa note : « 84 % ». */
export const ScoreChip: FC<{ score: number }> = ({ score }) => (
  <View style={[styles.chip, { backgroundColor: scoreFill(score) }]}>
    <Text style={[styles.chipText, { color: scoreInk(score) }]} numberOfLines={1}>{`${score}\u00a0%`}</Text>
  </View>
)

/** Posé au bord d'une case. Plus large qu'elle : « 100 % » tient toujours sur une ligne. */
const EdgeScore: FC<{ score: number }> = ({ score }) => (
  <View style={styles.chipLine}>
    <ScoreChip score={score} />
  </View>
)

export type TileGround = 'night' | 'white'

export const ProductTile: FC<{
  imageUrl: string | null
  /** Son score « pour toi ». `null` : pas encore vérifié, la photo seule. */
  score: number | null
  size: number
  on?: TileGround
}> = ({
  imageUrl,
  score,
  size,
  on = 'night',
}) => (
  <View style={[styles.tile, styles.photo, on === 'white' && styles.photoOnWhite, { width: size, height: size }]}>
    {imageUrl ? (
      <View style={[styles.frame, on === 'white' && styles.frameOnWhite]}>
        <FilledPhoto uri={imageUrl} />
      </View>
    ) : (
      <Ionicons name="flask-outline" size={Math.round(size * 0.42)} color={colors.inkLight} />
    )}
    {score === null ? null : <EdgeScore score={score} />}
  </View>
)

/** `text` : « ? », ou « +6 » pour ce qui ne tient pas dans la rangée. */
export const ClosedTile: FC<{ size: number; text?: string; best?: number | null; on?: TileGround }> = ({
  size,
  text = '?',
  best = null,
  on = 'night',
}) => (
  <View style={[styles.tile, styles.closed, on === 'white' && styles.closedOnWhite, { width: size, height: size }]}>
    <Text style={[styles.mark, text !== '?' && styles.more, on === 'white' && styles.markOnWhite]}>{text}</Text>
    {best !== null ? <EdgeScore score={best} /> : null}
  </View>
)

const styles = StyleSheet.create({
  tile: { borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  photo: { backgroundColor: colors.surface },
  photoOnWhite: { borderWidth: 1, borderColor: colors.border },
  // Le score dépasse de la case : c'est la photo seule qui s'arrête aux arrondis.
  frame: { ...StyleSheet.absoluteFillObject, borderRadius: 16, overflow: 'hidden' },
  frameOnWhite: { borderRadius: 15 },
  closed: { backgroundColor: NIGHT_TILE, borderWidth: 1.5, borderStyle: 'dashed', borderColor: NIGHT_LINE },
  closedOnWhite: { backgroundColor: colors.bg, borderColor: colors.gray300 },
  mark: { fontFamily: fontFamilies.bold, fontSize: 22, lineHeight: 27, color: ROSE_ON_NIGHT },
  more: { fontSize: 16, lineHeight: 20, color: colors.surface },
  markOnWhite: { color: colors.rose },
  chipLine: { position: 'absolute', bottom: -9, left: -12, right: -12, alignItems: 'center' },
  chip: { borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  chipText: { fontFamily: fontFamilies.bold, fontSize: 12, lineHeight: 15 },
})
