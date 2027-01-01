/**
 * DashboardScreen (onglet Accueil) : où elle en est, et quoi faire maintenant.
 *
 * Cinq blocs, dans l'ordre (01/01/2027, `DESIGN-EPURE.md`) : chercher un produit ; ce
 * qu'il lui reste à faire et LE bouton rose (`PlanCard`) ; ce qu'il y a de neuf
 * aujourd'hui (`Today`) ; ses derniers produits ; les trois autres portes. Rien n'y
 * bouge tout seul, rien n'y est montré deux fois.
 *
 * Le bas attend que ses produits soient lus : rien ne saute sous son doigt.
 */

import { type FC, useCallback, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { ROUTES } from '@/constants/routes'
import { CHECKED_PRODUCTS_KEY } from '@/lib/offer/keys'
import { BackgroundGlow } from '@/components/design/BackgroundGlow'
import { Reveal } from '@/components/design/Reveal'
import { ScreenHeader } from '@/components/shared/ScreenHeader'
import { HomeTools } from '@/components/home/HomeTools'
import { RecentProducts, useRecentProducts } from '@/components/home/RecentProducts'
import { SearchPromptBar } from '@/components/home/SearchPromptBar'
import { Today } from '@/components/home/Today'
import { PlanCard } from '@/components/offer/PlanCard'
import { PromesseChooserSheet } from '@/components/promesses/PromesseChooserSheet'
import { useAppConfig } from '@/hooks/useAppConfig'
import { useAuth } from '@/hooks/useAuth'
import { useProfile } from '@/hooks/useProfile'
import { TAB_CONTENT_BOTTOM } from '@/components/navigation/BottomTabBar'

const DashboardScreen: FC = () => {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const { firstName } = useProfile()
  const { config } = useAppConfig()
  const userId = user?.id ?? null

  const [refreshing, setRefreshing] = useState(false)
  const [chooserOpen, setChooserOpen] = useState(false)

  const onRefresh = useCallback(async () => {
    if (!userId) return
    setRefreshing(true)
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: [CHECKED_PRODUCTS_KEY] }),
        queryClient.invalidateQueries({ queryKey: ['routine', userId] }),
        queryClient.invalidateQueries({ queryKey: ['credits', userId] }),
      ])
    } finally {
      setRefreshing(false)
    }
  }, [queryClient, userId])

  const recent = useRecentProducts()
  const greetingName = firstName?.trim()

  return (
    <View style={styles.root}>
      <BackgroundGlow />

      {/* La recherche est dans l'en-tête : elle reste en haut quand on fait défiler. */}
      <ScreenHeader
        title={greetingName ? `Bonjour ${greetingName}` : 'Bienvenue'}
        below={
          <SearchPromptBar onPress={() => router.push({ pathname: ROUTES.TABS.SCAN, params: { mode: 'search' } })} />
        }
      />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + TAB_CONTENT_BOTTOM }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.rose} />
        }
      >
        <Reveal stagger={60}>
          <PlanCard where="home" />
          <Today nugget={config.flag_weekly_picks} />
        </Reveal>
        {recent.ready ? (
          <Reveal stagger={60}>
            <RecentProducts list={recent.list} toCheck={recent.toCheck} />
            <HomeTools onPromise={() => setChooserOpen(true)} />
          </Reveal>
        ) : null}
      </ScrollView>

      <PromesseChooserSheet
        visible={chooserOpen}
        onClose={() => setChooserOpen(false)}
        returnTo={ROUTES.TABS.HOME}
      />
    </View>
  )
}

export default DashboardScreen

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
  },
})

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
