/**
 * Un produit de sa routine et ce qu'elle peut mettre à la place : le sien à gauche, le
 * mieux à droite, avec les deux scores calculés pareil. Affichage seulement.
 */
import { type FC } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'

import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { scoreColor } from '@/components/offer/ProductTile'
import { InciLine } from '@/components/shared/InciLine'
import type { AlternativeProduct } from '@/lib/analysis/alternativesFilter'
import { MINE_LABEL, betterLabel, scoreText } from '@/lib/offer/words'

interface Props {
  productTitle: string
  productScore: number
  /** Photo du produit de la routine (catalogue), sinon placeholder. */
  productImageUrl?: string | null
  alternative: AlternativeProduct
  alternativeScore: number
  personal: boolean
  reason?: string | null
  keeping: boolean
  /** Comparaison en cours de préparation (crée l'analyse alt + débit) → spinner sur le lien. */
  comparing: boolean
  /** Déjà ajouté en favori → bouton verrouillé (anti-doublon). */
  kept: boolean
  onKeep: () => void
  onCompare: () => void
  onOpenAlternative: () => void
}

export const SuggestionCard: FC<Props> = ({
  productTitle,
  productScore,
  productImageUrl,
  alternative,
  alternativeScore,
  personal,
  reason,
  keeping,
  comparing,
  kept,
  onKeep,
  onCompare,
  onOpenAlternative,
}) => {
  const altTitle = alternative.name ?? 'Alternative'
  return (
    <View style={styles.card}>
      {/* Avant → Après */}
      <View style={styles.compareRow}>
        <View style={styles.side}>
          <Text style={styles.label}>{MINE_LABEL}</Text>
          {productImageUrl ? (
            <Image
              source={{ uri: productImageUrl }}
              style={styles.thumb}
              contentFit="contain"
              cachePolicy="memory-disk"
              transition={120}
            />
          ) : (
            <View style={styles.thumbPlaceholder}>
              <Ionicons name="cube-outline" size={26} color={colors.inkLight} />
            </View>
          )}
          <Text style={styles.sideTitle} numberOfLines={2}>{productTitle}</Text>
          <Text style={[styles.score, { color: scoreColor(productScore) }]}>{scoreText(productScore, personal)}</Text>
        </View>

        <View style={styles.arrowWrap}>
          <Ionicons name="arrow-forward" size={20} color={colors.rose} />
        </View>

        <Pressable style={styles.side} onPress={onOpenAlternative} accessibilityRole="button">
          <Text style={styles.label}>{betterLabel(personal)}</Text>
          {alternative.imageUrl ? (
            <Image
              source={{ uri: alternative.imageUrl }}
              style={styles.thumb}
              contentFit="contain"
              cachePolicy="memory-disk"
              transition={120}
            />
          ) : (
            <View style={styles.thumbPlaceholder}>
              <Ionicons name="leaf-outline" size={26} color={colors.success} />
            </View>
          )}
          <Text style={styles.sideTitle} numberOfLines={2}>{altTitle}</Text>
          <Text style={[styles.score, { color: scoreColor(alternativeScore) }]}>{scoreText(alternativeScore, personal)}</Text>
        </Pressable>
      </View>

      {reason ? <InciLine text={reason} size={15} style={styles.reason} /> : null}

      {/* Bouton garder en favori (verrouillé une fois ajouté → anti-doublon) */}
      <Pressable
        style={[styles.keepBtn, kept && styles.keepBtnDone, (keeping || comparing) && styles.keepBtnDisabled]}
        onPress={onKeep}
        haptic="primary"
        disabled={keeping || comparing || kept}
        accessibilityRole="button"
      >
        {keeping ? (
          <ActivityIndicator color={colors.surface} size="small" />
        ) : kept ? (
          <>
            <Ionicons name="checkmark-circle" size={17} color={colors.surface} />
            <Text style={styles.keepText}>Ajouté en favori</Text>
          </>
        ) : (
          <>
            <Ionicons name="bookmark" size={16} color={colors.surface} />
            <Text style={styles.keepText}>Garder en favori</Text>
          </>
        )}
      </Pressable>
      <Pressable
        onPress={onCompare}
        hitSlop={8}
        style={[styles.linkWrap, (comparing || keeping) && styles.keepBtnDisabled]}
        disabled={comparing || keeping}
      >
        {comparing ? (
          <ActivityIndicator size="small" color={colors.inkMuted} />
        ) : (
          <Ionicons name="git-compare-outline" size={13} color={colors.inkMuted} />
        )}
        <Text style={styles.link}>{comparing ? 'Préparation…' : 'Comparer les deux produits'}</Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.lg,
    shadowColor: '#0F172A',
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 6,
  },
  reason: { ...typography.small, color: colors.ink, textAlign: 'center', marginTop: spacing.base },
  label: { ...typography.xsSemiBold, color: colors.inkMuted },
  score: { ...typography.h3 },
  compareRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  side: { flex: 1, alignItems: 'center', gap: spacing.sm },
  arrowWrap: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.surface, marginTop: 50,
    shadowColor: '#0F172A', shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  thumb: { width: 104, height: 158, borderRadius: radius.md },
  thumbPlaceholder: {
    width: 104, height: 158, borderRadius: radius.md, backgroundColor: colors.gray100,
    alignItems: 'center', justifyContent: 'center',
  },
  sideTitle: { ...typography.xsSemiBold, color: colors.ink, textAlign: 'center', minHeight: 34 },
  keepBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    backgroundColor: colors.rose, borderRadius: radius.full, paddingVertical: spacing.md,
    marginTop: spacing.lg, minHeight: 50,
  },
  keepBtnDone: { backgroundColor: colors.success },
  keepBtnDisabled: { opacity: 0.6 },
  keepText: { ...typography.button, color: colors.surface },
  linkWrap: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'center', marginTop: spacing.md },
  link: { ...typography.xsSemiBold, color: colors.inkMuted, textDecorationLine: 'underline' },
})
