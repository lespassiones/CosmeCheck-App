/**
 * AnalysisResultPanel : la fiche d'un produit, sous sa carte (`ProductTopCard`).
 *
 *   1. « Est-ce qu'il te va ? » (`CompatibilityCard`)
 *   2. les alternatives, quand il ne lui va pas (`ReplacementsCard`)
 *   3. le produit suivant (`PlanCard`)
 *   4. « Voir l'analyse complète » : ses ingrédients (`IngredientsCard`), puis ce qu'on y
 *      trouve et ce qui n'y est pas (`ContentsCard`). Chaque chose une seule fois.
 *   5. les alternatives, quand il est bon
 *   6. les outils (`ProductToolsSection`)
 */

import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react'
import { Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native'

import { useQueryClient } from '@tanstack/react-query'

import { QuietButton } from '@/components/design/QuietButton'
import { spacing } from '@/constants/spacing'
import type { AnalyseResponse } from '@/lib/analysis/types'
import { checkRestrictions } from '@/lib/restrictions/check'
import { avoidsSomething } from '@/lib/analysis/refusedWords'
import { avoidedSentence, groupRestrictionMatches } from '@/lib/restrictions/group'

import { IngredientsCard } from './IngredientsCard'
import { ContentsCard } from './ContentsCard'
import { RestrictionsSheet } from './RestrictionsSheet'
import { CompatibilityCard } from './CompatibilityCard'
import { PlanCard } from '@/components/offer/PlanCard'
import { KeepCard, ReplacementsCard } from '@/components/offer/ReplacementsCard'
import { ReviewPromptCard } from '@/components/review/ReviewPromptCard'
import { loadReviewState, saveReviewState } from '@/lib/review/storage'
import { markDone, markShown, reviewChannel, shouldAskReview } from '@/lib/review/prompt'
import { requestSystemReview } from '@/lib/review/storeReview'
import { NotifPromptCard } from '@/components/notifications/NotifPromptCard'
import { markNotifPromptSkipped, shouldReaskNotifications } from '@/lib/notifications/optInPrompt'
import { loadNotifPromptState, readScanCount, saveNotifPromptState } from '@/lib/notifications/optInStorage'
import { readNotificationPrefs } from '@/lib/notifications/prefs'
import { useEnableNotifications } from '@/hooks/useEnableNotifications'
import { ProductToolsSection } from './ProductToolsSection'
import { ProcessingOverlay } from '@/components/shared/ProcessingOverlay'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useLaunchAlternative } from '@/hooks/useLaunchAlternative'
import { useOfferRules } from '@/hooks/useOfferRules'
import { usePersonalCheck } from '@/hooks/usePersonalCheck'
import { useProductForMe } from '@/hooks/useProductForMe'
import { useProfile } from '@/hooks/useProfile'
import { useIngredientFamilies } from '@/hooks/useIngredientFamilies'
import { useReplacements } from '@/hooks/useReplacements'
import type { PageScroll } from '@/hooks/useSeen'
import { sayShelf, withSaid } from '@/lib/analysis/sayShelf'
import { whyScore } from '@/lib/analysis/whyScore'
import { kindsFor, shelfSaid } from '@/lib/catalog/shelfSaid'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { offerOpened } from '@/lib/offer/openOffer'
import { asCatalogProduct, type BetterProduct } from '@/lib/onboarding/alternative'
import type { ScannedProduct } from '@/lib/onboarding/draft'
import { sheetOf } from '@/lib/onboarding/sheet'
import { useCappedPush } from '@/lib/navigation/useCappedPush'

interface Props {
  /** ID de l'analyse Supabase : sa vérification « pour toi » y est gardée. */
  analysisId?: string
  /** Date de l'analyse : faite avant la nouvelle règle, elle reste ouverte en entier. */
  createdAt?: string | null
  /** Les alternatives s'ouvrent en haut : ce qui est au-dessus d'elles se resserre (`opensTight`). */
  tight?: boolean
  /** Elle a touché « Voir mon score » : la vérification part. La fiche, elle, ne change pas. */
  asked?: boolean
  /** La page qui défile, pour savoir ce qui a vraiment été vu. */
  page: PageScroll
  /** Où est ce panneau dans la page, et où est l'anneau du score dedans. */
  onLayout?: (e: LayoutChangeEvent) => void
  onRingLayout?: (e: LayoutChangeEvent) => void
  /** La liste d'ingrédients telle que lue. */
  inciText?: string
  result: AnalyseResponse
  /** Navigue vers la fiche ingrédient (/ingredient/[slug]). */
  onIngredientPress: (slug: string) => void
  /** Navigue vers /profile/restrictions. */
  onViewRestrictionsPress: () => void
  /** La liste des ingrédients, ouverte sur l'un d'eux quand on l'a touché. */
  onOpenIngredients: (position?: number) => void
  /** URL de l'image produit (catalogue / OBF / web). */
  productImageUrl?: string | null
  /** Marque + nom du produit : servent à résoudre les alternatives (catalogue). */
  brand?: string | null
  productName?: string | null
  /** Sa note sur 20, déjà plafonnée : la même que dans la carte du produit. */
  verdictScore?: number | null
  /** EAN catalogue du produit (pour la section Outils : signalement / photo). */
  productEan?: string | null
  /** Slug de catégorie catalogue (pour rattacher une photo soumise). */
  category?: string | null
  /** Le rayon du catalogue seul, et celui que l'analyse a gardé : pour chercher, jamais pour noter. */
  catalogCategory?: string | null
  categoryPrecise?: string | null
}

export const AnalysisResultPanel: FC<Props> = ({
  analysisId,
  createdAt,
  tight = false,
  asked = false,
  page,
  onLayout,
  onRingLayout,
  inciText,
  result,
  onIngredientPress,
  onViewRestrictionsPress,
  onOpenIngredients,
  productImageUrl,
  brand,
  productName,
  verdictScore,
  productEan,
  category,
  catalogCategory,
  categoryPrecise,
}) => {
  const { restrictions, profile } = useProfile()
  const [detailsExpanded, setDetailsExpanded] = useState(false)
  const [showReview, setShowReview] = useState(false)
  const [showNotifPrompt, setShowNotifPrompt] = useState(false)
  const reviewCheckedRef = useRef(false)
  const [restrictionsSheetOpen, setRestrictionsSheetOpen] = useState(false)

  // Items restreints : recalculés en temps réel depuis les restrictions actuelles
  // du profil (pas le flag `is_restricted` stocké à l'analyse, qui peut être
  // périmé si l'utilisateur a modifié ses restrictions après l'analyse).
  // DÉTECTION PAR TAG (parité EXACTE avec le web + le backend analyser) : on
  // matche item.tags[] contre ingredient_families.tag_slug. Garantit que mobile
  // et web affichent les MÊMES familles réellement présentes dans le produit
  // (fini l'ancienne heuristique slice(0,N) qui montrait les mauvaises familles).
  const { data: families = [] } = useIngredientFamilies()

  const restrictionMatches = useMemo(
    () => checkRestrictions(result.items, restrictions, families),
    [result.items, restrictions, families],
  )

  // Une ligne par restriction présente (famille + ses ingrédients, ou ingrédient
  // restreint) pour la feuille « N de tes restrictions ».
  const restrictionGroups = useMemo(
    () => groupRestrictionMatches(restrictionMatches, result.items),
    [restrictionMatches, result.items],
  )
  /** Il contient ce qu'elle évite : même bien noté, ce n'est pas une bonne nouvelle. */
  const containsAvoided = restrictionGroups.length > 0

  // ── Cartes de sollicitation au pic d'engagement ────────────────────────────
  // Déclenchées quand les 3 blocs IA viennent d'apparaître (scan réussi).
  // ARBITRAGE : jamais deux cartes en même temps. La re-demande notifications
  // (2e scan, onboarding passé) est prioritaire sur l'avis store : la permission
  // vaut plus tôt, et l'avis se re-propose de lui-même à J+1.
  // Seulement sur une bonne nouvelle : un produit qui ne lui va pas a déjà sa suite à
  // proposer (par quoi le remplacer), un deuxième bouton rose la ferait oublier.
  const handleBlocksReady = useCallback((score: number | null) => {
    if (reviewCheckedRef.current) return
    reviewCheckedRef.current = true
    if (score === null || score < GOOD_FOR_YOU || containsAvoided) return
    void (async () => {
      // 1. Re-demande notifications (dernière sollicitation, consommée à l'affichage).
      const prefs = readNotificationPrefs(
        (profile?.preferences as Record<string, unknown> | null | undefined)
          ?.notifications as Record<string, unknown> | null | undefined,
      )
      const notifState = await loadNotifPromptState()
      const scans = await readScanCount()
      if (shouldReaskNotifications(notifState, scans, prefs.enabled)) {
        await saveNotifPromptState(markNotifPromptSkipped(notifState))
        setShowNotifPrompt(true)
        return
      }
      // 2. Sinon : avis store (fréquence gérée par lib/review/prompt.ts), jamais dans la
      // visite où un écran fermé lui a été montré.
      if (offerOpened()) return
      const now = Date.now()
      const st = await loadReviewState()
      if (!shouldAskReview(st, now)) return
      await saveReviewState(markShown(st, now))
      // iOS : la fenetre du systeme directement, jamais notre carte avant
      // (regle 5.6.1 d'Apple, cf. reviewChannel). Meme moment, meme frequence.
      if (reviewChannel(Platform.OS) === 'system') {
        void requestSystemReview()
        return
      }
      setShowReview(true)
    })()
  }, [profile?.preferences, containsAvoided])

  const enableNotifications = useEnableNotifications('app')
  const handleNotifAccept = useCallback(() => {
    setShowNotifPrompt(false)
    void enableNotifications()
  }, [enableNotifications])

  const handleNotifDismiss = useCallback(() => {
    // La sollicitation a déjà été consommée à l'affichage : on ferme simplement.
    setShowNotifPrompt(false)
  }, [])

  const handleReviewAccept = useCallback(() => {
    setShowReview(false)
    void (async () => {
      const st = await loadReviewState()
      await saveReviewState(markDone(st))
    })()
  }, [])

  const handleReviewDismiss = useCallback(() => {
    setShowReview(false)
  }, [])

  // ── « Est-ce qu'il te va ? », et par quoi le remplacer ─────────────────────
  const scanned = useMemo<ScannedProduct>(
    () => ({
      ean: productEan ?? null,
      brand: brand ?? null,
      name: productName ?? '',
      imageUrl: productImageUrl ?? null,
      ingredientsText: inciText ?? '',
      score: verdictScore ?? null,
      scoreLabel: null,
      category: category ?? null,
      sheet: sheetOf(result, result.score, category),
    }),
    [productEan, brand, productName, productImageUrl, inciText, verdictScore, category, result],
  )
  const premium = useIsPremium()
  const rules = useOfferRules()
  const me = useProductForMe(scanned, result.items)
  const { state: checkState, check } = usePersonalCheck({ analysisId, result, hair: me.hair, asked })
  // Le rayon où chercher, à part : ni son score ni sa note ne le lisent.
  const [saidNow, setSaidNow] = useState<string | null>(null)
  const kept = useMemo(() => (saidNow ? withSaid(result, saidNow) : result), [result, saidNow])
  const sought = useMemo(
    () => ({
      ...me,
      draft: {
        ...me.draft,
        scanned: { ...scanned, ...shelfSaid({ catalog: catalogCategory, json: kept, precise: categoryPrecise, name: scanned.name }) },
      },
    }),
    [me, scanned, catalogCategory, kept, categoryPrecise],
  )
  const replacements = useReplacements({ me: sought, check: checkState, analysisId, createdAt: createdAt ?? null })
  const kinds = useMemo(() => kindsFor(result), [result])
  const queries = useQueryClient()
  /** « C'est quoi ? » : la recherche repart tout de suite, sa réponse est gardée dans son analyse. */
  const sayWhat = useCallback(
    (shelf: string) => {
      setSaidNow(shelf)
      if (!analysisId) return
      void sayShelf(analysisId, shelf).then((saved) => {
        if (saved) void queries.invalidateQueries({ queryKey: ['swap-mine'] })
      })
    },
    [analysisId, queries],
  )

  // Il ne lui va pas : par quoi le remplacer, tout de suite sous son score. Il est bon :
  // d'abord la bonne nouvelle, les autres en bas. Rien trouvé : une ligne, en bas.
  const { plan } = replacements
  const onTop = plan?.place === 'top' && (replacements.kind !== 'nothing' || replacements.last === 'what')
  // L'anneau a déjà sa taille finale pendant qu'il tourne : il ne rétrécit pas quand le
  // score arrive. Le calcul de l'appli suffit à savoir de quel côté il va tomber.
  const waitsLow = checkState.status === 'loading' && me.score !== null && me.score < GOOD_FOR_YOU

  const checked = checkState.status === 'ready'
  const compatibility = checkState.status === 'ready' ? checkState.compatibility : null
  const checkedScore = compatibility?.score ?? null
  useEffect(() => {
    if (checked) handleBlocksReady(checkedScore)
  }, [checked, checkedScore, handleBlocksReady])

  const why = useMemo(
    () =>
      compatibility?.breakdown
        ? whyScore({
            score: compatibility.score,
            note: verdictScore ?? null,
            relevance: compatibility.relevance,
            breakdown: compatibility.breakdown,
            hair: me.hair,
            body: me.otherSkin,
            items: result.items,
            families,
          })
        : null,
    [compatibility, verdictScore, me.hair, me.otherSkin, result.items, families],
  )

  const { analyze, isAnalyzing } = useLaunchAlternative()
  // « Voir tout le rayon » fait partie de la chaîne fiche → rayon → fiche : plafonnée.
  const cappedPush = useCappedPush()

  const openReplacement = useCallback(
    (p: BetterProduct) => void analyze(asCatalogProduct(p)),
    [analyze],
  )
  const seeAisle = productEan
    ? () => cappedPush({ pathname: '/alternatives/[ean]', params: { ean: productEan, from: analysisId ?? '' } })
    : undefined

  // Bloc « Outils » : tout en bas, replié ou déplié. hasImage masque l'outil photo si
  // le produit a déjà une image.
  const toolsSection = (
    <ProductToolsSection
      productEan={productEan ?? null}
      brand={brand ?? null}
      productName={productName ?? null}
      category={category ?? null}
      hasImage={!!productImageUrl}
      score={verdictScore ?? null}
      items={result.items}
    />
  )

  const alternatives = (
    <ReplacementsCard
      page={page}
      replacements={replacements}
      me={me}
      warned={containsAvoided}
      // Un seul bouton rose : le sien ne l'est que sous un score vérifié.
      quiet={!onTop || !checked}
      onOpen={openReplacement}
      onSeeAisle={seeAisle}
      kinds={kinds}
      onSay={sayWhat}
    />
  )

  return (
    <View style={styles.root} onLayout={onLayout}>
      {/* Une réponse gratuite ne part que d'un toucher : ce bouton, ou « Voir mon score ». */}
      <CompatibilityCard
        state={checkState}
        why={why}
        compact={tight || plan?.place === 'top' || waitsLow}
        onRingLayout={onRingLayout}
        onCheck={check}
        me={me}
        premium={premium}
        rules={rules}
        avoided={avoidedSentence(restrictionGroups, restrictions.families)}
        watching={avoidsSomething(restrictions)}
        onManageRestrictions={onViewRestrictionsPress}
        onShowRestrictedFamilies={() => setRestrictionsSheetOpen(true)}
      />

      {plan?.aim === 'also' ? <KeepCard me={me} warned={containsAvoided} /> : null}

      {onTop ? alternatives : null}

      {/* Le produit suivant, dès que celui-ci est vérifié pour elle. */}
      {checked ? (
        <PlanCard where="sheet" quiet={onTop && replacements.kind === 'found' && replacements.access !== 'all'} />
      ) : null}

      {/* Cartes de sollicitation (exclusives, cf. handleBlocksReady) : re-demande
          notifications (prioritaire) OU avis store. */}
      {showNotifPrompt ? (
        <NotifPromptCard onAccept={handleNotifAccept} onDismiss={handleNotifDismiss} />
      ) : showReview ? (
        <ReviewPromptCard onAccept={handleReviewAccept} onDismiss={handleReviewDismiss} />
      ) : null}

      <QuietButton
        label={detailsExpanded ? 'Masquer le détail' : "Voir l'analyse complète"}
        after={detailsExpanded ? 'chevron-up' : 'chevron-down'}
        expanded={detailsExpanded}
        onPress={() => setDetailsExpanded((v) => !v)}
      />

      {detailsExpanded ? (
        <View style={styles.details}>
          <IngredientsCard items={result.items} onOpenList={onOpenIngredients} />
          <ContentsCard result={result} onIngredientPress={onIngredientPress} />
        </View>
      ) : null}

      {onTop ? null : alternatives}

      {toolsSection}

      {/* Feuille : restrictions présentes dans le produit (familles + ingrédients) */}
      {restrictionGroups.length > 0 ? (
        <RestrictionsSheet
          visible={restrictionsSheetOpen}
          onClose={() => setRestrictionsSheetOpen(false)}
          groups={restrictionGroups}
          onIngredientPress={onIngredientPress}
          onManage={onViewRestrictionsPress}
        />
      ) : null}

      {/* Overlay pendant l'analyse d'une alternative choisie */}
      <ProcessingOverlay visible={isAnalyzing} />
    </View>
  )
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.base,
  },
  details: {
    gap: spacing.base,
  },
})
