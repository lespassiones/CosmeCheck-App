/**
 * AnalyseDetailScreen — écran de détail d'une analyse INCI.
 *
 * Charge la ligne `analyses` via getAnalysisById, parse `result_json` avec
 * parseAnalyseResponse, calcule l'« essentiel » (engine.computeEssentiel) puis
 * rend AnalysisResultPanel dans une ScrollView.
 *
 * Au-dessus du panneau : le produit, sa note et les actions de second rang
 * (`ProductTopCard`).
 *
 * États : chargement (spinner) · erreur (carte + bouton accueil) · prêt.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react'
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { useReducedMotion } from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { router, useLocalSearchParams } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'

import { AnalysisResultPanel } from '@/components/analysis/AnalysisResultPanel'
import { ProductTopCard } from '@/components/analysis/ProductTopCard'
import { SubmitProductPhotosSheet } from '@/components/analysis/SubmitProductPhotosSheet'
import { PromesseFlowModal } from '@/components/promesses/PromesseFlowModal'
import { BackgroundGlow } from '@/components/design/BackgroundGlow'
import { GlassCard } from '@/components/design/GlassCard'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { applyRestrictions, getAnalysisById } from '@/lib/analysis/analyser'
import { decodeHtml } from '@/lib/decodeHtml'
import { parseAnalyseResponse, type AnalyseResponse } from '@/lib/analysis/types'
import { applyColorCap, resolveDisplayScore } from '@/lib/analysis/scoreCap'
import { catalogTitle, displayTitle } from '@/lib/analysis/displayTitle'
import { db } from '@/lib/supabase/client'
import { isProductCategory } from '@/lib/ai/categorize'
import { categoryLabel } from '@/lib/categoryLabel'
import { computeEssentiel, type EssentielData } from '@/lib/essentiel/engine'
import {
  cacheAnalysisRow,
  getCachedAnalysisRow,
} from '@/lib/storage/session'
import { resolveAndCacheProductImage } from '@/lib/storage/productImageCache'
import { resolveCatalogIdentity } from '@/lib/catalog/resolveCatalogIdentity'
import { leafLabelFromCategorySlug } from '@/constants/categories'
import type { AnalysisRow } from '@/lib/supabase/types'
import { useProfile } from '@/hooks/useProfile'
import { useRoutine } from '@/hooks/useRoutine'
import { useAppConfig } from '@/hooks/useAppConfig'
import { createPageScroll } from '@/hooks/useSeen'
import { readSavedCheck } from '@/lib/analysis/personalBlocks'
import { opensTight } from '@/lib/offer/sheetAlternatives'

/** Base du lien de partage web (page publique /a/[id] sur le twin web). */
const SHARE_BASE_URL = 'https://cosme-check.com'

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready'
      result: AnalyseResponse
      essentiel: EssentielData
      title: string
      categoryText: string | null
      /** Catégorie précise (slug famille/sous/feuille) pour produits analysés. */
      categoryPrecise: string | null
      favori: boolean
      brand: string | null
      productLabel: string | null
      productType: string | null
      createdAt: string | null
      inciText: string
      /** EAN stocké sur la ligne (scan / clic reco / recherche) — fiable pour les
       *  alternatives, contrairement à la résolution par marque+nom. */
      ean: string | null
    }

const AnalyseDetailScreen: FC = () => {
  const { id } = useLocalSearchParams<{ id: string }>()
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [productImageUrl, setProductImageUrl] = useState<string | null>(null)
  // Score catalogue propriétaire CosmeCheck (catalog.score) + dernière sous-catégorie,
  // résolus depuis le catalogue par marque+nom. catalog.score est la SOURCE DE VÉRITÉ
  // du score (l'écran doit l'afficher, pas le score calculé de result_json).
  const [catalogScore, setCatalogScore] = useState<number | null>(null)
  // Compteurs pénalisants DU CATALOGUE (sidecar product_score_cap). Le plafond
  // couleur doit être calculé sur les MÊMES compteurs que la recherche, sinon la
  // fiche et la liste plafonnent différemment le même produit.
  const [catalogCounts, setCatalogCounts] = useState<{ orange: number; rouge: number } | null>(null)
  const [leafCategory, setLeafCategory] = useState<string | null>(null)
  // EAN + slug de catégorie catalogue — pour la section Outils (signalement /
  // envoi de photo). Restent null si le produit n'est pas au catalogue.
  const [catalogEan, setCatalogEan] = useState<string | null>(null)
  const [catalogCategorySlug, setCatalogCategorySlug] = useState<string | null>(null)
  const scrollRef = useRef<ScrollView>(null)
  /** La page dit quand elle défile : un bloc ne compte comme vu que s'il est à l'écran. */
  const [pageScroll] = useState(createPageScroll)
  const reduceMotion = useReducedMotion()
  const { restrictions } = useProfile()
  const { addToRoutine, isInRoutine } = useRoutine()
  const { config: appConfig } = useAppConfig()
  const [routinePending, setRoutinePending] = useState(false)
  // Ouverture de la modale « Ajouter une photo » depuis le placeholder image du
  // haut (même sheet que l'outil « Ajouter une photo de ce produit » du bas).
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false)

  // Champs stables extraits de l'état « ready » : les deux effets de résolution
  // catalogue ci-dessous en dépendent au lieu de l'objet `state` entier (qui
  // change 2x par ouverture : cache-ready puis réseau-ready) → pas de re-run
  // quand les valeurs n'ont pas bougé.
  const isReady = state.status === 'ready'
  const productEan = state.status === 'ready' ? state.ean : null
  const productBrand = state.status === 'ready' ? state.brand : null
  const productName = state.status === 'ready' ? state.productLabel : null

  // Hydrate l'URL image produit :
  //   1. cache AsyncStorage (instantané, mis en place au pick depuis catalogue
  //      / lien / web)
  //   2. EAN si disponible (source de vérité déterministe)
  //   3. fallback catalogue via brand+name (RPC ILIKE) → 1 seul appel DB par
  //      analyse historique, puis re-cachée pour les prochaines fois
  // Le schéma `analyses` n'a pas de colonne image_url, d'où ce mécanisme.
  useEffect(() => {
    if (!id || !isReady) return
    let cancelled = false
    void resolveAndCacheProductImage(id, productEan, productBrand, productName).then(
      (url) => {
        if (!cancelled) setProductImageUrl(url)
      },
    )
    return () => {
      cancelled = true
    }
  }, [id, isReady, productEan, productBrand, productName])

  // Résout le score catalogue CosmeCheck (catalog.score) + la dernière sous-catégorie.
  // Seule une correspondance par EAN EXACT prête sa note, ses compteurs et son
  // EAN à la fiche. Une correspondance par nom (recherche floue, produit sans
  // code-barres : photo, saisie, lien) peut être UN AUTRE PRODUIT : elle ne
  // fournit plus que la sous-catégorie, et la note reste celle de l'analyse,
  // calculée sur les ingrédients affichés (bug bêta 28 sept 2026 : « Déodorant
  // Fa » 6,82 affichait la note 20 d'un autre déodorant).
  useEffect(() => {
    if (!isReady) return
    let cancelled = false
    void resolveCatalogIdentity(productBrand, productName, productEan).then((info) => {
      if (cancelled || !info) return
      setLeafCategory(leafLabelFromCategorySlug(info.category))
      if (info.source !== 'ean') return
      setCatalogScore(info.score)
      setCatalogCounts(
        info.countOrange == null && info.countRouge == null
          ? null
          : { orange: info.countOrange ?? 0, rouge: info.countRouge ?? 0 },
      )
      setCatalogEan(info.ean)
      setCatalogCategorySlug(info.category)
    })
    return () => {
      cancelled = true
    }
  }, [isReady, productEan, productBrand, productName])

  // Restrictions stables PAR CONTENU : useProfile renvoie un nouvel objet à chaque
  // écriture de `preferences` (notifications, profil beauté…), ce qui relançait
  // tout le chargement de la fiche (squelette puis animations rejouées), y compris
  // pour les fiches restées dans la pile sous l'écran courant.
  const restrictionsKey = JSON.stringify(restrictions ?? null)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableRestrictions = useMemo(() => restrictions, [restrictionsKey])

  const buildReadyState = useCallback(
    (row: AnalysisRow): LoadState => {
      const parsed = parseAnalyseResponse(row.result_json)
      if (!parsed) {
        return { status: 'error', message: "Le résultat de cette analyse est illisible." }
      }
      // Applique les restrictions de l'utilisateur (is_restricted sur chaque item).
      // Nécessaire au rechargement depuis la BD car le flag n'est pas persisté.
      const result = applyRestrictions(parsed, stableRestrictions) as AnalyseResponse
      const category = isProductCategory(result.category) ? result.category : null
      const essentiel = computeEssentiel(result, {
        category,
        productType: row.product_type ?? result.productType ?? null,
      })
      // Titre = le nom que l'utilisateur voit (son renommage gagne) ; `productLabel`
      // juste en dessous reste le nom RÉEL du produit, seul utilisable pour
      // retrouver la ligne catalogue, l'image et les alternatives.
      const title = decodeHtml(displayTitle(row, '')) || 'Analyse de votre liste'
      const categoryText = categoryLabel(category) ?? row.product_type ?? null
      return {
        status: 'ready',
        result,
        essentiel,
        title,
        categoryText,
        categoryPrecise: (row as { category_precise?: string | null }).category_precise ?? null,
        favori: (row as { favori?: boolean | null }).favori ?? false,
        brand: decodeHtml(row.brand?.trim()) || null,
        productLabel: decodeHtml(catalogTitle(row, '')) || null,
        productType: row.product_type ?? result.productType ?? null,
        createdAt: row.created_at ?? null,
        inciText: row.input_text ?? '',
        ean: (row as { ean?: string | null }).ean ?? null,
      }
    },
    [stableRestrictions],
  )

  // Le chargement ne dépend que de l'analyse (id) ; il lit la dernière version
  // de buildReadyState via une ref et garde la ligne pour la réappliquer.
  const buildRef = useRef(buildReadyState)
  buildRef.current = buildReadyState
  const lastRowRef = useRef<AnalysisRow | null>(null)

  const load = useCallback(async () => {
    if (!id) {
      setState({ status: 'error', message: "Identifiant d'analyse manquant." })
      return
    }
    setState({ status: 'loading' })
    // 1. Cache local d'abord (TTL 24h, hydrate instantanément).
    let servedFromCache = false
    try {
      const cached = await getCachedAnalysisRow(id)
      if (cached) {
        lastRowRef.current = cached
        setState(buildRef.current(cached))
        servedFromCache = true
        // PAS de return : on revalide en arrière-plan. Le serveur a pu enrichir
        // la ligne après coup (ex. backfill de l'EAN d'une analyse créée sur web)
        // → sinon l'image (EAN-only) et les alternatives resteraient vides ici
        // alors qu'elles marchent sur le web qui lit toujours frais.
      }
    } catch {
      // AsyncStorage indisponible : on tombe sur la branche réseau.
    }
    // 2. Fetch DB (frais). Si on a déjà rendu le cache, c'est une revalidation
    // silencieuse : on ne bascule en erreur que si on n'avait rien à afficher.
    try {
      const row = await getAnalysisById(id)
      if (!row) {
        if (!servedFromCache) {
          setState({ status: 'error', message: "Cette analyse est introuvable." })
        }
        return
      }
      lastRowRef.current = row
      const ready = buildRef.current(row)
      setState(ready)
      if (ready.status === 'ready') {
        // Best-effort : on n'attend pas la fin de l'écriture pour répondre.
        void cacheAnalysisRow(row).catch(() => {})
      }
    } catch (e) {
      if (!servedFromCache) {
        setState({
          status: 'error',
          message:
            e instanceof Error ? e.message : "Impossible de charger l'analyse.",
        })
      }
    }
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  // Restrictions réellement modifiées : on les réapplique sur la ligne déjà
  // chargée, sans repasser par « chargement » (pas de squelette ni de remontage).
  const skipFirstBuild = useRef(true)
  useEffect(() => {
    if (skipFirstBuild.current) {
      skipFirstBuild.current = false
      return
    }
    const row = lastRowRef.current
    if (row) setState(buildReadyState(row))
  }, [buildReadyState])

  const handleIngredientPress = useCallback((slug: string) => {
    router.push(ROUTES.INGREDIENT.DETAIL(slug))
  }, [])

  const handleViewRestrictions = useCallback(() => {
    router.push(ROUTES.PROFILE.RESTRICTIONS)
  }, [])

  const handleRequestScrollTo = useCallback((y: number) => {
    // y est relatif au contenu du panel ; le panel est rendu après l'en-tête,
    // mais ScrollView.scrollTo prend une coordonnée relative au contenu
    // scrollé. On approxime en ajoutant un offset d'en-tête fixe.
    scrollRef.current?.scrollTo({ y: y + HEADER_OFFSET, animated: !reduceMotion })
  }, [reduceMotion])

  // Score de verdict (étoiles « Qualité » + jauge) = catalog.score si dispo, sinon
  // result_json. On applique le MÊME plafond couleur que la recherche
  // (ProductSearchMode → applyColorCap) : sans lui, une note stockée corrompue
  // (ex. Kalos 17,47 avec 2 rouges) s'affichait « 5 étoiles vertes » sur la fiche
  // alors que la recherche la plafonnait en orange. Le plafond ne touche QUE les
  // notes qui violent l'invariant (≥1 rouge → ≤12,9 ; ≥2 rouges / ≥4 oranges →
  // ≤8,9) ; une note saine est inchangée. Aligne fiche ↔ recherche ↔ jauge.
  const { effectiveVerdictScore, penalizingCount } = useMemo(() => {
    if (state.status !== 'ready') return { effectiveVerdictScore: null as number | null, penalizingCount: 0 }
    // Le catalogue gagne dès qu'il porte une note (resolveDisplayScore) ; le
    // score de result_json ne sert que pour un produit hors catalogue.
    const baseScore = resolveDisplayScore(catalogScore, state.result.score)
    // Plafond couleur sur les compteurs de la MÊME source que la note : ceux du
    // catalogue quand la note vient du catalogue, ceux de l'analyse sinon. C'est
    // ce qui garantit fiche == recherche == alternatives pour un même produit.
    const capCounts =
      catalogScore != null && catalogCounts
        ? catalogCounts
        : { orange: state.result.counts.orange ?? 0, rouge: state.result.counts.rouge ?? 0 }
    const effectiveVerdictScore =
      baseScore == null ? null : applyColorCap(baseScore, capCounts.orange, capCounts.rouge)
    // Le compteur affiché reste celui des couleurs RÉELLEMENT listées en dessous.
    const penalizingCount = (state.result.counts.orange ?? 0) + (state.result.counts.rouge ?? 0)
    return { effectiveVerdictScore, penalizingCount }
  }, [state, catalogScore, catalogCounts])

  // Les alternatives s'ouvrent en haut : ce qui est au-dessus se resserre dès l'ouverture.
  const tight = useMemo(
    () =>
      state.status === 'ready' &&
      opensTight(readSavedCheck(state.result)?.compatibility?.score ?? null, effectiveVerdictScore),
    [state, effectiveVerdictScore],
  )

  const alreadyInRoutine = id ? isInRoutine(id) : false

  // Tap sur « Ajouter à ma routine » : ajout direct (liste unifiée, aucun choix
  // de bloc). Parité avec le web.
  const handleAddRoutine = useCallback(async () => {
    if (!id || alreadyInRoutine || routinePending) return
    setRoutinePending(true)
    try {
      await addToRoutine(id, 'daily')
    } catch {
      Alert.alert('Erreur', "Impossible d'ajouter ce produit à ta routine.")
    } finally {
      setRoutinePending(false)
    }
  }, [id, alreadyInRoutine, routinePending, addToRoutine])

  const [promesseModalOpen, setPromesseModalOpen] = useState(false)

  const handleVoirPromesse = useCallback(() => {
    if (state.status !== 'ready') return
    setPromesseModalOpen(true)
  }, [state.status])

  const handleShare = useCallback(async () => {
    if (state.status !== 'ready') return
    // Garde feature flag (Paramètres admin) : partage public désactivé.
    if (!appConfig.flag_public_share) return
    const url = `${SHARE_BASE_URL}/a/${id}`
    // Rend l'analyse lisible publiquement (lecture seule) sur la page /a/[id].
    // IMPORTANT : on ATTEND l'update (sinon en fire-and-forget il ne se termine
    // pas avant l'ouverture de la feuille de partage → flag jamais persisté →
    // lien partagé en 404). RLS : le propriétaire peut flagger sa ligne.
    try {
      await db().from('analyses').update({ shared: true }).eq('id', id)
    } catch {
      /* best-effort : on partage quand même */
    }
    try {
      await Share.share({
        message: `${state.title} : analyse CosmeCheck\n${url}`,
        url,
      })
    } catch {
      /* user cancelled */
    }
  }, [state, id, appConfig.flag_public_share])

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <BackgroundGlow />

      {/* En haut : revenir, et partager */}
      <View style={styles.topBar}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.TABS.HOME))}
          hitSlop={12}
          style={styles.backPill}
          accessibilityRole="button"
          accessibilityLabel="Retour"
        >
          <Ionicons name="chevron-back" size={16} color={colors.ink} />
          <Text style={styles.backPillText}>Retour</Text>
        </Pressable>
        {/* Partage public : masqué si le réglage de l'admin est coupé. */}
        {state.status === 'ready' && appConfig.flag_public_share ? (
          <Pressable
            onPress={() => void handleShare()}
            hitSlop={12}
            style={styles.backPill}
            accessibilityRole="button"
            accessibilityLabel="Partager cette fiche"
          >
            <Ionicons name="share-social-outline" size={16} color={colors.ink} />
            <Text style={styles.backPillText}>Partager</Text>
          </Pressable>
        ) : null}
      </View>

      {state.status === 'loading' ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={styles.loadingText}>Chargement de l'analyse…</Text>
        </View>
      ) : state.status === 'error' ? (
        <View style={styles.center}>
          <GlassCard style={styles.errorCard} padding={spacing['2xl']}>
            <View style={styles.errorIcon}>
              <Ionicons name="alert-circle-outline" size={32} color={colors.rating.rouge.text} />
            </View>
            <Text style={styles.errorTitle}>Oups</Text>
            <Text style={styles.errorMsg}>{state.message}</Text>
            <View style={styles.errorActions}>
              <Pressable
                onPress={() => void load()}
                haptic="primary"
                style={({ pressed }) => [styles.retryBtn, pressed && styles.btnPressed]}
                accessibilityRole="button"
              >
                <Text style={styles.retryText}>Réessayer</Text>
              </Pressable>
              <Pressable
                onPress={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.TABS.HOME))}
                style={({ pressed }) => [styles.homeBtn, pressed && styles.btnPressed]}
                accessibilityRole="button"
              >
                <Text style={styles.homeText}>Retour</Text>
              </Pressable>
            </View>
          </GlassCard>
        </View>
      ) : (
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          onScroll={pageScroll.moved}
          scrollEventThrottle={250}
        >
          <ProductTopCard
            tight={tight}
            title={state.title}
            brand={state.brand}
            // La catégorie la plus précise qu'on connaisse, sinon le type de produit.
            category={
              leafCategory ||
              (state.categoryPrecise ? leafLabelFromCategorySlug(state.categoryPrecise) : null) ||
              state.categoryText
            }
            imageUrl={productImageUrl}
            score={effectiveVerdictScore}
            inRoutine={alreadyInRoutine}
            routineBusy={routinePending}
            onAddPhoto={() => setPhotoSheetOpen(true)}
            onPromise={handleVoirPromesse}
            onRoutine={() => void handleAddRoutine()}
          />

          <AnalysisResultPanel
            analysisId={id}
            createdAt={state.createdAt}
            tight={tight}
            page={pageScroll}
            inciText={state.inciText}
            result={state.result}
            essentiel={state.essentiel}
            onIngredientPress={handleIngredientPress}
            onViewRestrictionsPress={handleViewRestrictions}
            onRequestScrollTo={handleRequestScrollTo}
            reduceMotion={reduceMotion}
            productImageUrl={productImageUrl}
            brand={state.brand}
            productName={state.productLabel}
            verdictScore={effectiveVerdictScore}
            penalizingCount={penalizingCount}
            productEan={state.ean ?? catalogEan}
            category={catalogCategorySlug ?? state.categoryPrecise ?? state.categoryText}
            productType={state.productType}
          />
        </ScrollView>
      )}

      {/* Modale "Analyser la promesse" — flow auto identify→fetch→coherence. */}
      {state.status === 'ready' ? (
        <PromesseFlowModal
          visible={promesseModalOpen}
          onClose={() => setPromesseModalOpen(false)}
          inci={state.inciText}
          productLabel={state.productLabel}
          brand={state.brand}
          productType={state.productType}
          analysisId={id ?? null}
        />
      ) : null}

      {/* Modale « Ajouter une photo » — ouverte depuis le placeholder image du
          haut. Mêmes props que l'outil « Ajouter une photo » du bas
          (ProductToolsSection) → comportement identique. */}
      {state.status === 'ready' ? (
        <SubmitProductPhotosSheet
          visible={photoSheetOpen}
          onClose={() => setPhotoSheetOpen(false)}
          productEan={state.ean ?? catalogEan}
          brand={state.brand}
          productName={state.productLabel}
          category={catalogCategorySlug ?? state.categoryPrecise ?? state.categoryText}
        />
      ) : null}
    </SafeAreaView>
  )
}

export default AnalyseDetailScreen

/** Hauteur approximative de l'en-tête produit (titre + catégorie + jauge),
 *  ajoutée à l'offset des lignes d'ingrédients pour le scroll-to. */
const HEADER_OFFSET = 96

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  backPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },
  backPillText: { fontFamily: fontFamilies.semiBold, fontSize: 13, color: colors.ink },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.base,
  },
  loadingText: {
    ...typography.smallMedium,
    color: colors.inkMuted,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.xs,
    paddingBottom: spacing['4xl'],
    gap: spacing.base,
  },
  errorCard: {
    alignItems: 'center',
    width: '100%',
  },
  errorIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.rating.rouge.bg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.base,
  },
  errorTitle: {
    ...typography.h3,
    color: colors.ink,
    marginBottom: spacing.xs,
  },
  errorMsg: {
    ...typography.body,
    color: colors.inkMuted,
    textAlign: 'center',
    marginBottom: spacing.xl,
  },
  errorActions: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  retryBtn: {
    backgroundColor: colors.accent,
    borderRadius: radius.full,
    paddingVertical: 12,
    paddingHorizontal: 24,
  },
  retryText: {
    ...typography.button,
    color: colors.surface,
  },
  homeBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
    paddingVertical: 12,
    paddingHorizontal: 24,
  },
  homeText: {
    ...typography.button,
    color: colors.ink,
  },
  btnPressed: {
    opacity: 0.85,
  },
})

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
