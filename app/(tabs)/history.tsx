/**
 * HistoryScreen — onglet Historique.
 *
 * - En-tête (28/09/2026) : titre + « Comparer » à droite (à la place des crédits
 *   et du bouton menu), puis sélecteur Analyses / Favoris / Promesses. L'onglet
 *   Promesses (ex-onglet de la barre du bas) rend PromessesList ; `?tab=` choisit
 *   l'onglet à l'ouverture (ROUTES.TABS.PROMESSES y mène).
 * - « Analyses » (31/12/2026) montre TOUT ce qui a été scanné ou analysé : une
 *   ligne par produit, rangée par jour ou par note. Les analyses viennent de
 *   `lib/history/loadAnalyses`, les produits scannés sans avoir été ouverts de
 *   `hooks/useScanHistory`. Fusion, journées, comptes et phrase de tête : fonctions
 *   pures testées (`lib/history/timeline`, `lib/history/historyView`).
 * - Recherche par nom, marque OU ingrédient (ingrédients des 50 dernières analyses).
 * - « Comparer » et « Favoris » ne montrent que des analyses. Comparer : sélection
 *   de max 2 (remplace la plus ancienne), CTA → /compare?ids=a,b.
 * - Feuille d'actions par analyse : renommer (update analyses.name) / supprimer
 *   (delete analyses), via une Modal bottom-sheet.
 * - CTA par analyse "Analyser la promesse" → /promesses/{coherenceId} si une
 *   analyse de cohérence existe déjà, sinon PromesseFlowModal.
 */

import { type FC, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
} from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { router, useLocalSearchParams, useNavigation } from 'expo-router'
import type { ParamListBase } from '@react-navigation/native'
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { colors } from '@/constants/colors'
import { spacing, radius } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { ROUTES } from '@/constants/routes'
import { db } from '@/lib/supabase/client'
import { prefetchEanAnalysis } from '@/lib/analysis/eanAnalysisPrefetch'
import { invalidateAnalysisLists } from '@/lib/analysis/invalidateLists'
import { phCapture } from '@/lib/analytics/posthog'
import { fetchProductByEan } from '@/lib/catalog/productByEan'
import type { HistoryItem } from '@/lib/history/analysisItem'
import { deviceOffsetAt } from '@/lib/history/days'
import { historyView, type HistoryScope, type HistorySort } from '@/lib/history/historyView'
import { loadAnalyses, readAnalysisInci } from '@/lib/history/loadAnalyses'
import type { ScannedProductInfo } from '@/lib/history/scanPages'
import { mergeHistory, type HistoryRow, type MergedHistory } from '@/lib/history/timeline'
import { invalidateCachedAnalysisRow } from '@/lib/storage/session'
import { useAuth } from '@/hooks/useAuth'
import { useLaunchAlternative } from '@/hooks/useLaunchAlternative'
import { useScanHistory } from '@/hooks/useScanHistory'
import { useScreenActive } from '@/hooks/useScreenActive'
import { BackgroundGlow } from '@/components/design/BackgroundGlow'
import { StaggerItem } from '@/components/design/motion'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { ProcessingOverlay } from '@/components/shared/ProcessingOverlay'
import { ScreenHeader } from '@/components/shared/ScreenHeader'
import { SearchBar } from '@/components/shared/SearchBar'
import { SegmentedControl } from '@/components/shared/SegmentedControl'
import { showToast } from '@/components/shared/Toast'
import { HistoryDayHeader } from '@/components/history/HistoryDayHeader'
import { HistoryEmptyState } from '@/components/history/HistoryEmptyState'
import { HistoryItemActions } from '@/components/history/HistoryItemActions'
import { HistoryNoticeLine } from '@/components/history/HistoryNoticeLine'
import { HistoryRowCard } from '@/components/history/HistoryRowCard'
import { HistorySortToggle } from '@/components/history/HistorySortToggle'
import { ScannedRowCard } from '@/components/history/ScannedRowCard'
import { UnknownCodesRow } from '@/components/history/UnknownCodesRow'
import { PromesseFlowModal } from '@/components/promesses/PromesseFlowModal'
import { PromessesList } from '@/components/promesses/PromessesList'
import { ContributeProductSheet } from '@/components/scan/ContributeProductSheet'
import { TAB_CONTENT_BOTTOM } from '@/components/navigation/BottomTabBar'

type HistoryTab = 'analyses' | 'favoris' | 'promesses'

const TABS = [
  { key: 'analyses', label: 'Analyses' },
  { key: 'favoris', label: 'Favoris' },
  { key: 'promesses', label: 'Promesses' },
] as const

const parseTab = (raw: unknown): HistoryTab =>
  raw === 'favoris' || raw === 'promesses' ? raw : 'analyses'

const NOTHING: MergedHistory<HistoryItem> = { entries: [], unknown: [] }

/** Sous ce nombre de lignes, l'écran n'est pas plein : on lit la suite sans attendre. */
const FULL_SCREEN_ROWS = 12

/** Composition trop courte pour être analysée (même seuil que `useLaunchAlternative`). */
const MIN_INCI_LENGTH = 10

const openAnalysis = (item: HistoryItem) => router.push(ROUTES.ANALYSE.DETAIL(item.id))
const openScanner = () => router.push({ pathname: ROUTES.TABS.SCAN, params: { mode: 'barcode' } })

const HistoryScreen: FC = () => {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const insets = useSafeAreaInsets()
  const queryClient = useQueryClient()
  const active = useScreenActive()
  // Écran d'origine à retrouver si l'onglet a été ouvert depuis une autre page
  // (ex. la feuille « Vérifier une promesse »). Affiche alors un chevron retour
  // dans l'en-tête.
  const { returnTo: returnToParam, tab: tabParam } = useLocalSearchParams<{
    returnTo?: string
    tab?: string
  }>()
  const returnTo = typeof returnToParam === 'string' && returnToParam ? returnToParam : null

  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<HistorySort>('date')
  const [tab, setTab] = useState<HistoryTab>(() => parseTab(tabParam))
  const [selectMode, setSelectMode] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [promesseModalFor, setPromesseModalFor] = useState<HistoryItem | null>(null)
  const [actionsFor, setActionsFor] = useState<HistoryItem | null>(null)
  /** Code sans fiche dont on envoie les photos. */
  const [photosFor, setPhotosFor] = useState<string | null>(null)
  /** Journées dont les codes sans fiche sont dépliés. */
  const [openDays, setOpenDays] = useState<number[]>([])

  // Arrivée par la barre du bas : « Analyses » par défaut. Un onglet reste
  // monté, donc sans ça le dernier choix (Favoris, Promesses) survivait. Mais
  // SEULEMENT au tap sur l'onglet : au retour d'une fiche ouverte depuis
  // Favoris ou Promesses, on reste sur la liste d'où l'on venait (le reset à
  // chaque focus renvoyait sur « Analyses » après chaque fiche consultée).
  const navigation = useNavigation<BottomTabNavigationProp<ParamListBase>>()
  useEffect(
    () => navigation.addListener('tabPress', () => setTab('analyses')),
    [navigation],
  )

  // Lien explicite (?tab=promesses, cf. ROUTES.TABS.PROMESSES) : il choisit la
  // liste et il est CONSOMMÉ (effacé des paramètres), sinon il resterait collé
  // à la route et ramènerait sur Promesses aux arrivées suivantes.
  useEffect(() => {
    if (!tabParam) return
    setTab(parseTab(tabParam))
    router.setParams({ tab: undefined })
  }, [tabParam])

  // ── Lecture ────────────────────────────────────────────────────────────────
  // Périmées par `invalidateAnalysisLists` ou un scan, les deux listes sont relues
  // au retour sur l'écran, jamais pendant qu'il est caché (l'onglet reste monté).
  const queryKey = ['history', userId] as const
  const {
    data: items,
    isError: analysesFailed,
    refetch: refetchAnalyses,
  } = useQuery<HistoryItem[]>({
    queryKey,
    enabled: active && userId !== null,
    queryFn: () => loadAnalyses(userId as string),
  })
  const {
    lines,
    status: scanStatus,
    frontier,
    moreFailed,
    isFetching: scansFetching,
    canLoadMore,
    loadMore,
    refresh: refreshScans,
  } = useScanHistory(userId, active && tab === 'analyses')

  // L'heure qui nomme les journées, remise à jour à chaque retour sur l'écran.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (active) setNow(Date.now())
  }, [active])

  const [refreshing, setRefreshing] = useState(false)
  const refresh = useCallback(async () => {
    if (!userId) return
    setRefreshing(true)
    const [analyses, scansOk] = await Promise.all([refetchAnalyses(), refreshScans()])
    setNow(Date.now())
    setRefreshing(false)
    if (analyses.isError || !scansOk) {
      showToast("Impossible d'actualiser. Vérifie ta connexion.", 'error')
    }
  }, [userId, refetchAnalyses, refreshScans])

  // ── Ce que la liste montre ─────────────────────────────────────────────────
  const favorisOnly = tab === 'favoris'
  const scope: HistoryScope = favorisOnly ? 'favoris' : selectMode ? 'analyses' : 'tout'
  const merged = useMemo(
    // Sans les analyses, un produit déjà étudié passerait pour « seulement scanné ».
    () => (items ? mergeHistory(items, lines) : NOTHING),
    [items, lines],
  )
  const view = useMemo(
    () =>
      historyView(merged, {
        scope,
        sort,
        search: selectMode ? '' : search,
        scans: { status: scanStatus, frontier, moreFailed, isFetching: scansFetching },
        now,
        offsetAt: deviceOffsetAt,
      }),
    [merged, scope, sort, search, selectMode, scanStatus, frontier, moreFailed, scansFetching, now],
  )
  const hasHistory = merged.entries.length > 0 || merged.unknown.length > 0
  const comparableCount = useMemo(
    () => merged.entries.filter((e) => e.kind === 'analysis' && (!favorisOnly || e.favori)).length,
    [merged, favorisOnly],
  )

  // Suite des scans : en bas de la liste, tant que l'écran n'est pas plein, ou tout
  // d'un coup quand la vue en a besoin (tri par note, recherche). La fin de liste est
  // retenue AVEC son nombre de lignes : un paquet qui n'en ajoute aucune (rien que
  // des produits déjà vus) laisse la liste telle quelle, et FlatList ne préviendrait
  // pas une seconde fois.
  const rowCount = view.rows.length
  const [endReachedAt, setEndReachedAt] = useState(-1)
  const wantsMore =
    tab === 'analyses' &&
    !selectMode &&
    (view.needsAllScans || endReachedAt === rowCount || rowCount < FULL_SCREEN_ROWS)
  useEffect(() => {
    if (active && wantsMore && canLoadMore && !moreFailed) loadMore()
  }, [active, wantsMore, canLoadMore, moreFailed, loadMore])

  const retryScans = () => {
    if (scanStatus === 'error') void refreshScans()
    else loadMore()
  }

  // ── Mutations renommer / supprimer ─────────────────────────────────────────
  const renameMutation = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const { error } = await db().from('analyses').update({ name }).eq('id', id)
      if (error) throw error
    },
    onSuccess: (_data, vars) => {
      // Invalide aussi le cache local row (le titre a changé).
      void invalidateCachedAnalysisRow(vars.id).catch(() => {})
      invalidateAnalysisLists(queryClient)
    },
    onError: () => showToast('Renommage impossible. Réessaie.', 'error'),
  })

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db().from('analyses').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: (_data, id) => {
      // Retire aussi la ligne de la sélection si besoin.
      setSelected((prev) => prev.filter((x) => x !== id))
      void invalidateCachedAnalysisRow(id).catch(() => {})
      // Accueil (« Dernière analyse »), Favoris, Routine : plus de produit disparu.
      invalidateAnalysisLists(queryClient, { routine: true })
    },
    onError: () => showToast('Suppression impossible. Réessaie.', 'error'),
  })

  const { mutate: saveFavori } = useMutation({
    mutationFn: async ({ id, favori }: { id: string; favori: boolean }) => {
      const { error } = await db().from('analyses').update({ favori }).eq('id', id)
      if (error) throw error
    },
    // Optimiste : on bascule la valeur dans le cache liste avant le retour serveur.
    onMutate: async ({ id, favori }) => {
      await queryClient.cancelQueries({ queryKey })
      const prev = queryClient.getQueryData<HistoryItem[]>(queryKey)
      queryClient.setQueryData<HistoryItem[]>(queryKey, (old) =>
        old?.map((it) => (it.id === id ? { ...it, favori } : it)),
      )
      return { prev }
    },
    onError: (_e, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKey, ctx.prev)
      showToast('Action impossible. Réessaie.', 'error')
    },
    onSuccess: (_data, vars) => {
      void invalidateCachedAnalysisRow(vars.id).catch(() => {})
      // La carte + page « Mes favoris » lisent la query ['favorites'].
      void queryClient.invalidateQueries({ queryKey: ['favorites'] })
    },
  })

  const toggleFavori = useCallback(
    (item: HistoryItem) => {
      const favori = !item.favori
      saveFavori({ id: item.id, favori })
      showToast(favori ? 'Ajouté aux favoris' : 'Retiré des favoris', 'success')
    },
    [saveFavori],
  )

  // ── Sélection / comparaison ─────────────────────────────────────────────────
  const toggleSelect = useCallback(({ id }: HistoryItem) => {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id)
      if (prev.length < 2) return [...prev, id]
      // Déjà 2 sélectionnés → remplace le plus ancien (premier).
      return [prev[1], id]
    })
  }, [])

  const startSelect = () => {
    setSelectMode(true)
    setSelected([])
  }

  const cancelSelect = () => {
    setSelectMode(false)
    setSelected([])
  }

  const changeTab = (next: HistoryTab) => {
    // La sélection « Comparer » ne survit pas à un changement d'onglet.
    if (selectMode) cancelSelect()
    setTab(next)
  }

  const compare = () => {
    if (selected.length !== 2) return
    router.push(`${ROUTES.COMPARE.INDEX}?ids=${selected.join(',')}` as never)
    cancelSelect()
  }

  // ── Ouvertures ─────────────────────────────────────────────────────────────
  const goToPromesse = useCallback(
    async (item: HistoryItem) => {
      if (item.latestCoherenceId) {
        router.push(ROUTES.PROMESSES.DETAIL(item.latestCoherenceId))
        return
      }
      // Ouvre le flow auto (PromesseFlowModal) comme sur l'écran d'analyse. La
      // composition d'une analyse ancienne n'est lue qu'à ce moment-là.
      try {
        const inciText = item.inciText ?? (await readAnalysisInci(item.id))
        if (navigation.isFocused()) setPromesseModalFor({ ...item, inciText })
      } catch {
        showToast('Impossible de lire cette analyse. Vérifie ta connexion.', 'error')
      }
    },
    [navigation],
  )

  const { analyze, isAnalyzing } = useLaunchAlternative()
  const analyzeRef = useRef(analyze)
  useEffect(() => {
    analyzeRef.current = analyze
  }, [analyze])

  // Produit seulement scanné : sa composition est lue ici, pas dans la liste, puis
  // la fiche s'ouvre comme depuis une alternative (chemin rapide compris).
  const [openingEan, setOpeningEan] = useState<string | null>(null)
  const openingRef = useRef(false)
  const openScanned = useCallback(
    async (product: ScannedProductInfo) => {
      if (openingRef.current) return
      openingRef.current = true
      setOpeningEan(product.ean)
      try {
        const [row] = await Promise.all([
          fetchProductByEan(product.ean),
          prefetchEanAnalysis(queryClient, product.ean),
        ])
        // Partie ailleurs pendant la lecture : on n'ouvre rien par-dessus.
        if (!navigation.isFocused()) return
        const ingredientsText = row?.ingredients_text?.trim() ?? ''
        if (ingredientsText.length < MIN_INCI_LENGTH) {
          showToast("On n'a pas encore la composition de ce produit.")
          return
        }
        phCapture('history_scan_opened')
        await analyzeRef.current({
          ean: product.ean,
          brand: product.brand,
          name: product.name,
          imageUrl: product.imageUrl,
          score: row?.score ?? null,
          scoreLabel: null,
          scoreTone: null,
          countTotal: null,
          ingredientsText,
          countOrange: row?.count_orange ?? 0,
          countRouge: row?.count_rouge ?? 0,
        })
      } catch {
        showToast("Impossible d'ouvrir ce produit. Vérifie ta connexion.", 'error')
      } finally {
        openingRef.current = false
        setOpeningEan(null)
      }
    },
    [navigation, queryClient],
  )

  const toggleDay = useCallback((day: number) => {
    setOpenDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]))
  }, [])

  // ── Rendu ──────────────────────────────────────────────────────────────────
  const renderItem = useCallback(
    ({ item: row, index }: ListRenderItemInfo<HistoryRow<HistoryItem>>) => {
      if (row.type === 'day') return <HistoryDayHeader label={row.label} count={row.count} />
      if (row.type === 'unknown') {
        return (
          <UnknownCodesRow
            day={row.day}
            codes={row.codes}
            open={openDays.includes(row.day)}
            onToggle={toggleDay}
            onSendPhotos={setPhotosFor}
          />
        )
      }
      const { entry } = row
      return (
        <StaggerItem index={index} style={styles.card}>
          {entry.kind === 'analysis' ? (
            <HistoryRowCard
              item={entry.item}
              selectMode={selectMode}
              selected={selected.includes(entry.item.id)}
              onOpen={openAnalysis}
              onToggleSelect={toggleSelect}
              onOpenActions={setActionsFor}
              onAnalysePromesse={goToPromesse}
              onToggleFavori={toggleFavori}
            />
          ) : (
            <ScannedRowCard
              product={entry.product}
              opening={openingEan === entry.product.ean}
              onOpen={openScanned}
            />
          )}
        </StaggerItem>
      )
    },
    [
      openDays,
      toggleDay,
      selectMode,
      selected,
      toggleSelect,
      goToPromesse,
      toggleFavori,
      openingEan,
      openScanned,
    ],
  )

  const hint = useMemo(() => {
    if (selected.length === 0) return 'Sélectionne 2 analyses'
    if (selected.length === 1) return 'Sélectionne la 2ᵉ'
    return 'Prêt à comparer'
  }, [selected.length])

  const emptyState = () => {
    const analysesMissing = userId !== null && items === undefined
    if (
      (analysesMissing && analysesFailed) ||
      (!analysesMissing && !hasHistory && view.head?.kind === 'failed')
    ) {
      return (
        <HistoryEmptyState
          icon="cloud-offline-outline"
          title="Impossible de charger ton historique"
          text="Vérifie ta connexion, puis réessaie."
          action="Réessayer"
          onAction={() => void refresh()}
        />
      )
    }
    if (analysesMissing || (!hasHistory && view.head?.kind === 'busy')) {
      return (
        <View style={styles.center}>
          <ActivityIndicator color={colors.rose} />
        </View>
      )
    }
    const query = selectMode ? '' : search.trim()
    if (favorisOnly && query.length === 0) {
      return (
        <HistoryEmptyState
          icon="bookmark-outline"
          title="Aucun favori"
          text="Mets des produits en favori (icône signet) pour les retrouver ici."
          action="Voir tout l'historique"
          onAction={() => changeTab('analyses')}
        />
      )
    }
    if (query.length > 0) {
      // Des scans manquent encore : la ligne de tête le dit, rien n'est conclu.
      if (view.head) return null
      return (
        <HistoryEmptyState
          icon="search-outline"
          title="Aucun résultat"
          text={`Aucun produit ne correspond à « ${query} ».`}
          action="Effacer la recherche"
          onAction={() => setSearch('')}
        />
      )
    }
    return (
      <HistoryEmptyState
        icon="time-outline"
        title="Ton historique est vide"
        text="Scanne un produit : il s'affiche ici, même sans ouvrir sa fiche."
        action="Scanner un produit"
        onAction={openScanner}
        primary
      />
    )
  }

  const canCompare = selected.length === 2
  const canSort = scope === 'tout' && merged.entries.length > 1

  // En-tête de la LISTE (scrolle avec le contenu ; l'en-tête d'écran, lui,
  // reste fixe) : recherche, phrase et tri, ou consigne en mode « Comparer ».
  const listHeader = !hasHistory ? null : selectMode ? (
    <View style={[styles.headerWrap, styles.toolbar]}>
      <Text style={styles.hint}>{hint}</Text>
      <Pressable
        onPress={compare}
        haptic="primary"
        disabled={!canCompare}
        style={[styles.compareBtn, !canCompare && styles.compareBtnDisabled]}
      >
        <Text style={styles.compareText}>Comparer ({selected.length}/2)</Text>
      </Pressable>
    </View>
  ) : (
    <View style={styles.headerWrap}>
      <SearchBar
        value={search}
        onChangeText={setSearch}
        placeholder="Produit, marque ou ingrédient…"
      />
      {view.head || canSort ? (
        <View style={styles.headRow}>
          {view.head ? <HistoryNoticeLine notice={view.head} onRetry={retryScans} /> : <View />}
          {canSort ? <HistorySortToggle value={sort} onChange={setSort} /> : null}
        </View>
      ) : null}
    </View>
  )

  // « Comparer » à droite du titre : entre en sélection, puis devient « Annuler ».
  // Rien sur l'onglet Promesses (on n'y compare pas d'analyses).
  const headerAction =
    tab !== 'promesses' && comparableCount >= 2 ? (
      <Pressable
        onPress={selectMode ? cancelSelect : startSelect}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={selectMode ? 'Annuler la comparaison' : 'Comparer 2 analyses'}
        style={({ pressed }) => pressed && styles.headerActionPressed}
      >
        <Text style={styles.headerAction}>{selectMode ? 'Annuler' : 'Comparer'}</Text>
      </Pressable>
    ) : (
      <View />
    )

  return (
    <View style={styles.root}>
      <BackgroundGlow variant="minimal" />
      <ScreenHeader
        title="Historique"
        onBack={
          returnTo
            ? () => router.navigate(returnTo as Parameters<typeof router.navigate>[0])
            : undefined
        }
        right={headerAction}
        below={<SegmentedControl segments={TABS} value={tab} onChange={changeTab} />}
        menuSpace={false}
      />
      <SafeAreaView style={styles.safe} edges={[]}>
        {tab === 'promesses' ? (
          <PromessesList />
        ) : (
          <FlatList
            data={view.rows}
            keyExtractor={(row) => row.key}
            renderItem={renderItem}
            ListHeaderComponent={listHeader}
            // Un élément, pas une fonction : elle serait remontée à chaque rendu.
            ListEmptyComponent={rowCount === 0 ? emptyState() : null}
            ListFooterComponent={
              view.foot ? (
                <HistoryNoticeLine notice={view.foot} onRetry={retryScans} style={styles.foot} />
              ) : null
            }
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: insets.bottom + TAB_CONTENT_BOTTOM },
              rowCount === 0 && styles.listContentEmpty,
            ]}
            // Des centaines de lignes possibles : moins d'écrans gardés montés.
            windowSize={11}
            onEndReached={() => setEndReachedAt(rowCount)}
            onEndReachedThreshold={0.6}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
            refreshing={refreshing}
            onRefresh={() => void refresh()}
          />
        )}
      </SafeAreaView>

      <HistoryItemActions
        visible={actionsFor !== null}
        currentName={actionsFor?.title ?? ''}
        favori={actionsFor?.favori ?? false}
        onClose={() => setActionsFor(null)}
        onRename={async (newName) => {
          if (actionsFor) await renameMutation.mutateAsync({ id: actionsFor.id, name: newName })
        }}
        onDelete={async () => {
          if (actionsFor) await deleteMutation.mutateAsync(actionsFor.id)
        }}
        onToggleFavori={() => {
          if (actionsFor) toggleFavori(actionsFor)
        }}
      />

      <PromesseFlowModal
        visible={promesseModalFor !== null}
        onClose={() => setPromesseModalFor(null)}
        analysisId={promesseModalFor?.id ?? null}
        inci={promesseModalFor?.inciText ?? ''}
        productLabel={promesseModalFor?.productLabel ?? null}
        brand={promesseModalFor?.brand ?? null}
        productType={promesseModalFor?.productType ?? null}
      />

      <ContributeProductSheet
        visible={photosFor !== null}
        ean={photosFor ?? ''}
        onClose={() => setPhotosFor(null)}
      />

      <ProcessingOverlay visible={isAnalyzing} message="On décode la composition…" />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1 },
  headerWrap: {
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  // Phrase à gauche, tri à droite ; le tri passe dessous si la phrase est longue.
  headRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: spacing.sm,
    rowGap: spacing.xs,
    marginTop: spacing.md,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 36,
  },
  hint: { ...typography.xs, color: colors.inkMuted },
  headerAction: { fontFamily: fontFamilies.semiBold, fontSize: 16, color: colors.ink },
  headerActionPressed: { opacity: 0.6 },
  compareBtn: {
    backgroundColor: colors.rose,
    paddingHorizontal: spacing.base,
    paddingVertical: 8,
    borderRadius: radius.full,
  },
  compareBtnDisabled: { opacity: 0.4 },
  compareText: { ...typography.xsSemiBold, color: colors.surface },
  card: { marginBottom: spacing.md },
  foot: { justifyContent: 'center', paddingVertical: spacing.md },
  listContent: {
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
  },
  listContentEmpty: { flexGrow: 1 },
  center: { paddingTop: spacing['3xl'], alignItems: 'center' },
})

export default HistoryScreen

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
