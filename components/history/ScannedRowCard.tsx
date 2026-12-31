/**
 * ScannedRowCard : un produit scanné dont la fiche n'a jamais été ouverte.
 *
 * Volontairement plus légère que la carte d'une analyse (un filet au lieu d'une
 * ombre, pas d'anneau ni de menu) : on distingue d'un coup d'œil ce qu'on a
 * seulement scanné de ce qu'on a étudié. Un appui ouvre la fiche.
 */
import { memo } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'

import { HistoryStars, starsLabel } from '@/components/history/HistoryStars'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import type { ScannedProductInfo } from '@/lib/history/scanPages'

interface Props {
  product: ScannedProductInfo
  /** La fiche est en train de s'ouvrir. */
  opening: boolean
  onOpen: (product: ScannedProductInfo) => void
}

export const ScannedRowCard = memo(function ScannedRowCard({ product, opening, onOpen }: Props) {
  const { brand, name, imageUrl, score } = product
  return (
    <Pressable
      onPress={() => onOpen(product)}
      style={styles.card}
      accessibilityRole="button"
      accessibilityLabel={[brand, name, starsLabel(score)].filter(Boolean).join(', ')}
      accessibilityHint="Ouvre la fiche du produit"
      accessibilityState={{ busy: opening }}
    >
      <View style={styles.photo}>
        {imageUrl ? (
          <Image
            source={{ uri: imageUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={150}
            accessibilityIgnoresInvertColors
          />
        ) : (
          <Ionicons name="image-outline" size={24} color={colors.inkLight} />
        )}
      </View>

      <View style={styles.main}>
        {brand ? (
          <Text style={styles.brand} numberOfLines={1}>
            {brand}
          </Text>
        ) : null}
        <Text style={styles.name} numberOfLines={2}>
          {name}
        </Text>
        <HistoryStars score={score} style={styles.stars} />
      </View>

      <View style={styles.trailing}>
        {opening ? (
          <ActivityIndicator size="small" color={colors.rose} />
        ) : (
          <Ionicons name="chevron-forward" size={18} color={colors.inkLight} />
        )}
      </View>
    </Pressable>
  )
})

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: 84,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  // Collée aux bords, comme sur la carte d'une analyse.
  photo: {
    width: 64,
    backgroundColor: colors.gray100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  main: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingLeft: spacing.md,
  },
  brand: { ...typography.xs, color: colors.inkMuted },
  name: { ...typography.smallSemiBold, color: colors.ink },
  stars: { marginTop: 6 },
  // Largeur fixe : le texte ne bouge pas quand la flèche devient une attente.
  trailing: { width: 40, alignItems: 'center', justifyContent: 'center' },
})
