/**
 * Un produit de sa routine, sans ouvrir sa fiche (Brian, 01/01/2027) : est-ce qu'il lui va et
 * pourquoi, sa promesse, et par quoi le remplacer, avec ce que ça change dans la note.
 *
 * Aucune IA à l'ouverture, aucune réponse dépensée, et l'alternative offerte n'est jamais
 * prise ici : tout ce qui coûte part d'un toucher.
 */
import { useEffect, useMemo, useRef, useState, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { router, type Href } from 'expo-router'

import { CompatibilityCard } from '@/components/analysis/CompatibilityCard'
import { RestrictionsSheet } from '@/components/analysis/RestrictionsSheet'
import { WhiteCard } from '@/components/design/WhiteCard'
import { PromesseFlowModal } from '@/components/promesses/PromesseFlowModal'
import { ItemSwapCard } from '@/components/routine/ItemSwapCard'
import { PairButtons } from '@/components/routine/PairButtons'
import { ProcessingOverlay } from '@/components/shared/ProcessingOverlay'
import { showToast } from '@/components/shared/Toast'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { useAuth } from '@/hooks/useAuth'
import { useIngredientFamilies } from '@/hooks/useIngredientFamilies'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useItemSwap } from '@/hooks/useItemSwap'
import { useKeepFavorite } from '@/hooks/useKeepFavorite'
import { useLaunchAlternative } from '@/hooks/useLaunchAlternative'
import { useOfferRules } from '@/hooks/useOfferRules'
import { usePersonalCheck } from '@/hooks/usePersonalCheck'
import { useProductForMe } from '@/hooks/useProductForMe'
import { useProfile } from '@/hooks/useProfile'
import { usePromiseOf } from '@/hooks/usePromiseOf'
import { useReplaceInRoutine } from '@/hooks/useReplaceInRoutine'
import { type RoutineItem, type RoutineJoinedAnalysis } from '@/hooks/useRoutine'
import { myAnalysisOf } from '@/lib/analysis/myAnalysis'
import { avoidsSomething } from '@/lib/analysis/refusedWords'
import { parseAnalyseResponse, type AnalyseResponse } from '@/lib/analysis/types'
import { whyScore } from '@/lib/analysis/whyScore'
import { phCapture } from '@/lib/analytics/posthog'
import { haptic } from '@/lib/haptics'
import { readAnalysisInci } from '@/lib/history/loadAnalyses'
import { openOffer } from '@/lib/offer/openOffer'
import { productKey } from '@/lib/offer/replaced'
import { accessCode } from '@/lib/offer/replacementAccess'
import { routineScanned } from '@/lib/offer/routineSwaps'
import { ROUTINE_ITEM, SWAPS } from '@/lib/offer/words'
import { asCatalogProduct, type BetterProduct } from '@/lib/onboarding/alternative'
import type { ScannedProduct } from '@/lib/onboarding/draft'
import { checkRestrictions } from '@/lib/restrictions/check'
import { avoidedSentence, groupRestrictionMatches } from '@/lib/restrictions/group'
import { routineProducts } from '@/lib/routine/products'
import { swapGain } from '@/lib/routine/swapGain'
import type { RoutineFrequency } from '@/lib/supabase/types'

interface Props {
  item: RoutineItem
  analysis: RoutineJoinedAnalysis
  items: readonly RoutineItem[]
  /** La fréquence choisie à l'écran, avant même que la base réponde. */
  frequency: RoutineFrequency
}

export const RoutineProduct: FC<Props> = (props) => {
  const { analysis } = props
  const result = useMemo(() => parseAnalyseResponse(analysis.result_json), [analysis.result_json])
  const product = useMemo(() => routineScanned(analysis), [analysis])
  if (!result || !product) {
    return (
      <WhiteCard>
        <Text style={styles.unreadable}>{ROUTINE_ITEM.unreadable}</Text>
      </WhiteCard>
    )
  }
  return <Readable {...props} result={result} product={product} />
}

const manage = () => router.push(ROUTES.PROFILE.RESTRICTIONS as Href)

const Readable: FC<Props & { result: AnalyseResponse; product: ScannedProduct }> = ({
  item,
  analysis,
  items,
  frequency,
  result,
  product,
}) => {
  const { user } = useAuth()
  const { restrictions, dataConsentGiven, profile } = useProfile()
  const { data: families = [] } = useIngredientFamilies()
  const premium = useIsPremium()
  const rules = useOfferRules()
  const replace = useReplaceInRoutine()
  const { ensureAnalysisId } = useKeepFavorite()
  const { analyze, isAnalyzing } = useLaunchAlternative()

  // ── Son score, comme sur la fiche ────────────────────────────────────────
  const me = useProductForMe(product, result.items)
  const verification = usePersonalCheck({ analysisId: analysis.id, result: analysis.result_json, hair: me.hair, asked: false, byHand: true })
  // Accord retiré depuis : un score gardé ne se montre plus, on redemande.
  const state = profile && !dataConsentGiven ? ({ status: 'consent' } as const) : verification.state
  const compatibility = state.status === 'ready' ? state.compatibility : null
  const groups = useMemo(
    () => groupRestrictionMatches(checkRestrictions(result.items, restrictions, families), result.items),
    [result.items, restrictions, families],
  )
  const [avoidedOpen, setAvoidedOpen] = useState(false)
  const why = useMemo(
    () =>
      compatibility?.breakdown
        ? whyScore({
            score: compatibility.score,
            note: product.score,
            relevance: compatibility.relevance,
            breakdown: compatibility.breakdown,
            hair: me.hair,
            body: me.otherSkin,
            items: result.items,
            families,
          })
        : null,
    [compatibility, product.score, me.hair, me.otherSkin, result.items, families],
  )

  // ── Par quoi le remplacer ────────────────────────────────────────────────
  const inRoutine = useMemo(
    () => new Set(items.flatMap((it) => (it.analysis ? [accessCode(it.analysis.ean, it.analysis.id)] : []))),
    [items],
  )
  const checked = compatibility?.score ?? null
  const { swap, ticks, retry } = useItemSwap({ analysisId: analysis.id, createdAt: analysis.created_at, product, me, checked, inRoutine })
  const products = useMemo(() => routineProducts(items), [items])
  const gain = 'face' in swap ? swapGain({ products, id: analysis.id, frequency, note: swap.note }) : null

  const spot = { place: 'routine', case: checked === null ? 'unchecked' : 'below' } as const
  const told = useRef<string | null>(null)
  const offered = swap.kind === 'open' && swap.offered
  useEffect(() => {
    if ((swap.kind !== 'open' && swap.kind !== 'closed') || told.current === swap.kind) return
    told.current = swap.kind
    if (swap.kind === 'open') phCapture('alternative_shown', { count: 1, free: offered, where: 'app', ...spot })
    else phCapture('lock_viewed', { source: 'replacement', ...spot })
    // Une fois par état : le score qui arrive ne compte pas une deuxième vue.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [swap.kind, offered])

  const sell = () => {
    if (swap.kind !== 'closed') return
    phCapture('lock_tapped', { source: 'replacement', ...spot })
    openOffer('replacement', { count: 1, best: me.personal ? swap.face.score : undefined, hair: me.hair })
  }

  /** Une seule chose à la fois : ouvrir sa fiche, la mettre dans la routine, lire la promesse. */
  const busy = useRef(false)
  const once = async (job: () => Promise<void>) => {
    if (busy.current) return
    busy.current = true
    try {
      await job()
    } finally {
      busy.current = false
    }
  }
  const mineOf = (p: BetterProduct) => (user ? myAnalysisOf(user.id, p.ean).catch(() => null) : Promise.resolve(null))
  const openAlternative = (p: BetterProduct) =>
    void once(async () => {
      phCapture('routine_product_tapped', { action: 'alternative' })
      // Déjà analysé : on rouvre la sienne, sans en créer une autre.
      const mine = await mineOf(p)
      if (mine) router.push(ROUTES.ANALYSE.DETAIL(mine))
      else await analyze(asCatalogProduct(p))
    })
  const [putting, setPutting] = useState(false)
  const put = (p: BetterProduct) =>
    void once(async () => {
      setPutting(true)
      try {
        const id = (await mineOf(p)) ?? (await ensureAnalysisId(asCatalogProduct(p)))
        if (!id) throw new Error('alternative_not_read')
        await replace({
          itemId: item.id,
          from: { analysisId: analysis.id, key: productKey({ analysisId: analysis.id, ean: analysis.ean }) },
          to: { analysisId: id, key: productKey({ analysisId: id, ean: p.ean }) },
        })
        phCapture('routine_item_replaced', { undone: false })
        haptic.success()
        showToast(ROUTINE_ITEM.done, 'success')
      } catch {
        showToast(SWAPS.routine.failed, 'error')
      } finally {
        setPutting(false)
      }
    })

  // ── Sa promesse, et sa fiche ─────────────────────────────────────────────
  const { promiseId } = usePromiseOf(analysis.id)
  const [inci, setInci] = useState('')
  const [promiseOpen, setPromiseOpen] = useState(false)
  const openPromise = () =>
    void once(async () => {
      phCapture('routine_product_tapped', { action: promiseId ? 'promise_again' : 'promise' })
      if (promiseId) return router.push(ROUTES.PROMESSES.DETAIL(promiseId))
      try {
        setInci(await readAnalysisInci(analysis.id))
        setPromiseOpen(true)
      } catch {
        showToast('Impossible de lire ce produit. Vérifie ta connexion.', 'error')
      }
    })
  const openSheet = () => {
    phCapture('routine_product_tapped', { action: 'sheet' })
    router.push(ROUTES.ANALYSE.DETAIL(analysis.id))
  }

  return (
    <View style={styles.blocks}>
      <CompatibilityCard
        compact
        asksWhy
        state={state}
        why={why}
        onCheck={verification.check}
        me={me}
        premium={premium}
        rules={rules}
        avoided={avoidedSentence(groups, restrictions.families)}
        watching={avoidsSomething(restrictions)}
        onManageRestrictions={manage}
        onShowRestrictedFamilies={() => setAvoidedOpen(true)}
      />
      <PairButtons promised={promiseId === undefined ? undefined : promiseId !== null} onPromise={openPromise} onSheet={openSheet} />
      <ItemSwapCard
        swap={swap}
        ticks={ticks}
        gain={gain}
        me={me}
        warned={groups.length > 0}
        quiet={state.status === 'locked' || state.status === 'consent' || state.status === 'profileIncomplete'}
        putting={putting}
        onOpen={openAlternative}
        onPut={put}
        onPremium={sell}
        onRetry={retry}
      />

      {groups.length > 0 ? (
        <RestrictionsSheet
          visible={avoidedOpen}
          onClose={() => setAvoidedOpen(false)}
          groups={groups}
          onIngredientPress={(slug) => router.push(ROUTES.INGREDIENT.DETAIL(slug))}
          onManage={manage}
        />
      ) : null}
      <PromesseFlowModal
        visible={promiseOpen}
        onClose={() => setPromiseOpen(false)}
        inci={inci}
        productLabel={product.name || null}
        brand={analysis.brand}
        productType={analysis.product_type}
        analysisId={analysis.id}
      />
      <ProcessingOverlay visible={isAnalyzing && !putting} />
    </View>
  )
}

const styles = StyleSheet.create({
  blocks: { gap: spacing.md },
  unreadable: { ...typography.small, color: colors.inkMuted, textAlign: 'center' },
})
