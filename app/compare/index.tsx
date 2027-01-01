/**
 * Deux produits côte à côte : `/compare?ids=a,b`.
 *
 *   1. les deux, dessinés comme partout (photo, note, bande), et le mieux noté ;
 *   2. Perle dit lequel choisir (`CompareInsights`), quand on le lui demande ;
 *   3. le détail, derrière « Voir l'analyse complète » : ce qui fait baisser la note de
 *      chacun, et ce qui compte pour sa routine. Sans réponse de Perle, il est déjà là.
 *
 * Jamais de crash : analyses introuvables ou illisibles, un message et l'historique.
 */

import { Fragment, useCallback, useEffect, useMemo, useState, type FC, type ReactNode } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router, useLocalSearchParams } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'

import { CompareInsights, type CompareInsightsStatus } from '@/components/compare/CompareInsights'
import { PaperGrain } from '@/components/design/PaperGrain'
import { QuietButton } from '@/components/design/QuietButton'
import { Reveal } from '@/components/design/Reveal'
import { WhiteCard } from '@/components/design/WhiteCard'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { MyProductLine, readMyProduct, type MyProduct } from '@/components/routine/MyProductLine'
import { PageTop } from '@/components/shared/PageTop'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { useMyScores } from '@/hooks/useMyScores'
import { useRoutine } from '@/hooks/useRoutine'
import { traitColor } from '@/lib/analysis/colorWords'
import { displayTitle } from '@/lib/analysis/displayTitle'
import { parseAnalyseResponse } from '@/lib/analysis/types'
import { bestOf, compareAnalyses, shortenProductName, type CompareSide } from '@/lib/routine/compare'
import { buildCompareBonASavoir, routineOverlapSlugs } from '@/lib/routine/compareOverlap'
import { db } from '@/lib/supabase/client'
import { withTimeout } from '@/lib/utils/withTimeout'

type WatchTone = 'orange' | 'rouge'
interface WatchGroup {
  label: string
  tone: WatchTone
  count: number
}

/** Ses ingrédients orange et rouges, réunis par rôle : les rouges d'abord, puis les plus nombreux. */
function toWatch(side: CompareSide): WatchGroup[] {
  const groups = new Map<string, WatchGroup>()
  for (const item of side.result.items) {
    if (item.colorRating !== 'Orange' && item.colorRating !== 'Rouge') continue
    const label = item.primaryFunction ?? 'Autres'
    const group = groups.get(label) ?? { label, tone: 'orange' as WatchTone, count: 0 }
    group.count += 1
    if (item.colorRating === 'Rouge') group.tone = 'rouge'
    groups.set(label, group)
  }
  return [...groups.values()].sort((a, b) =>
    a.tone === b.tone ? b.count - a.count : a.tone === 'rouge' ? -1 : 1,
  )
}

/** Un produit de la comparaison : sa ligne, et sa liste lue. */
interface Side extends CompareSide {
  product: MyProduct
}

type LoadState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; a: Side; b: Side }

const CompareScreen: FC = () => {
  const params = useLocalSearchParams<{ ids?: string }>()
  const { items: routineItems } = useRoutine()
  const scores = useMyScores()
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  // Statut et produit conseillé, remontés par CompareInsights.
  const [insights, setInsights] = useState<{ status: CompareInsightsStatus; winner?: 'A' | 'B' }>({
    status: 'loading',
  })
  const [showFull, setShowFull] = useState(false)

  const ids = useMemo(
    () =>
      (params.ids ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [params.ids],
  )

  const load = useCallback(async () => {
    setState({ status: 'loading' })
    setShowFull(false)
    setInsights({ status: 'loading' })

    if (ids.length !== 2) {
      setState({ status: 'error', message: 'Choisis deux produits dans ton historique.' })
      return
    }

    try {
      const { data, error } = await withTimeout(
        Promise.resolve(
          db()
            .from('analyses')
            .select('id, name, product_label, score, brand, ean, result_json')
            .in('id', ids),
        ),
        12000,
        'Le chargement a pris trop de temps. Vérifie ta connexion et réessaie.',
      )
      if (error) throw error

      const rows = (data ?? []) as MyProduct[]
      // Dans l'ordre où elle les a choisis.
      const [a, b] = ids.map((id): Side | null => {
        const product = rows.find((r) => r.id === id)
        const result = product ? parseAnalyseResponse(product.result_json) : null
        return product && result
          ? { id: product.id, name: displayTitle(product, 'Analyse'), score: product.score, result, product }
          : null
      })
      if (!a || !b) {
        setState({ status: 'error', message: "Un des deux produits n'est plus dans ton historique." })
        return
      }
      setState({ status: 'ready', a, b })
    } catch (e) {
      setState({
        status: 'error',
        message: e instanceof Error ? e.message : 'Impossible de charger la comparaison.',
      })
    }
  }, [ids])

  useEffect(() => {
    void load()
  }, [load])

  /** Le même genre de note pour les deux : leurs scores « pour toi » si elle a vérifié les deux, sinon leurs étoiles. */
  const shown = useMemo(() => {
    if (state.status !== 'ready') return null
    const items = [readMyProduct(state.a.product), readMyProduct(state.b.product)]
    const hers = items.map((i) => scores.get(i.code ?? i.id) ?? null)
    const both = hers.every((score) => score !== null)
    const [noteA, noteB] = both ? hers : items.map((i) => i.score)
    return { scores: both ? scores : NO_SCORES, best: bestOf(noteA, noteB, insights.winner) }
  }, [state, scores, insights.winner])

  // La routine peut arriver après : seul « Bon à savoir » en dépend.
  const detail = useMemo(() => {
    if (state.status !== 'ready') return null
    const { a, b } = state
    const routineSlugs = routineOverlapSlugs(
      routineItems.map((it) => ({ analysis: it.analysis })),
      [a.id, b.id],
    )
    const diff = compareAnalyses(a, b)
    return {
      watch: [a, b].map((side) => ({ name: side.name, groups: toWatch(side) })).filter((w) => w.groups.length > 0),
      goodToKnow: buildCompareBonASavoir({ a, b, routineSlugs }),
      same: diff.uniqueToA.length + diff.uniqueToB.length === 0,
    }
  }, [state, routineItems])

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <PaperGrain />
      <PageTop
        inline
        title="Comparer 2 produits"
        onBack={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.TABS.HISTORY))}
      />

      {state.status === 'loading' && (
        <View style={styles.center}>
          <ActivityIndicator color={colors.rose} accessibilityLabel="Chargement des deux produits" />
        </View>
      )}

      {state.status === 'error' && (
        <View style={styles.center}>
          <WhiteCard>
            <Text style={styles.errorTitle} accessibilityRole="header">
              On ne peut pas les comparer
            </Text>
            <Text style={styles.errorText}>{state.message}</Text>
            <PrimaryButton label="Ouvrir mon historique" onPress={() => router.dismissTo(ROUTES.TABS.HISTORY)} />
          </WhiteCard>
        </View>
      )}

      {state.status === 'ready' && (
        <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
          <Reveal stagger={80}>
            <WhiteCard padding={0} style={styles.products}>
              {[state.a, state.b].map((side, i) => {
                const best = shown?.best?.side === i ? shown.best : null
                return (
                  <MyProductLine
                    key={side.id}
                    product={side.product}
                    scores={shown?.scores ?? NO_SCORES}
                    detail={best ? (best.by === 'perle' ? 'Le choix de Perle' : 'Le mieux noté') : null}
                    end={
                      best ? <Ionicons name="checkmark-circle" size={26} color={colors.success} /> : undefined
                    }
                    divided={i > 0}
                    onPress={() => router.push(ROUTES.ANALYSE.DETAIL(side.id))}
                  />
                )
              })}
            </WhiteCard>

            <CompareInsights
              aId={state.a.id}
              bId={state.b.id}
              nameA={state.a.name}
              nameB={state.b.name}
              shortNameA={shortenProductName(state.a.name)}
              shortNameB={shortenProductName(state.b.name)}
              showFull={showFull}
              onResult={setInsights}
            />
          </Reveal>

          {insights.status === 'ready' ? (
            <QuietButton
              label={showFull ? 'Voir moins' : "Voir l'analyse complète"}
              after={showFull ? 'chevron-up' : 'chevron-down'}
              expanded={showFull}
              onPress={() => setShowFull((open) => !open)}
              style={styles.more}
            />
          ) : null}

          {detail && (showFull || insights.status === 'error') ? (
            <Reveal stagger={70}>
              {detail.watch.length > 0 ? (
                <WhiteCard style={styles.block}>
                  <Text style={styles.blockTitle} accessibilityRole="header">
                    Ce qui fait baisser la note
                  </Text>
                  {detail.watch.map(({ name, groups }, i) => (
                    <View key={`${i}-${name}`} style={[styles.part, i > 0 && styles.divided]}>
                      <Text style={styles.partTitle} numberOfLines={2}>
                        {name}
                      </Text>
                      {groups.map((g) => (
                        <View
                          key={g.label}
                          style={styles.watch}
                          accessible
                          accessibilityLabel={`${g.label} : ${g.count}, ${g.tone}`}
                        >
                          <View style={[styles.trait, { backgroundColor: traitColor(g.tone) }]} />
                          <Text style={styles.watchLabel}>{g.label}</Text>
                          <Text style={styles.watchCount}>{g.count}</Text>
                        </View>
                      ))}
                    </View>
                  ))}
                </WhiteCard>
              ) : null}

              {detail.goodToKnow.length > 0 || detail.same ? (
                <WhiteCard style={styles.block}>
                  <Text style={styles.blockTitle} accessibilityRole="header">
                    Bon à savoir
                  </Text>
                  {(detail.same ? [SAME, ...detail.goodToKnow] : detail.goodToKnow).map((text) => (
                    <Text key={text} style={styles.fact}>
                      {bold(text)}
                    </Text>
                  ))}
                </WhiteCard>
              ) : null}
            </Reveal>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  )
}

export default CompareScreen

/** Un seul des deux est vérifié : deux notes qui ne se comparent pas. On montre les étoiles des deux. */
const NO_SCORES: ReadonlyMap<string, number> = new Map()
const SAME = 'Les mêmes ingrédients font baisser leur note.'

/** « **Nom** contient… » : le nom en gras. */
function bold(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <Text key={i} style={styles.factName}>
        {part.slice(2, -2)}
      </Text>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.base },
  errorTitle: { ...typography.cardTitle, color: colors.ink },
  errorText: { ...typography.body, color: colors.inkMuted, marginTop: spacing.xs, marginBottom: spacing.lg },
  page: { paddingHorizontal: spacing.base, paddingBottom: spacing['3xl'] },
  products: { marginBottom: spacing.base, overflow: 'hidden' },
  more: { marginBottom: spacing.base },
  block: { marginBottom: spacing.base },
  blockTitle: { ...typography.cardTitle, color: colors.ink, marginBottom: spacing.xs },
  part: { paddingVertical: spacing.sm },
  divided: { borderTopWidth: 1, borderTopColor: colors.borderMuted, marginTop: spacing.xs, paddingTop: spacing.md },
  partTitle: { ...typography.smallSemiBold, color: colors.ink, marginBottom: spacing.xs },
  watch: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 4 },
  trait: { width: 5, height: 18, borderRadius: 2 },
  watchLabel: { ...typography.small, flex: 1, color: colors.ink },
  watchCount: { fontFamily: fontFamilies.semiBold, fontSize: 15, color: colors.inkMuted },
  fact: { ...typography.body, color: colors.ink, marginTop: spacing.xs },
  factName: { fontFamily: fontFamilies.semiBold },
})

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
