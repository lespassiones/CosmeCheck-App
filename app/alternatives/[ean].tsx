/**
 * Page « Tout le rayon » : les produits mieux notés que le sien, sur deux colonnes.
 *
 * Reçoit l'EAN du produit courant, affiche d'abord 15 produits, puis « Voir plus »
 * charge les 10 suivants. Même filtrage (ce qu'elle évite, son profil) et même carte
 * que les propositions de Perle.
 *
 * Elle s'ouvre avec Premium, ou depuis une analyse faite avant la nouvelle règle
 * (`from`, l'identifiant de cette analyse). Aucun bouton n'y mène autrement ; un vieux
 * lien montre une page fermée, jamais une liste ouverte par erreur.
 */
import { useEffect, useState, type FC } from 'react'
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams, useRouter } from 'expo-router'

import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { ROUTES } from '@/constants/routes'
import { PaperGrain } from '@/components/design/PaperGrain'
import { QuietButton } from '@/components/design/QuietButton'
import { PageTop } from '@/components/shared/PageTop'
import { ProcessingOverlay } from '@/components/shared/ProcessingOverlay'
import { ProductMiniCard } from '@/components/shared/ProductMiniCard'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { useAlternatives } from '@/hooks/useAlternatives'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useLaunchAlternative } from '@/hooks/useLaunchAlternative'
import { useProfile } from '@/hooks/useProfile'
import { phCapture } from '@/lib/analytics/posthog'
import { openOffer } from '@/lib/offer/openOffer'
import { madeBefore } from '@/lib/offer/replacementAccess'
import { AISLE_CLOSED, BETTER } from '@/lib/offer/words'
import { getCachedAnalysisRow } from '@/lib/storage/session'

const INITIAL_COUNT = 15
const STEP = 10

/** `null` : on ne sait pas encore. */
function useAisleOpen(from: string | undefined): boolean | null {
  const premium = useIsPremium()
  const { profile } = useProfile()
  const [madeAt, setMadeAt] = useState<string | null | undefined>(from ? undefined : null)
  useEffect(() => {
    if (!from) return
    void getCachedAnalysisRow(from)
      .then((row) => setMadeAt(row?.created_at ?? null))
      .catch(() => setMadeAt(null))
  }, [from])
  if (premium) return true
  return profile && madeAt !== undefined ? madeBefore(profile.preferences, madeAt) : null
}

const Closed: FC = () => {
  useEffect(() => phCapture('lock_viewed', { source: 'replacement' }), [])
  return (
    <View style={styles.closed}>
      <Text style={styles.closedText}>{AISLE_CLOSED}</Text>
      <PrimaryButton
        label={BETTER.open('better', 2)}
        onPress={() => {
          phCapture('lock_tapped', { source: 'replacement' })
          openOffer('replacement')
        }}
      />
    </View>
  )
}

const AlternativesScreen: FC = () => {
  const { ean, from } = useLocalSearchParams<{ ean: string; from?: string }>()
  const open = useAisleOpen(from)
  const router = useRouter()
  const { analyze, isAnalyzing } = useLaunchAlternative()
  // Pas de `sourceIngredients` ici : le hook lit `ingredients_text` de la ligne
  // catalogue de cet EAN (déjà chargée pour la catégorie) pour le filtre de forme
  // galénique (même formule d'abord, jamais une forme opposée).
  const { products, isInitialLoading, isLoadingMore, hasMore, isEmpty, loadMore } =
    useAlternatives({ ean, enabled: open === true, initialCount: INITIAL_COUNT, step: STEP })

  const back = () => {
    if (router.canGoBack()) router.back()
    else router.replace(ROUTES.TABS.HOME)
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <PaperGrain />
      <PageTop onBack={back} title="Tout le rayon" />

      {open === false ? (
        <Closed />
      ) : open === null || isInitialLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.rose} />
        </View>
      ) : isEmpty || products.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.emptyText}>
            Rien de mieux dans ce rayon sans ce que tu évites. Reviens plus tard : on ajoute des produits.
          </Text>
        </View>
      ) : (
        <FlatList
          data={products}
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
            hasMore ? (
              <QuietButton
                label={isLoadingMore ? 'Je cherche…' : 'Voir plus'}
                onPress={loadMore}
                disabled={isLoadingMore}
                style={styles.more}
              />
            ) : null
          }
        />
      )}

      <ProcessingOverlay visible={isAnalyzing} />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  closed: { paddingHorizontal: spacing.base, paddingTop: spacing.sm, gap: spacing.lg },
  closedText: { ...typography.body, color: colors.ink },
  emptyText: { ...typography.body, color: colors.inkMuted, textAlign: 'center' },
  listContent: { paddingHorizontal: spacing.base, paddingBottom: spacing['2xl'], gap: spacing.md },
  column: { gap: spacing.md },
  // La moitié de la ligne, même quand la dernière carte est seule.
  cell: { flex: 1, maxWidth: '50%' },
  more: { alignSelf: 'center', minWidth: 160, marginTop: spacing.sm },
})

export default AlternativesScreen

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
