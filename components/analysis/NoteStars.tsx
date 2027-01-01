/**
 * NoteStars : la note d'un produit en 5 étoiles, les mêmes que sur sa fiche (`Star3D`, même
 * barème, mêmes couleurs), sans le mot.
 *
 * Sans `size`, elles se partagent la largeur : une case est plus étroite sur un petit
 * téléphone, et elles y restent toutes les cinq, nettes.
 *
 * Muettes : c'est ce qui les entoure qui les lit (`starsLabel`).
 */
import { memo } from 'react'
import { StyleSheet, View } from 'react-native'

import { Star3D } from '@/components/analysis/Star3D'
import { STAR_EMPTY_PALETTE, STAR_PALETTE_BY_TONE, STARS_BY_TONE } from '@/lib/analysis/qualityStars'
import { verdictToneFromScore } from '@/lib/essentiel/engine'

const SLOTS = [0, 1, 2, 3, 4] as const

export const NoteStars = memo(function NoteStars({
  note,
  size,
}: {
  /** Sa note exacte sur 20, celle de sa fiche (`noteOf`). Jamais arrondie avant : 16,8 fait 4 étoiles, pas 5. */
  note: number
  size?: number
}) {
  const tone = verdictToneFromScore(note)
  return (
    <View style={styles.row}>
      {SLOTS.map((i) => (
        <View key={i} style={size ? { width: size, height: size } : styles.share}>
          <Star3D
            size="100%"
            gradientId={`note-star-${i}`}
            palette={i < STARS_BY_TONE[tone] ? STAR_PALETTE_BY_TONE[tone] : STAR_EMPTY_PALETTE}
          />
        </View>
      ))}
    </View>
  )
})

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  share: { flex: 1, aspectRatio: 1 },
})
