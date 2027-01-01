/**
 * Ce qui fait la note de sa routine : comment elle se calcule, ce qui revient le plus dans
 * ses produits, et les parfums à allergie présents dans plusieurs d'entre eux.
 */
import type { FC } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'

import { PaperGrain } from '@/components/design/PaperGrain'
import { WhiteCard } from '@/components/design/WhiteCard'
import { RoutineNoteCard } from '@/components/routine/RoutineNoteCard'
import { TagExposureBar } from '@/components/routine/TagExposureBar'
import { PageTop } from '@/components/shared/PageTop'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { useRoutineNote } from '@/hooks/useRoutineNote'

/** Au-delà, la liste ne dit plus rien. */
const MOST = 8

const ExpositionScreen: FC = () => {
  const insets = useSafeAreaInsets()
  const { isLoading, products, metrics, note } = useRoutineNote()
  const most = metrics.tagExposure.slice(0, MOST)
  const twice = metrics.allergenOverlap

  return (
    <View style={styles.root}>
      <PaperGrain />
      <SafeAreaView style={styles.inside} edges={['top']}>
        <PageTop
          title="Ta note en détail"
          onBack={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.TABS.ROUTINE))}
        />
        {isLoading ? (
          <ActivityIndicator color={colors.rose} style={styles.waiting} />
        ) : !note ? (
          <Text style={styles.none}>Ajoute des produits à ta routine pour voir sa note.</Text>
        ) : (
          <ScrollView
            contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing['3xl'] }]}
            showsVerticalScrollIndicator={false}
          >
            <RoutineNoteCard
              note={note}
              how={products.length > 1 ? "C'est la moyenne de leurs notes. Ceux de tous les jours comptent plus." : undefined}
            />

            <WhiteCard>
              <Text style={styles.title} accessibilityRole="header">
                Ce qui revient le plus
              </Text>
              {most.length === 0 ? (
                <View style={styles.good}>
                  <Ionicons name="checkmark-circle" size={20} color={colors.success} />
                  <Text style={styles.goodText}>Rien à surveiller dans tes produits.</Text>
                </View>
              ) : (
                <>
                  <Text style={styles.text}>Combien de fois par jour, tous tes produits réunis.</Text>
                  <View style={styles.list}>
                    {most.map((t, i) => (
                      <TagExposureBar
                        key={t.tag}
                        label={t.label}
                        count={t.cumulativeCount}
                        max={most[0].cumulativeCount || 1}
                        colorSegments={t.colorSegments}
                        index={i}
                      />
                    ))}
                  </View>
                </>
              )}
            </WhiteCard>

            {twice.length > 0 ? (
              <WhiteCard>
                <Text style={styles.title} accessibilityRole="header">
                  Parfums à allergie, en double
                </Text>
                <Text style={styles.text}>Connus pour faire réagir certaines peaux, ils sont dans plusieurs de tes produits.</Text>
                <View style={styles.list}>
                  {twice.map((a) => (
                    <View key={a.inciName} style={styles.allergen} accessible>
                      <Text style={styles.allergenName}>{a.label}</Text>
                      <Text style={styles.allergenCount}>{`${a.productCount} produits`}</Text>
                    </View>
                  ))}
                </View>
              </WhiteCard>
            ) : null}
          </ScrollView>
        )}
      </SafeAreaView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  inside: { flex: 1 },
  waiting: { paddingTop: spacing['3xl'] },
  none: { ...typography.small, color: colors.inkMuted, textAlign: 'center', padding: spacing['2xl'] },
  content: { paddingHorizontal: spacing.base, gap: spacing.base },
  title: { ...typography.cardTitle, color: colors.ink },
  text: { ...typography.small, color: colors.inkMuted, marginTop: spacing.xs },
  list: { marginTop: spacing.md },
  good: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: spacing.md },
  goodText: { ...typography.small, color: colors.ink, flexShrink: 1 },
  allergen: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderMuted,
  },
  allergenName: { ...typography.smallMedium, color: colors.ink, flexShrink: 1 },
  allergenCount: { ...typography.small, color: colors.inkMuted },
})

export default ExpositionScreen

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
