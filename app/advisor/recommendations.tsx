/**
 * « Voir plus » sous une réponse de Perle.
 *
 * Reçoit les critères (ingredients CSV + form) via les params, récupère jusqu'à
 * 50 produits sûrs (sans ce qu'elle évite), et les affiche sur deux colonnes
 * (10, puis +10…). Toucher un produit ouvre sa fiche. Retour → revient dans la
 * conversation (l'écran advisor reste monté dans la pile).
 */
import { useEffect, useMemo, useState, type FC } from 'react'
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useQueryClient } from '@tanstack/react-query'

import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { ROUTES } from '@/constants/routes'
import { PaperGrain } from '@/components/design/PaperGrain'
import { QuietButton } from '@/components/design/QuietButton'
import { PageTop } from '@/components/shared/PageTop'
import { ProcessingOverlay } from '@/components/shared/ProcessingOverlay'
import { ProductMiniCard } from '@/components/shared/ProductMiniCard'
import { useProfile } from '@/hooks/useProfile'
import { useLaunchAlternative } from '@/hooks/useLaunchAlternative'
import { fetchAdvisorRecommendations } from '@/lib/advisor/recommendations'
import { avoidFor } from '@/lib/analysis/refusedWords'
import { prefetchProductsAnalyses } from '@/lib/analysis/eanAnalysisPrefetch'
import type { AlternativeProduct } from '@/lib/analysis/alternativesFilter'

const PAGE = 10

const AdvisorRecommendationsScreen: FC = () => {
  const params = useLocalSearchParams<{ ingredients?: string; form?: string; exclude?: string }>()
  const router = useRouter()
  const qc = useQueryClient()
  const { restrictions, profile } = useProfile()
  const avoided = avoidFor(profile?.preferences)
  const { analyze, isAnalyzing } = useLaunchAlternative()

  const ingredients = useMemo(
    () => (params.ingredients ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    [params.ingredients],
  )
  const form = params.form && params.form.length > 0 ? params.form : null
  const exclude = useMemo(
    () => (params.exclude ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    [params.exclude],
  )

  const [all, setAll] = useState<AlternativeProduct[]>([])
  const [rawCount, setRawCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [shown, setShown] = useState(PAGE)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    void fetchAdvisorRecommendations({
      ingredients,
      form,
      exclude,
      restrictions,
      allergiesFreeform: avoided,
      limit: 50,
      fetchLimit: 50,
    })
      .then((res) => {
        if (!cancelled) {
          // La page « Voir plus » montre le set strict ; à défaut, le compromis relâché.
          const shownProducts = res.products.length > 0 ? res.products : (res.relaxation?.products ?? [])
          setAll(shownProducts)
          setRawCount(res.rawCount)
          // Préchargement lecture seule des premiers produits visibles (clic instantané).
          prefetchProductsAnalyses(qc, shownProducts.map((p) => p.ean), 8)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.ingredients, params.form, params.exclude, restrictions])

  const back = () => {
    if (router.canGoBack()) router.back()
    else router.replace(ROUTES.ADVISOR.INDEX)
  }

  const visible = all.slice(0, shown)
  const hasMore = shown < all.length

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <PaperGrain />
      <PageTop onBack={back} title="Les produits trouvés par Perle" />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.rose} />
        </View>
      ) : visible.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.emptyText}>
            {rawCount > 0
              ? 'Des produits vont avec ta demande, mais chacun contient un ingrédient que tu évites.'
              : 'Aucun produit sûr ne va avec ce besoin. Demande-le autrement à Perle.'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(p) => p.ean}
          numColumns={2}
          columnWrapperStyle={styles.column}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <View style={styles.cell}>
              <ProductMiniCard product={item} disabled={isAnalyzing} onPress={() => void analyze(item)} />
            </View>
          )}
          ListFooterComponent={
            hasMore ? <QuietButton label="Voir plus" onPress={() => setShown((n) => n + PAGE)} style={styles.more} /> : null
          }
        />
      )}

      <ProcessingOverlay visible={isAnalyzing} />
    </SafeAreaView>
  )
}

export default AdvisorRecommendationsScreen

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  emptyText: { ...typography.body, color: colors.inkMuted, textAlign: 'center' },
  listContent: { paddingHorizontal: spacing.base, paddingBottom: spacing['2xl'], gap: spacing.md },
  column: { gap: spacing.md },
  // La moitié de la ligne, même quand la dernière carte est seule.
  cell: { flex: 1, maxWidth: '50%' },
  more: { alignSelf: 'center', minWidth: 160, marginTop: spacing.sm },
})

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
