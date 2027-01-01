/**
 * « Pour toi » (`OBJECTIFS.md`, partie 5) : les produits trouvés pour ses objectifs et qui lui
 * vont, comparés, et ce qu'on ne lui promet pas.
 *
 * L'écran ne compte rien et n'écrit aucune phrase : tout vient de `useGoalScreen` et de
 * `GOALS`. Gratuit : un seul bouton, vers ce qui reste fermé. Premium : tout s'ouvre.
 */
import { useCallback, useEffect, useRef, useState, type FC } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router, useLocalSearchParams } from 'expo-router'

import { PaperGrain } from '@/components/design/PaperGrain'
import { GoalChooser } from '@/components/goals/GoalChooser'
import { GoalCompare } from '@/components/goals/GoalCompare'
import { GoalFlagged } from '@/components/goals/GoalFlagged'
import { GoalHead } from '@/components/goals/GoalHead'
import { GoalHonest, HonestLines } from '@/components/goals/GoalHonest'
import { GoalStart } from '@/components/goals/GoalStart'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { PageTop } from '@/components/shared/PageTop'
import { ProcessingOverlay } from '@/components/shared/ProcessingOverlay'
import { showToast } from '@/components/shared/Toast'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { useAndroidBack } from '@/hooks/useAndroidBack'
import { useAuth } from '@/hooks/useAuth'
import { useGoalScreen } from '@/hooks/useGoalScreen'
import { useKeepFavorite } from '@/hooks/useKeepFavorite'
import { useLaunchAlternative } from '@/hooks/useLaunchAlternative'
import { useRoutine } from '@/hooks/useRoutine'
import type { AlternativeProduct } from '@/lib/analysis/alternativesFilter'
import { myAnalysisOf } from '@/lib/analysis/myAnalysis'
import { phCapture } from '@/lib/analytics/posthog'
import type { GoalMine, GoalScreenView, GoalTile } from '@/lib/goals/contract'
import { GOALS } from '@/lib/goals/words'
import { openOffer } from '@/lib/offer/openOffer'

const LOCK = { source: 'goal_products' } as const
const ORIGINS = ['home', 'routine'] as const

const back = () => {
  if (router.canGoBack()) router.back()
  else router.replace(ROUTES.TABS.HOME)
}

const Message: FC<{ text: string; button: string; onPress: () => void }> = ({ text, button, onPress }) => (
  <View style={styles.message}>
    <Text style={styles.messageText}>{text}</Text>
    <PrimaryButton label={button} onPress={onPress} />
  </View>
)

/** Les blocs, et ce qu'on peut y toucher. */
const Found: FC<{ view: GoalScreenView; onChange: () => void }> = ({ view, onChange }) => {
  const { user } = useAuth()
  const { analyze, isAnalyzing } = useLaunchAlternative()
  const { ensureAnalysisId } = useKeepFavorite()
  const { addToRoutine } = useRoutine()
  const { offer } = view

  const mineOf = async (ean: string): Promise<string | null> =>
    user ? await myAnalysisOf(user.id, ean).catch(() => null) : null

  const sell = () => {
    if (!offer) return
    phCapture('lock_tapped', LOCK)
    openOffer('goal_products', { count: offer.count, best: offer.best, others: offer.others })
  }

  // Une fiche s'ouvre à la fois. Déjà analysé : on rouvre la sienne, sans en créer une autre.
  const opening = useRef(false)
  const open = async (product: AlternativeProduct | null, block: 'start' | 'compare' | 'flagged') => {
    if (opening.current || !product?.ean) return
    opening.current = true
    phCapture('goal_product_opened', { block })
    try {
      const mine = await mineOf(product.ean)
      if (mine) router.push(ROUTES.ANALYSE.DETAIL(mine))
      else await analyze(product)
    } finally {
      opening.current = false
    }
  }

  const running = useRef(false)
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set())
  // Sa routine est relue : c'est elle qui fait foi, et elle peut en retirer un plus tard.
  const owned = view.start.items.filter(({ tile }) => tile.owned).map(({ tile }) => tile.ean).join()
  useEffect(() => {
    setAdded((a) => {
      const left = [...a].filter((ean) => !owned.split(',').includes(ean))
      return left.length === a.size ? a : new Set(left)
    })
  }, [owned])
  const add = async ({ ean, product }: GoalTile) => {
    if (running.current || !product) return
    running.current = true
    setAdding(true)
    try {
      const id = (await mineOf(ean)) ?? (await ensureAnalysisId(product).catch(() => null))
      if (!id) return showToast(GOALS.addFailed, 'error')
      await addToRoutine(id)
      setAdded((a) => new Set(a).add(ean))
      phCapture('goal_product_added')
    } catch {
      // `addToRoutine` a déjà affiché son erreur.
    } finally {
      running.current = false
      setAdding(false)
    }
  }

  return (
    <>
      <ScrollView style={styles.fill} contentContainerStyle={styles.blocks} showsVerticalScrollIndicator={false}>
        <GoalHead title={view.title} proof={view.proof} wants={view.wants} onChange={onChange} />
        <GoalStart
          start={view.start}
          onOpen={(t) => void open(t.product, 'start')}
          onAdd={(t) => void add(t)}
          onClosed={sell}
          adding={adding}
          added={added}
        />
        <GoalCompare
          groups={view.groups}
          onOpen={(t) => void open(t.product, 'compare')}
          onMine={(m: GoalMine) => router.push(ROUTES.ANALYSE.DETAIL(m.analysisId))}
          onClosed={sell}
        />
        {view.flagged ? <GoalFlagged {...view.flagged} onOpen={(p) => void open(p.product, 'flagged')} /> : null}
        <GoalHonest honest={view.honest} />
      </ScrollView>
      {offer ? (
        <View style={styles.footer}>
          <PaperGrain bar />
          <PrimaryButton icon="lock-closed" label={offer.button} onPress={sell} />
        </View>
      ) : null}
      <ProcessingOverlay visible={isAnalyzing && !adding} />
    </>
  )
}

const GoalsScreen: FC = () => {
  const params = useLocalSearchParams<{ from?: string }>()
  const from = ORIGINS.find((o) => o === params.from) ?? 'other'
  const { state, draft, save } = useGoalScreen()
  const [editing, setEditing] = useState(false)
  const choosing = editing || state.kind === 'choose'

  // Le choix ouvert par-dessus un résultat se referme ; sinon on quitte l'écran.
  const closes = editing && state.kind !== 'choose'
  const leave = () => (closes ? setEditing(false) : back())
  useAndroidBack(
    useCallback(() => {
      if (closes) setEditing(false)
      return closes
    }, [closes]),
  )

  // Une fois par ouverture, quand il y a quelque chose à montrer.
  const told = useRef({ opened: false, lock: false })
  useEffect(() => {
    const shown = state.kind === 'ready' ? 'found' : state.kind === 'choose' || state.kind === 'empty' ? state.kind : null
    if (!shown) return
    if (!told.current.opened) {
      told.current.opened = true
      phCapture('goal_screen_opened', { from, state: shown, count: state.kind === 'ready' ? state.view.count : 0 })
    }
    if (state.kind === 'ready' && state.view.offer && !told.current.lock) {
      told.current.lock = true
      phCapture('lock_viewed', LOCK)
    }
  }, [state, from])

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <PaperGrain />
      <PageTop onBack={leave} title={choosing ? GOALS.edit.page : GOALS.page} inline />

      {choosing ? (
        <GoalChooser
          draft={draft}
          save={save}
          onSaved={() => {
            phCapture('goals_saved', { first: state.kind === 'choose' })
            setEditing(false)
          }}
        />
      ) : state.kind === 'loading' || state.kind === 'searching' ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.rose} />
          {state.kind === 'searching' ? <Text style={styles.searching}>{GOALS.searching}</Text> : null}
        </View>
      ) : state.kind === 'noConsent' ? (
        <Message {...GOALS.noConsent} onPress={() => router.push(ROUTES.PROFILE.INDEX)} />
      ) : state.kind === 'failed' ? (
        <Message {...GOALS.failed} onPress={state.retry} />
      ) : state.kind === 'empty' ? (
        <ScrollView style={styles.fill} contentContainerStyle={styles.empty} showsVerticalScrollIndicator={false}>
          <View style={styles.emptyTexts}>
            <Text style={styles.emptyTitle} accessibilityRole="header">{GOALS.empty.title}</Text>
            <Text style={styles.emptyText}>{GOALS.empty.text}</Text>
          </View>
          {state.honest ? <HonestLines honest={state.honest} /> : null}
          <PrimaryButton label={GOALS.empty.button} onPress={() => setEditing(true)} />
        </ScrollView>
      ) : state.kind === 'ready' ? (
        <Found view={state.view} onChange={() => setEditing(true)} />
      ) : null}
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.base },
  searching: { ...typography.small, color: colors.inkMuted, textAlign: 'center' },
  message: { paddingHorizontal: spacing.base, paddingTop: spacing.sm, gap: spacing.lg },
  messageText: { ...typography.body, color: colors.ink, textAlign: 'center' },
  blocks: { paddingHorizontal: spacing.base, paddingTop: spacing.xs, paddingBottom: spacing.xl, gap: spacing.block },
  empty: { paddingHorizontal: spacing.base, paddingTop: spacing.sm, paddingBottom: spacing.xl, gap: spacing.xl },
  emptyTexts: { gap: spacing.sm },
  emptyTitle: { ...typography.cardTitle, color: colors.ink, textAlign: 'center' },
  emptyText: { ...typography.small, color: colors.inkMuted, textAlign: 'center' },
  footer: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    backgroundColor: colors.bg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
})

export default GoalsScreen

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
