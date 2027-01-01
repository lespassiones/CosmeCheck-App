/** « Mes favoris » : ses produits gardés, d'où qu'ils viennent. Un toucher ouvre la fiche. */
import type { FC } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native'
import { router } from 'expo-router'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'

import { PaperGrain } from '@/components/design/PaperGrain'
import { WhiteCard } from '@/components/design/WhiteCard'
import { HistoryEmptyState } from '@/components/history/HistoryEmptyState'
import { MyProductLine } from '@/components/routine/MyProductLine'
import { PageTop } from '@/components/shared/PageTop'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { useFavorites } from '@/hooks/useFavorites'
import { useMyScores } from '@/hooks/useMyScores'

const FavorisScreen: FC = () => {
  const insets = useSafeAreaInsets()
  const { favorites, isLoading } = useFavorites()
  const scores = useMyScores()
  return (
    <View style={styles.root}>
      <PaperGrain />
      <SafeAreaView style={styles.inside} edges={['top']}>
        <PageTop
          title="Mes favoris"
          onBack={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.TABS.ROUTINE))}
        />
        {isLoading ? (
          <ActivityIndicator color={colors.rose} style={styles.waiting} />
        ) : favorites.length === 0 ? (
          <HistoryEmptyState
            icon="bookmark-outline"
            title="Aucun favori pour l'instant"
            text="Dans ton historique, touche les trois points d'un produit pour le garder ici."
            action="Voir mon historique"
            onAction={() => router.push(ROUTES.TABS.HISTORY)}
          />
        ) : (
          <ScrollView
            contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing['3xl'] }]}
            showsVerticalScrollIndicator={false}
          >
            <WhiteCard padding={0}>
              {favorites.map((fav, i) => (
                <MyProductLine
                  key={fav.id}
                  product={fav}
                  scores={scores}
                  divided={i > 0}
                  onPress={() => router.push(ROUTES.ANALYSE.DETAIL(fav.id))}
                />
              ))}
            </WhiteCard>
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
  content: { paddingHorizontal: spacing.base },
})

export default FavorisScreen

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
