/**
 * DashboardScreen (onglet Accueil).
 *
 * Refait le 01/01/2027 (`OFFRE.md`, idée 11 : 45 % des comptes ne font rien la première
 * semaine). Dans l'ordre : ce qu'il lui reste à faire et UN bouton (`PlanCard`), ses
 * derniers produits, les trois autres portes (routine, Perle, promesses), puis ce qui
 * se lit sans but précis : pépites, astuce, quiz. Aucune tuile vide.
 *
 * Salutation STATIQUE « Bonjour {firstName} 👋 » + filet (#c5ccd6) + une BARRE
 * DE RECHERCHE à placeholder animé « machine à écrire » (noms de produits qui
 * s'écrivent/s'effacent), fixes en haut.
 *
 * Données via react-query (enabled si user). ScrollView + pull-to-refresh.
 * Apparition animée via Reveal, fond uni via BackgroundGlow.
 */

import { type FC, useCallback, useMemo, useRef, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native'
import { useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { ROUTES } from '@/constants/routes'
import { CHECKED_PRODUCTS_KEY } from '@/lib/offer/keys'
import { tipsForCarousel } from '@/lib/tips'
import { BackgroundGlow } from '@/components/design/BackgroundGlow'
import { Reveal } from '@/components/design/Reveal'
import { ScreenHeader } from '@/components/shared/ScreenHeader'
import { DailyPicksCard } from '@/components/home/DailyPicksCard'
import { HomeTools } from '@/components/home/HomeTools'
import { RecentProducts } from '@/components/home/RecentProducts'
import { SearchPromptBar } from '@/components/home/SearchPromptBar'
import { TipCarousel } from '@/components/home/TipCarousel'
import { WeeklyPicksCard } from '@/components/home/WeeklyPicksCard'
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

  const tips = useMemo(() => tipsForCarousel(12), [])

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

  const scrollRef = useRef<ScrollView>(null)
  const greetingName = firstName?.trim()

  return (
    <View style={styles.root}>
      <BackgroundGlow />

      {/* En-tête commun : titre + CreditsPill + filet. La barre de recherche y est
          posée (`below`) : elle reste fixe en haut quand on fait défiler (28/09/2026). */}
      <ScreenHeader
        title={greetingName ? `Bonjour ${greetingName} 👋` : 'Bienvenue 👋'}
        below={
          // Barre de recherche à placeholder animé (noms de produits qui
          // s'écrivent/s'effacent). Au tap → recherche produit dédiée.
          <SearchPromptBar
            onPress={() =>
              router.push({ pathname: ROUTES.TABS.SCAN, params: { mode: 'search' } })
            }
          />
        }
      />

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.content,
          { paddingTop: spacing.base, paddingBottom: insets.bottom + TAB_CONTENT_BOTTOM },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.rose} />
        }
      >
        <Reveal stagger={70}>
          {/* Ce qu'il lui reste, et le seul bouton rose de l'écran. */}
          <PlanCard where="home" />
          <RecentProducts />
          <HomeTools onPromise={() => setChooserOpen(true)} />

          {/* Pépites du jour (produits choisis pour son profil) */}
          {config.flag_weekly_picks && <WeeklyPicksCard />}

          <View style={styles.section}>
            <TipCarousel tips={tips} />
          </View>

          {/* Quiz et idées reçues du jour */}
          <View style={styles.section}>
            <DailyPicksCard
              onReveal={() => scrollRef.current?.scrollToEnd({ animated: true })}
            />
          </View>
        </Reveal>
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
  },
  section: {
    marginTop: spacing.xl,
  },
})

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
