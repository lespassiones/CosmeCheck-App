/**
 * DashboardScreen (onglet Accueil) : où elle en est, et quoi faire maintenant.
 *
 * L'ordre est celui de Brian (01/01/2027, `DESIGN-EPURE.md`) : chercher un produit ; ce
 * qu'il lui reste à faire et LE bouton rose (`PlanCard`) ; les produits trouvés pour ses
 * objectifs (`GoalsCard`) ; « Vérifie ta compatibilité » ;
 * « Est-ce qu'il tient sa promesse ? » ; et tout en bas le questionnaire « Vrai ou faux »,
 * entier. Les pépites du jour passent juste avant lui, quand le serveur l'allume. La routine a
 * son onglet. Rien n'y bouge tout seul, rien n'y est montré deux fois.
 *
 * Le bas attend que ses produits soient lus : rien ne saute sous son doigt.
 */

import { type FC, useCallback, useRef, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { ROUTES } from '@/constants/routes'
import { CHECKED_PRODUCTS_KEY } from '@/lib/offer/keys'
import { PaperGrain } from '@/components/design/PaperGrain'
import { Reveal } from '@/components/design/Reveal'
import { ScreenHeader } from '@/components/shared/ScreenHeader'
import { DailyPicksCard } from '@/components/home/DailyPicksCard'
import { GoalsCard } from '@/components/home/GoalsCard'
import { Nugget } from '@/components/home/Nugget'
import { PromiseDoor } from '@/components/home/PromiseDoor'
import { RecentProducts, useRecentProducts } from '@/components/home/RecentProducts'
import { SearchPromptBar } from '@/components/home/SearchPromptBar'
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
  const scrollRef = useRef<ScrollView>(null)
  const greetingName = firstName?.trim()

  return (
    <View style={styles.root}>
      <PaperGrain />
      {/* La recherche est dans l'en-tête : elle reste en haut quand on fait défiler. */}
      <ScreenHeader
        title={greetingName ? `Bonjour ${greetingName}` : 'Bienvenue'}
        below={
          <SearchPromptBar onPress={() => router.push({ pathname: ROUTES.TABS.SCAN, params: { mode: 'search' } })} />
        }
      />

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + TAB_CONTENT_BOTTOM }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.rose} />
        }
      >
        <Reveal>
          <PlanCard where="home" />
        </Reveal>
        <Reveal><GoalsCard /></Reveal>
        {recent.ready ? (
          <Reveal stagger={60}>
            <RecentProducts list={recent.list} personal={recent.personal} />
            <PromiseDoor onPress={() => setChooserOpen(true)} />
            <Nugget on={config.flag_weekly_picks} />
            <View style={styles.quiz}>
              {/* Tout en bas : la page descend pour montrer la réponse en entier. */}
              <DailyPicksCard onReveal={() => scrollRef.current?.scrollToEnd({ animated: true })} />
            </View>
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
  quiz: { marginTop: spacing.block },
})

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
