/**
 * AnalysisResultPanel : orchestrateur du résultat d'analyse INCI, port mobile
 * du web AnalyseResultPanel.tsx (CosmetWiki).
 *
 * Ordre des sections (miroir mobile du web) :
 *   1. EssentielView      (3 cartes déterministes : engine.computeEssentiel ;
 *                          la ligne « restrictions » vit dans la carte L'ESSENTIEL)
 *   2. BigScore           (IngredientBlob + ratio reconnu)
 *   4. PenaltyStrip       (le verdict en chiffres)
 *   5. IngredientSpectrum (tap d'un carré → scroll jusqu'à l'ingrédient)
 *   6. Observations       (tags présents / absents, dépliables)
 *   7. Allergènes UE      (chips rouges, ou état « aucun »)
 *   8. Synthèse           (result_json.synthesis ; stub gracieux si null)
 *   9. Liste complète     (carte qui ouvre la page /analyse/ingredients/[id])
 *
 * Les primitives visuelles (IngredientBlob, VerdictGauge, IngredientSpectrum)
 * sont IMPORTÉES : non réimplémentées ici.
 *
 * L'en-tête produit (titre + catégorie + VerdictGauge) est rendu par l'écran
 * parent (app/analyse/[id].tsx) au-dessus du panel.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react'
import { Platform, StyleSheet, Text, View } from 'react-native'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { Ionicons } from '@expo/vector-icons'
import { useRouter, type Href } from 'expo-router'

import { QuietButton } from '@/components/design/QuietButton'
import { WhiteCard } from '@/components/design/WhiteCard'
import { colors } from '@/constants/colors'
import { fontFamilies, typography } from '@/constants/typography'
import { radius, spacing } from '@/constants/spacing'
import { getEuFragranceAllergen } from '@/lib/euAllergens'
import {
  getColorRatingFromScore,
  normalizeColor,
  toneToColorRating,
  type AnalyseItem,
  type AnalyseResponse,
  type ColorRating,
} from '@/lib/analysis/types'
import { checkRestrictions } from '@/lib/restrictions/check'
import { groupRestrictionMatches, restrictionNames } from '@/lib/restrictions/group'
import { putIngredientList } from '@/lib/analysis/ingredientListHandoff'
import { ROUTES } from '@/constants/routes'

import { BigScoreCard } from './BigScoreCard'
import { IngredientSpectrum } from './IngredientSpectrum'
import { ObservationsCard } from './ObservationsCard'
import { PenaltySummaryStrip } from './PenaltySummaryStrip'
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
import { useCredits } from '@/hooks/useCredits'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useLaunchAlternative } from '@/hooks/useLaunchAlternative'
import { useOfferRules } from '@/hooks/useOfferRules'
import { usePersonalCheck } from '@/hooks/usePersonalCheck'
import { useProductForMe } from '@/hooks/useProductForMe'
import { useProfile } from '@/hooks/useProfile'
import { useIngredientFamilies } from '@/hooks/useIngredientFamilies'
import { useReplacements } from '@/hooks/useReplacements'
import type { PageScroll } from '@/hooks/useSeen'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { offerOpened } from '@/lib/offer/openOffer'
import { asCatalogProduct, type BetterProduct } from '@/lib/onboarding/alternative'
import type { ScannedProduct } from '@/lib/onboarding/draft'
import type { EssentielData } from '@/lib/essentiel/engine'
import { useCappedPush } from '@/lib/navigation/useCappedPush'

interface Props {
  /** ID de l'analyse Supabase : sa vérification « pour toi » y est gardée. */
  analysisId?: string
  /** Date de l'analyse : faite avant la nouvelle règle, elle reste ouverte en entier. */
  createdAt?: string | null
  /** Les alternatives s'ouvrent en haut : ce qui est au-dessus d'elles se resserre (`opensTight`). */
  tight?: boolean
  /** La page qui défile, pour savoir ce qui a vraiment été vu. */
  page: PageScroll
  /** La liste d'ingrédients telle que lue. */
  inciText?: string
  result: AnalyseResponse
  essentiel: EssentielData
  /** Navigue vers la fiche ingrédient (/ingredient/[slug]). */
  onIngredientPress: (slug: string) => void
  /** Navigue vers /profile/restrictions. */
  onViewRestrictionsPress: () => void
  /** Le parent fournit un scroll vers une coordonnée Y (dans le panel) : utilisé
   *  par le spectre pour amener l'ingrédient ciblé à l'écran. */
  onRequestScrollTo?: (y: number) => void
  reduceMotion?: boolean
  /** URL de l'image produit (catalogue / OBF / web). Passée à BigScoreCard. */
  productImageUrl?: string | null
  /** Marque + nom du produit : servent à résoudre les alternatives (catalogue). */
  brand?: string | null
  productName?: string | null
  /** Score global (notation propriétaire CosmeCheck) - pour que la pastille L'ESSENTIEL soit
   *  identique à la jauge du verdict. */
  verdictScore?: number | null
  /** Nombre d'ingrédients pénalisants (orange + rouge) : affiché dans la phrase. */
  penalizingCount?: number
  /** EAN catalogue du produit (pour la section Outils : signalement / photo). */
  productEan?: string | null
  /** Slug de catégorie catalogue (pour rattacher une photo soumise). */
  category?: string | null
  /** Type de produit détecté par l'analyseur (ex. « Nettoyant visage ») : signal
   *  fonctionnel robuste pour cibler les alternatives de la bonne catégorie. */
  productType?: string | null
}

export const AnalysisResultPanel: FC<Props> = ({
  analysisId,
  createdAt,
  tight = false,
  page,
  inciText,
  result,
  essentiel,
  onIngredientPress,
  onViewRestrictionsPress,
  onRequestScrollTo,
  reduceMotion,
  productImageUrl,
  brand,
  productName,
  verdictScore,
  penalizingCount,
  productEan,
  category,
  productType,
}) => {
  const router = useRouter()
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
    }),
    [productEan, brand, productName, productImageUrl, inciText, verdictScore, category],
  )
  const premium = useIsPremium()
  const rules = useOfferRules()
  const { credits } = useCredits()
  const me = useProductForMe(scanned, result.items)
  const { state: checkState, check } = usePersonalCheck({ analysisId, result, hair: me.hair })
  const replacements = useReplacements({ me, check: checkState, analysisId, createdAt: createdAt ?? null })

  // Il ne lui va pas : par quoi le remplacer, tout de suite sous son score. Il est bon :
  // d'abord la bonne nouvelle, les autres en bas. Rien trouvé : une ligne, en bas.
  const { plan } = replacements
  const onTop = plan?.place === 'top' && replacements.kind !== 'nothing'

  const checked = checkState.status === 'ready'
  const checkedScore = checkState.status === 'ready' ? (checkState.compatibility?.score ?? null) : null
  useEffect(() => {
    if (checked) handleBlocksReady(checkedScore)
  }, [checked, checkedScore, handleBlocksReady])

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

  // Couleur dérivée UNIQUEMENT du score (source unique ; jamais du scoreTone
  // stocké) → la même pastille partout (analyse = reco = recherche = browse).
  const rating: ColorRating = getColorRatingFromScore(result.score)

  // Map nom-d'ingrédient → slug pour les liens dans les observations.
  const slugByName = useMemo(() => {
    const m = new Map<string, string>()
    for (const it of result.items) {
      if (!it.slug) continue
      if (it.name) m.set(it.name.toLowerCase(), it.slug)
      if (it.input) m.set(it.input.toLowerCase(), it.slug)
    }
    return m
  }, [result.items])

  // Allergènes UE détectés (depuis euFragranceAllergens si fourni, sinon
  // re-scan local des items contre la liste des 26).
  const euAllergens = useMemo(() => {
    if (result.euFragranceAllergens?.detected?.length) {
      return result.euFragranceAllergens.detected.map((d) => ({
        label: d.label,
        note: d.note,
      }))
    }
    const found: { label: string; note?: string }[] = []
    const seen = new Set<string>()
    for (const it of result.items) {
      const a = getEuFragranceAllergen(it.name ?? it.input ?? '')
      if (a && !seen.has(a.inciName)) {
        seen.add(a.inciName)
        found.push({ label: a.label, note: a.note })
      }
    }
    return found
  }, [result.euFragranceAllergens, result.items])

  // Couleur résolue d'un ingrédient : colorRating prioritaire, fallback sur
  // dbColorRating (ingrédient trouvé en DB via un match "suggestion").
  // Cohérent avec le fallback déjà utilisé dans ProductRow pour l'affichage.
  const resolvedColor = useCallback(
    (i: AnalyseItem): ColorRating | null =>
      normalizeColor((i.colorRating ?? i.dbColorRating) as string | null),
    [],
  )

  // Compteurs dérivés des items (source de vérité unique avec resolvedColor).
  // Remplace result.counts pour les tabs et le filtre, ce qui évite
  // l'incohérence entre la couleur affichée et la catégorie comptée.
  const itemCounts = useMemo(() => {
    const c = { vert: 0, jaune: 0, orange: 0, rouge: 0, unknown: 0 }
    for (const item of result.items) {
      const rc = resolvedColor(item)
      if (!rc) c.unknown++
      else c[rc]++
    }
    return c
  }, [result.items, resolvedColor])

  // Page « Liste des ingrédients » (une page de la pile, pas une modale) :
  // toucher un ingrédient pousse sa fiche, « retour » revient au tableau.
  // Le résultat est déposé dans le relais mémoire pour un affichage immédiat.
  const openIngredientList = (focusPosition?: number) => {
    if (!analysisId) return
    putIngredientList(analysisId, result)
    router.push(ROUTES.ANALYSE.INGREDIENTS(analysisId, focusPosition) as Href)
  }

  const counts = result.counts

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
      counts={itemCounts}
    />
  )

  const alternatives = (
    <ReplacementsCard
      page={page}
      replacements={replacements}
      me={me}
      warned={containsAvoided}
      offered={rules.replacements}
      // Un seul bouton rose : le sien ne l'est que sous un score vérifié.
      quiet={!onTop || !checked}
      onOpen={openReplacement}
      onSeeAisle={seeAisle}
    />
  )

  return (
    <View style={styles.root}>
      {/* Une réponse gratuite ne part que quand elle touche le bouton. */}
      <CompatibilityCard
        state={checkState}
        compact={tight || plan?.place === 'top'}
        onCheck={check}
        me={me}
        premium={premium}
        rules={rules}
        answersLeft={credits?.remaining ?? null}
        avoided={restrictionNames(restrictionGroups, restrictions.families)}
        watching={restrictions.families.length + restrictions.ingredients.length > 0}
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
          {/* 2. BigScore */}
          <BigScoreCard
            counts={{
              vert: counts.vert,
              jaune: counts.jaune,
              orange: counts.orange,
              rouge: counts.rouge,
            }}
            matched={counts.matched}
            total={counts.total}
            score={result.score}
            scoreLabel={result.scoreLabel}
            rating={rating}
            reduceMotion={reduceMotion}
            // 4. Le verdict en chiffres, empilé à droite du demi-donut (28/09/2026).
            aside={<PenaltySummaryStrip counts={counts} layout="column" bare />}
          />

          {/* 3. (Restrictions désormais affichées dans L'ESSENTIEL en haut) */}

          {/* 5. (Synthèse supprimée : remplacée par les blocs IA en haut) */}

          {/* 6. Spectre positionnel */}
          {result.spectrum ? (
            <IngredientSpectrum
              spectrum={result.spectrum}
              items={result.items}
              onPositionClick={(position) => openIngredientList(position)}
            />
          ) : null}

          {/* 7. Observations */}
          <ObservationsCard
            observations={result.observations}
            slugByName={slugByName}
            onIngredientPress={onIngredientPress}
          />

          {/* 8. Allergènes de contact UE */}
          <EuAllergensCard allergens={euAllergens} />

          {/* 9. Liste complète : carte qui ouvre la page dédiée */}
          <Pressable
            onPress={() => openIngredientList()}
            style={({ pressed }) => pressed && styles.previewPressed}
            accessibilityRole="button"
            accessibilityLabel="Ouvrir la liste des ingrédients"
          >
            <WhiteCard padding={spacing.lg}>
              <View style={styles.previewRow}>
                <View style={styles.previewText}>
                  <Text style={styles.listTitle}>Liste des ingrédients</Text>
                  <Text style={styles.previewSubtitle}>
                    Voir les <Text style={styles.previewStrong}>{counts.total}</Text> ingrédients
                    avec couleur, fonction et fiche détaillée.
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.inkLight} />
              </View>
            </WhiteCard>
          </Pressable>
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
      <ProcessingOverlay visible={isAnalyzing} message="On décode la composition…" />
    </View>
  )
}

// ── EU allergens (inline) ────────────────────────────────────────────────────

function EuAllergensCard({ allergens }: { allergens: { label: string; note?: string }[] }) {
  const has = allergens.length > 0
  return (
    <WhiteCard padding={spacing.lg}>
      <Text style={styles.listTitle}>Allergènes de contact UE</Text>
      {has ? (
        <View style={styles.allergenChips}>
          {allergens.map((a, i) => (
            <View key={i} style={styles.allergenChip}>
              <Text style={styles.allergenText} numberOfLines={1}>
                {a.label}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.allergenNone}>Aucun allergène de contact UE détecté.</Text>
      )}
    </WhiteCard>
  )
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.base,
  },
  details: {
    gap: spacing.base,
  },
  // Preview "Liste des ingrédients" (carte qui ouvre la modale)
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  previewText: { flex: 1, minWidth: 0 },
  previewSubtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.inkMuted,
    marginTop: 4,
  },
  previewStrong: { fontFamily: fontFamilies.semiBold, color: colors.ink },
  previewPressed: { opacity: 0.85 },
  listTitle: { ...typography.cardTitle, color: colors.ink },
  allergenChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: spacing.md,
  },
  allergenChip: {
    backgroundColor: colors.rating.rouge.bg,
    borderRadius: 9999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  allergenText: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    color: colors.rating.rouge.text,
  },
  allergenNone: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    color: colors.rating.vert.text,
    marginTop: spacing.sm,
  },
})
