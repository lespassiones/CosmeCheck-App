/**
 * QuizQuestionScreen : la question de la notification « Quiz du jour ».
 *
 * Ouverte au toucher de la notification (lien `/quiz/<id>`). Le serveur tire sa question
 * dans les siennes seulement, l'appli dans les siennes et les 1 000 embarquées : on
 * montre donc LA question annoncée, puis, une fois répondue, la suite du jour
 * (`DailyPicksCard`, même progression que sur l'accueil).
 *
 * Question introuvable (supprimée, hors ligne) : la suite du jour directement.
 */

import { type FC, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router, useLocalSearchParams } from 'expo-router'
import { useQuery } from '@tanstack/react-query'

import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { ROUTES } from '@/constants/routes'
import { BackgroundGlow } from '@/components/design/BackgroundGlow'
import { WhiteCard } from '@/components/design/WhiteCard'
import { DailyPicksCard } from '@/components/home/DailyPicksCard'
import { PickQuestion } from '@/components/home/PickQuestion'
import { PageTop } from '@/components/shared/PageTop'
import { DAILY_PICKS_QUERY_KEY, fetchDailyPicksCatalog } from '@/hooks/useDailyPicks'

const QuizQuestionScreen: FC = () => {
  const { id } = useLocalSearchParams<{ id: string }>()
  const [picked, setPicked] = useState<number | null>(null)
  const scrollRef = useRef<ScrollView>(null)

  // Même requête (clé et fonction) que l'accueil : aucun appel de plus s'il l'a déjà chargée.
  const { data, isLoading } = useQuery({
    queryKey: DAILY_PICKS_QUERY_KEY,
    staleTime: 24 * 60 * 60 * 1000,
    queryFn: fetchDailyPicksCatalog,
  })
  const item = useMemo(() => data?.find((it) => it.id === id) ?? null, [data, id])
  const showSeries = !isLoading && (!item || picked !== null)
  const toEnd = () => scrollRef.current?.scrollToEnd({ animated: true })

  return (
    <View style={styles.root}>
      <BackgroundGlow />
      <SafeAreaView style={styles.safe} edges={['top']}>
        <PageTop
          title="La question du jour"
          onBack={() => (router.canGoBack() ? router.back() : router.dismissTo(ROUTES.TABS.HOME))}
        />
        <ScrollView ref={scrollRef} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {isLoading ? (
            <View style={styles.center}>
              <ActivityIndicator color={colors.rose} />
            </View>
          ) : item ? (
            <WhiteCard padding={spacing.base}>
              <PickQuestion
                item={item}
                picked={picked}
                onPick={(i) => {
                  setPicked(i)
                  setTimeout(toEnd, 80)
                }}
              />
            </WhiteCard>
          ) : null}

          {showSeries ? (
            <View style={item ? styles.series : undefined}>
              {item ? (
                <Text style={styles.seriesTitle} accessibilityRole="header">
                  Encore une ?
                </Text>
              ) : null}
              <DailyPicksCard onReveal={toEnd} />
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </View>
  )
}

export default QuizQuestionScreen

export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1 },
  content: { paddingHorizontal: spacing.base, paddingTop: spacing.sm, paddingBottom: spacing['3xl'] },
  center: { paddingTop: spacing['3xl'], alignItems: 'center' },
  series: { marginTop: spacing.block },
  seriesTitle: { ...typography.cardTitle, color: colors.ink, marginBottom: spacing.md, paddingHorizontal: spacing.xs },
})
