/**
 * Un produit vérifié : sa photo, et son score posé au bord. Une case « ? » quand il
 * reste à vérifier. Sur la nuit de l'offre, ou sur une carte blanche de l'appli.
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'

import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { NIGHT_LINE, NIGHT_TILE, ROSE_ON_NIGHT } from '@/components/offer/theme'
import { toneForScore } from '../../supabase/functions/personal-insights/compat'

/** Mêmes paliers de couleur que l'écran du score. */
export const scoreColor = (score: number): string => colors.rating[toneForScore(score)].DEFAULT

/** Plus large que la case : « 100 % » tient toujours sur une ligne. */
const ScoreChip: FC<{ score: number }> = ({ score }) => (
  <View style={styles.chipLine}>
    <View style={[styles.chip, { backgroundColor: scoreColor(score) }]}>
      <Text style={styles.chipText} numberOfLines={1}>{`${score}\u00a0%`}</Text>
    </View>
  </View>
)

export type TileGround = 'night' | 'white'

export const ProductTile: FC<{ imageUrl: string | null; score: number; size: number; on?: TileGround }> = ({
  imageUrl,
  score,
  size,
  on = 'night',
}) => (
  <View style={[styles.tile, styles.photo, on === 'white' && styles.photoOnWhite, { width: size, height: size }]}>
    {imageUrl ? (
      <Image
        source={{ uri: imageUrl }}
        style={{ width: size * 0.84, height: size * 0.84 }}
        contentFit="contain"
        cachePolicy="memory-disk"
      />
    ) : (
      <Ionicons name="flask-outline" size={Math.round(size * 0.42)} color={colors.inkLight} />
    )}
    <ScoreChip score={score} />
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
    {best !== null ? <ScoreChip score={best} /> : null}
  </View>
)

const styles = StyleSheet.create({
  tile: { borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  photo: { backgroundColor: colors.surface },
  photoOnWhite: { borderWidth: 1, borderColor: colors.border },
  closed: { backgroundColor: NIGHT_TILE, borderWidth: 1.5, borderStyle: 'dashed', borderColor: NIGHT_LINE },
  closedOnWhite: { backgroundColor: colors.bg, borderColor: colors.gray300 },
  mark: { fontFamily: fontFamilies.bold, fontSize: 22, lineHeight: 27, color: ROSE_ON_NIGHT },
  more: { fontSize: 16, lineHeight: 20, color: colors.surface },
  markOnWhite: { color: colors.rose },
  chipLine: { position: 'absolute', bottom: -9, left: -12, right: -12, alignItems: 'center' },
  chip: { borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  chipText: { fontFamily: fontFamilies.bold, fontSize: 11.5, lineHeight: 15, color: colors.surface },
})
