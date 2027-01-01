/**
 * La carte qui monte sous la caméra dès qu'un produit du catalogue est reconnu, SANS
 * lancer l'analyse complète : quel produit, sa note, et le bouton qui l'ouvre.
 *
 * Une seule note, avec les mêmes étoiles et le même mot que sa fiche, et un seul bouton.
 * « Partager » attend sur la fiche : on ne partage pas un produit qu'on n'a pas ouvert.
 *
 * 100% instantané : toutes les données viennent d'une seule lecture catalogue
 * renvoyée par `product-by-barcode` (champ `preview`). Aucun calcul lourd ici.
 */
import { memo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'

import { ProductTile } from '@/components/offer/ProductTile'
import { QualityStars } from '@/components/onboarding/flow/product'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { applyColorCap, scoreLabelFromScore } from '@/lib/analysis/scoreCap'
import { verdictToneFromScore } from '@/lib/essentiel/engine'

export type ScanPreview = {
  ean: string
  brand: string | null
  name: string | null
  category: string | null
  score: number | null
  scoreTone: string | null
  scoreLabel: string | null
  countOrange: number
  countRouge: number
  imageUrl: string | null
}

interface Props {
  preview: ScanPreview
  /** « Voir le produit » → lance l'analyse complète + navigue. */
  onSeeProduct: () => void
  /** Ferme la carte et réarme le scanner. */
  onClose: () => void
}

export const ScanPreviewCard = memo(function ScanPreviewCard({ preview, onSeeProduct, onClose }: Props) {
  // MÊME plafond couleur que la recherche, les alternatives et la fiche produit :
  // un produit porte la même note partout.
  const score =
    preview.score === null ? null : applyColorCap(preview.score, preview.countOrange ?? 0, preview.countRouge ?? 0)
  const name = preview.name ?? 'Produit'

  return (
    <Animated.View
      key={preview.ean}
      entering={FadeInDown.duration(280).reduceMotion(ReduceMotion.System)}
      style={styles.card}
    >
      <View style={styles.row}>
        <Pressable
          onPress={onSeeProduct}
          haptic="primary"
          style={styles.product}
          accessibilityRole="button"
          accessibilityLabel={['Voir', preview.brand, name].filter(Boolean).join(' ')}
        >
          <ProductTile imageUrl={preview.imageUrl} score={null} size={76} on="white" />
          <View style={styles.texts}>
            {preview.brand ? (
              <Text style={styles.brand} numberOfLines={1}>
                {preview.brand}
              </Text>
            ) : null}
            <Text style={styles.name} numberOfLines={2}>
              {name}
            </Text>
            {score === null ? (
              <Text style={styles.brand}>Pas encore noté</Text>
            ) : (
              <QualityStars
                size={19}
                quality={{ starTone: verdictToneFromScore(score), scoreLabel: scoreLabelFromScore(score) }}
              />
            )}
          </View>
        </Pressable>
        <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Fermer">
          <Ionicons name="close" size={22} color={colors.inkMuted} />
        </Pressable>
      </View>

      <PrimaryButton compact label="Voir le produit" onPress={onSeeProduct} />
    </Animated.View>
  )
})

const styles = StyleSheet.create({
  card: { gap: spacing.base, padding: spacing.base, borderRadius: radius.card, backgroundColor: colors.surface },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  product: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 14 },
  texts: { flex: 1, minWidth: 0, gap: 3 },
  brand: { ...typography.xsMedium, color: colors.inkMuted },
  name: { fontFamily: fontFamilies.bold, fontSize: 18, lineHeight: 23, letterSpacing: -0.3, color: colors.ink },
  // Dans le coin : 44 points à toucher, sans pousser le nom du produit.
  close: { width: 44, height: 44, marginTop: -8, marginRight: -8, alignItems: 'center', justifyContent: 'center' },
})
