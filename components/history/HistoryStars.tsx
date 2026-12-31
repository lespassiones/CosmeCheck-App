/**
 * HistoryStars : la note d'un produit en 5 petites étoiles plates, pour les listes.
 *
 * Même barème et mêmes couleurs que les étoiles 3D du scan et de la fiche
 * (`lib/analysis/qualityStars`), sans leurs dégradés SVG, trop lourds répétés sur
 * des centaines de lignes.
 */
import { memo } from 'react'
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { colors } from '@/constants/colors'
import { typography } from '@/constants/typography'
import { STAR_EMPTY_PALETTE, STAR_PALETTE_BY_TONE, STARS_BY_TONE } from '@/lib/analysis/qualityStars'
import { verdictToneFromScore } from '@/lib/essentiel/engine'

const SLOTS = [0, 1, 2, 3, 4] as const
const NOT_RATED = 'Pas encore noté'

/** « 4 étoiles sur 5 », pour un lecteur d'écran. */
export function starsLabel(score: number | null): string {
  const filled = STARS_BY_TONE[verdictToneFromScore(score)]
  return filled === 0 ? NOT_RATED : `${filled} étoile${filled > 1 ? 's' : ''} sur 5`
}

interface Props {
  /** Note affichée, plafond couleur compris. `null` : le dire, 5 étoiles vides se liraient 0 sur 5. */
  score: number | null
  style?: StyleProp<ViewStyle>
}

export const HistoryStars = memo(function HistoryStars({ score, style }: Props) {
  const tone = verdictToneFromScore(score)
  const filled = STARS_BY_TONE[tone]
  return (
    <View style={[styles.row, style]} accessible accessibilityLabel={starsLabel(score)}>
      {filled === 0 ? (
        <Text style={styles.notRated}>{NOT_RATED}</Text>
      ) : (
        SLOTS.map((i) => (
          <Ionicons
            key={i}
            name="star"
            size={14}
            color={(i < filled ? STAR_PALETTE_BY_TONE[tone] : STAR_EMPTY_PALETTE).face}
          />
        ))
      )}
    </View>
  )
})

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignSelf: 'flex-start', gap: 2 },
  notRated: { ...typography.xs, color: colors.inkMuted },
})
