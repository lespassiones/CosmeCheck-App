/**
 * WeeklyPicksCard — « Pépites du jour » sur le dashboard (rotation quotidienne).
 *
 * PAS de bloc/carte englobante : un simple en-tête + un carrousel horizontal
 * PLEINE LARGEUR (les cartes débordent jusqu'aux bords de l'écran et défilent
 * librement, façon Uber Eats). Sélection déterministe personnalisée
 * (useWeeklyPicks), 0 crédit. Tap -> lance/ouvre l'analyse du produit.
 * Pastille only, jamais de note chiffrée.
 *
 * Full-bleed : le composant compense le padding horizontal du parent via une
 * marge négative (EDGE) et re-applique ce padding dans le contentContainer, pour
 * que la 1re carte s'aligne sur le contenu tout en laissant le carrousel filer
 * jusqu'aux bords.
 */

import { type FC } from 'react'
import { FlatList, StyleSheet, Text, View } from 'react-native'
import { useRouter } from 'expo-router'

import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { ROUTES } from '@/constants/routes'
import { QuietButton } from '@/components/design/QuietButton'
import { ProductMiniCard } from '@/components/shared/ProductMiniCard'
import { useWeeklyPicks } from '@/hooks/useWeeklyPicks'
import { useLaunchAlternative } from '@/hooks/useLaunchAlternative'

const CARD_W = 150
/** Padding horizontal du dashboard à compenser pour le full-bleed. */
const EDGE = spacing.base

export const WeeklyPicksCard: FC = () => {
  const router = useRouter()
  const { picks, isLoading, isEmptyProfile } = useWeeklyPicks(true)
  const { analyze, isAnalyzing } = useLaunchAlternative()

  // Rien pour elle aujourd'hui : pas de titre au-dessus d'un vide.
  if (!isLoading && !isEmptyProfile && picks.length === 0) return null

  return (
    <View style={styles.section}>
      <Text style={styles.title} accessibilityRole="header">
        Pépites du jour
      </Text>

      {isLoading ? (
        <View style={[styles.row, styles.bleed]}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.skeleton} />
          ))}
        </View>
      ) : isEmptyProfile ? (
        <View style={styles.emptyWrap}>
          <Text style={styles.emptyText}>
            Complète ton profil beauté pour découvrir tes pépites personnalisées.
          </Text>
          <QuietButton label="Compléter mon profil" onPress={() => router.push(ROUTES.PROFILE.INDEX)} />
        </View>
      ) : (
        <FlatList
          horizontal
          data={picks}
          keyExtractor={(p) => p.ean}
          showsHorizontalScrollIndicator={false}
          style={styles.bleed}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <ProductMiniCard
              product={item}
              disabled={isAnalyzing}
              onPress={() => void analyze(item)}
              width={CARD_W}
            />
          )}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.xl },
  title: { ...typography.cardTitle, color: colors.ink, marginBottom: spacing.sm, paddingHorizontal: spacing.xs },
  // Full-bleed : déborde le padding horizontal du dashboard.
  bleed: { marginHorizontal: -EDGE },
  listContent: { gap: spacing.md, paddingHorizontal: EDGE, paddingVertical: spacing.xs },
  row: { flexDirection: 'row', gap: spacing.md, paddingHorizontal: EDGE },
  skeleton: {
    width: CARD_W,
    height: 205,
    borderRadius: radius.lg,
    backgroundColor: colors.gray100,
  },
  emptyWrap: { gap: spacing.md, paddingHorizontal: spacing.xs },
  emptyText: { ...typography.body, lineHeight: 22, color: colors.inkMuted },
})
