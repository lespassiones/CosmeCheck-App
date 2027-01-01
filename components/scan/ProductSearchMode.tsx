/**
 * Rechercher un produit : par son nom, ou de catégorie en catégorie.
 *
 * L'arbre des catégories est dans l'appli (`constants/categories`) : on y descend sans
 * attendre. Supabase n'est appelé que pour les produits d'une catégorie finale
 * (`cosme_check_browse_category_slug`) ou pour un nom (`cosme_check_search_catalog`).
 *
 * L'écran (01/01/2027) : un champ, et sous lui une seule liste à la fois. « Retour »
 * remonte d'une catégorie, comme le retour du téléphone ; une fois en haut, il ferme la
 * page. Les produits ont la même ligne que partout, avec les mêmes étoiles.
 *
 * Émet onInciReady(inci, productName?, brand?, ean?, imageUrl?) au choix d'un produit.
 */

import { type FC, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ActivityIndicator, FlatList, StyleSheet, Text, type TextInput, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'

import { ListCell } from '@/components/design/ListCell'
import { PaperGrain } from '@/components/design/PaperGrain'
import { ProductLine } from '@/components/design/ProductLine'
import { QuietButton } from '@/components/design/QuietButton'
import { SectionHead } from '@/components/design/SectionHead'
import { TAB_BAR_HEIGHT } from '@/components/navigation/BottomTabBar'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { CategoryIcon } from '@/components/scan/CategoryIcon'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { PageTop } from '@/components/shared/PageTop'
import { SearchBar } from '@/components/shared/SearchBar'
import {
  CATEGORIES,
  getChildrenAtPath,
  isLeafPath,
  pathToSlug,
  type CategoryNode,
} from '@/constants/categories'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { useAndroidBack } from '@/hooks/useAndroidBack'
import { useAppConfig } from '@/hooks/useAppConfig'
import { keyboardPadding, useKeyboardHeight } from '@/hooks/useKeyboardHeight'
import { applyColorCap } from '@/lib/analysis/scoreCap'
import { catalogSearchKey, CATALOG_SEARCH_STALE_MS } from '@/lib/catalog/searchCache'
import { supabase } from '@/lib/supabase/client'

// ─── Types des RPC catalogue ─────────────────────────────────────────────────

interface CatalogRow {
  ean: string | null
  brand: string | null
  name: string | null
  category: string | null
  image_url: string | null
  source_url: string | null
  score: number | null
  score_label: string | null
  score_tone: string | null
  count_total: number | null
  ingredients_text: string | null
  count_orange: number | null
  count_rouge: number | null
}

interface BrowseRow {
  ean: string
  brand: string | null
  name: string
  image_url: string | null
  score: number | null
  score_label: string | null
  score_tone: string | null
  ingredients_text: string | null
  count_orange: number | null
  count_rouge: number | null
}

interface WebCandidate {
  id: string
  brand: string | null
  productName: string | null
  ingredientsText?: string
  imageUrl?: string | null
  sourceUrl?: string | null
  source?: string
  title?: string
}

// État de la recherche sur internet (manuelle, aucune réponse de Perle prise : un
// produit absent de NOTRE base ne lui coûte rien) :
//  idle      → bouton proposé (catalog vide)
//  running   → product-suggest en cours
//  done      → résultats reçus (webResults peut être vide = rien trouvé)
//  tomorrow  → sa recherche du jour est prise (limite tenue et comptée par le serveur)
//  error     → échec, retry possible
type DeepState = 'idle' | 'running' | 'done' | 'tomorrow' | 'error'

// ─── Props ──────────────────────────────────────────────────────────────────

interface Props {
  onInciReady: (
    inci: string,
    productName?: string,
    brand?: string,
    ean?: string,
    imageUrl?: string,
  ) => void
  onFallbackToManual: () => void
  /** « Retour », une fois revenu en haut des catégories. */
  onClose: () => void
  /** Un message de l'écran, sous le champ : une analyse qui a échoué. */
  notice?: ReactNode
  disabled?: boolean
}

const MIN_QUERY    = 2
const DEBOUNCE_MS  = 350
const BROWSE_PAGE  = 24
const SEARCH_PAGE  = 10   // résultats par page (chargés 10 par 10 au scroll)

/** La barre d'onglets, et le bouton Scan qui dépasse au-dessus d'elle. */
const UNDER_TABS = TAB_BAR_HEIGHT + 36

const NO_COMPOSITION = "Je n'ai pas sa composition. Tu peux la coller toi-même."
const NO_ANSWER = "Je n'arrive pas à lire ce produit. Vérifie ta connexion, ou colle sa composition."

export const ProductSearchMode: FC<Props> = ({
  onInciReady,
  onFallbackToManual,
  onClose,
  notice = null,
  disabled = false,
}) => {
  const insets = useSafeAreaInsets()
  const queryClient = useQueryClient()
  // La fin de la liste remonte au-dessus des onglets, ou du clavier quand il est ouvert.
  const keyboard = useKeyboardHeight()
  const listEnd = {
    paddingBottom:
      keyboard > 0 ? keyboardPadding(keyboard, insets.bottom, false) + spacing.base : insets.bottom + UNDER_TABS,
  }

  // Recherche catalogue avec cache React Query : une recherche équivalente
  // (même mots, casse/accents/ordre indifférents) retapée dans les 60 s ne
  // rappelle PAS la RPC. fetchQuery dédoublonne aussi les requêtes en vol.
  const fetchCatalogPage = useCallback(
    (trimmed: string, offset: number) =>
      queryClient.fetchQuery({
        queryKey: catalogSearchKey(trimmed, offset),
        staleTime: CATALOG_SEARCH_STALE_MS,
        queryFn: async (): Promise<CatalogRow[]> => {
          // RPC à classement caché (table catalog_search_cache) : le tri
          // coûteux ne tourne qu'1x par terme (TTL 1h), ensuite chaque page est
          // un lookup PK (~20ms). React Query dédoublonne aussi côté appareil.
          const { data, error } = await supabase.rpc(
            'cosme_check_search_catalog' as never,
            { p_query: trimmed, p_limit: SEARCH_PAGE, p_offset: offset } as never,
          )
          if (error) throw error
          return (data as CatalogRow[] | null) ?? []
        },
      }),
    [queryClient],
  )
  // ── Recherche ─────────────────────────────────────────────────────────
  const [query, setQuery]                 = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [searchResults, setSearchResults]         = useState<CatalogRow[]>([])
  const [searchLoading, setSearchLoading]         = useState(false)
  const [searchError, setSearchError]             = useState<string | null>(null)
  const [searched, setSearched]                   = useState(false)
  const [searchOffset, setSearchOffset]           = useState(0)
  const [searchHasMore, setSearchHasMore]         = useState(false)
  const [searchLoadingMore, setSearchLoadingMore] = useState(false)

  // ── Navigation arbre catégories ───────────────────────────────────────
  // Toujours démarrer à la racine au montage (fresh open = 12 catégories).
  // La position est naturellement préservée pendant une session grâce à
  // router.push (l'écran scan reste dans la pile pendant l'analyse).
  const [path, setPath] = useState<string[]>([])

  // Feuille courante → slug DB pour le fetch produits.
  const leafSlug = useMemo(
    () => (isLeafPath(path) ? pathToSlug(path) : null),
    [path],
  )

  // Enfants à afficher au niveau courant (nœuds non-feuille, ou racine).
  const currentChildren = useMemo(
    () => (leafSlug !== null ? [] : getChildrenAtPath(path)),
    [path, leafSlug],
  )

  // ── Browse produits (feuille) ─────────────────────────────────────────
  const [browseProducts, setBrowseProducts]   = useState<BrowseRow[]>([])
  const [browseOffset, setBrowseOffset]       = useState(0)
  const [browseHasMore, setBrowseHasMore]     = useState(false)
  const [browseLoading, setBrowseLoading]     = useState(false)
  const [browseLoadingMore, setBrowseLoadingMore] = useState(false)

  // Résolution INCI lazy
  const [resolvingEan, setResolvingEan]       = useState<string | null>(null)

  // Feature flag admin (Paramètres) : « recherche approfondie internet ».
  const { config: appConfig } = useAppConfig()

  // ── Recherche approfondie internet (manuelle, 1 crédit) ───────────────
  const [webResults, setWebResults]           = useState<WebCandidate[]>([])
  const [deepState, setDeepState]             = useState<DeepState>('idle')
  const [resolvingWebId, setResolvingWebId]   = useState<string | null>(null)

  const reqIdRef    = useRef(0)
  const webReqIdRef = useRef(0)

  // ── Debounce recherche ────────────────────────────────────────────────
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query), DEBOUNCE_MS)
    return () => clearTimeout(t)
  }, [query])

  // ── Recherche catalogue ───────────────────────────────────────────────
  useEffect(() => {
    const trimmed = debouncedQuery.trim()
    if (trimmed.length < MIN_QUERY) {
      setSearchResults([])
      setSearched(false)
      setSearchError(null)
      setWebResults([])
      setDeepState('idle')
      return
    }
    const reqId = ++reqIdRef.current
    setSearchLoading(true)
    setSearchError(null)
    setWebResults([])
    setDeepState('idle')
    setSearchOffset(0)
    setSearchHasMore(false)
    void (async () => {
      try {
        const rows = await fetchCatalogPage(trimmed, 0)
        if (reqId !== reqIdRef.current) return
        setSearchResults(rows)
        setSearchHasMore(rows.length === SEARCH_PAGE)
        setSearchOffset(SEARCH_PAGE)
      } catch {
        if (reqId !== reqIdRef.current) return
        setSearchError('La recherche ne répond pas. Vérifie ta connexion.')
        setSearchResults([])
      } finally {
        if (reqId === reqIdRef.current) {
          setSearchLoading(false)
          setSearched(true)
        }
      }
    })()
  }, [debouncedQuery, fetchCatalogPage])

  // ── Recherche sur internet (déclenchée MANUELLEMENT, gratuite) ──
  // On ne lance JAMAIS la cascade OBF/INCIDecoder/OpenAI/DDG automatiquement
  // (protège les quotas d'API externes à grande échelle). `deep: true` : le serveur
  // compte les recherches du jour (1 en gratuit, 10 en Premium) et ne débite rien.
  const runDeepSearch = useCallback(async () => {
    const trimmed = debouncedQuery.trim()
    if (trimmed.length < 3 || deepState === 'running') return
    // Garde feature flag : si désactivée côté admin, on ne débite rien.
    if (!appConfig.flag_deep_search) return
    const reqId = ++webReqIdRef.current
    setDeepState('running')
    try {
      const { data, error, response } = await supabase.functions.invoke('product-suggest', {
        body: { query: trimmed, page: 1, deep: true },
      })
      if (reqId !== webReqIdRef.current) return
      if (error) {
        const refused = response ?? (error as { context?: Response }).context
        const body = refused?.status === 429 ? ((await refused.json().catch(() => null)) as { code?: string } | null) : null
        if (reqId !== webReqIdRef.current) return
        setDeepState(body?.code === 'daily_limit' ? 'tomorrow' : 'error')
        return
      }
      const res = data as { candidates?: WebCandidate[]; webCandidates?: WebCandidate[] } | null
      setWebResults([...(res?.candidates ?? []), ...(res?.webCandidates ?? [])])
      setDeepState('done')
    } catch {
      if (reqId !== webReqIdRef.current) return
      setDeepState('error')
    }
  }, [debouncedQuery, deepState, appConfig.flag_deep_search])

  // ── Pagination recherche (page suivante) ─────────────────────────────
  const loadMoreSearch = useCallback(async () => {
    const trimmed = debouncedQuery.trim()
    if (!trimmed || searchLoadingMore || !searchHasMore) return
    setSearchLoadingMore(true)
    try {
      const rows = await fetchCatalogPage(trimmed, searchOffset)
      setSearchResults((prev) => {
        const seen = new Set(prev.map((p) => p.ean ?? p.name ?? ''))
        return [...prev, ...rows.filter((r) => !seen.has(r.ean ?? r.name ?? ''))]
      })
      setSearchHasMore(rows.length === SEARCH_PAGE)
      setSearchOffset((prev) => prev + SEARCH_PAGE)
    } catch {
      // page suivante indisponible : on garde ce qui est déjà affiché
    } finally {
      setSearchLoadingMore(false)
    }
  }, [debouncedQuery, searchOffset, searchLoadingMore, searchHasMore, fetchCatalogPage])

  // ── Chargement produits quand on arrive sur une feuille ───────────────
  useEffect(() => {
    if (!leafSlug) {
      setBrowseProducts([])
      setBrowseOffset(0)
      setBrowseHasMore(false)
      return
    }
    let cancelled = false
    setBrowseLoading(true)
    setBrowseProducts([])
    setBrowseOffset(0)
    void (async () => {
      try {
        const { data, error } = await supabase.rpc(
          'cosme_check_browse_category_slug' as never,
          { p_category_slug: leafSlug, p_limit: BROWSE_PAGE, p_offset: 0 } as never,
        )
        if (cancelled) return
        if (error) {
          setBrowseProducts([])
          setBrowseHasMore(false)
        } else {
          const rows = (data as BrowseRow[] | null) ?? []
          setBrowseProducts(rows)
          setBrowseHasMore(rows.length === BROWSE_PAGE)
          setBrowseOffset(BROWSE_PAGE)
        }
      } catch {
        if (!cancelled) { setBrowseProducts([]); setBrowseHasMore(false) }
      } finally {
        if (!cancelled) setBrowseLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [leafSlug])

  const loadMoreBrowse = useCallback(async () => {
    if (!leafSlug || browseLoadingMore || !browseHasMore) return
    setBrowseLoadingMore(true)
    try {
      const { data, error } = await supabase.rpc(
        'cosme_check_browse_category_slug' as never,
        { p_category_slug: leafSlug, p_limit: BROWSE_PAGE, p_offset: browseOffset } as never,
      )
      if (error) return
      const rows = (data as BrowseRow[] | null) ?? []
      setBrowseProducts((prev) => {
        const seen = new Set(prev.map((p) => p.ean))
        return [...prev, ...rows.filter((p) => !seen.has(p.ean))]
      })
      setBrowseHasMore(rows.length === BROWSE_PAGE)
      setBrowseOffset((prev) => prev + BROWSE_PAGE)
    } finally {
      setBrowseLoadingMore(false)
    }
  }, [leafSlug, browseOffset, browseLoadingMore, browseHasMore])

  // ── Sélection candidat internet ───────────────────────────────────────
  const pickWebCandidate = useCallback(
    async (candidate: WebCandidate) => {
      if (disabled) return
      const label    = candidate.productName ?? candidate.title ?? undefined
      const brand    = candidate.brand ?? undefined
      const imageUrl = candidate.imageUrl ?? undefined
      const direct   = candidate.ingredientsText?.trim()
      if (direct && direct.length >= 10) {
        onInciReady(direct, label, brand, undefined, imageUrl)
        return
      }
      setResolvingWebId(candidate.id)
      try {
        const queryStr = [brand, label].filter(Boolean).join(' ').trim()
        const { data, error } = await supabase.functions.invoke('product-search', {
          body: { query: queryStr },
        })
        if (error) throw error
        const hit = data as { found?: boolean; ingredientsText?: string; brand?: string | null; productName?: string | null; imageUrl?: string | null } | null
        const inci = hit?.found ? hit.ingredientsText?.trim() : undefined
        if (inci && inci.length >= 10) {
          onInciReady(inci, hit?.productName ?? label, hit?.brand ?? brand, undefined, hit?.imageUrl ?? imageUrl)
        } else {
          setSearchError(NO_COMPOSITION)
        }
      } catch {
        setSearchError(NO_ANSWER)
      } finally {
        setResolvingWebId(null)
      }
    },
    [disabled, onInciReady],
  )

  // ── Sélection produit catalogue ───────────────────────────────────────
  const pickCatalog = useCallback(
    async (row: CatalogRow | BrowseRow) => {
      if (disabled) return
      const label    = row.name ?? undefined
      const brand    = row.brand ?? undefined
      const ean      = ('ean' in row ? row.ean : undefined) ?? undefined
      const imageUrl = row.image_url ?? undefined
      const direct   = row.ingredients_text?.trim()
      if (direct && direct.length >= 10) {
        onInciReady(direct, label, brand, ean, imageUrl)
        return
      }
      setResolvingEan(ean ?? label ?? '')
      try {
        const queryStr = [brand, label].filter(Boolean).join(' ').trim()
        const { data, error } = await supabase.functions.invoke('product-search', {
          body: { query: queryStr, ean },
        })
        if (error) throw error
        const hit = data as { found?: boolean; ingredientsText?: string; brand?: string | null; productName?: string | null; imageUrl?: string | null } | null
        const inci = hit?.found ? hit.ingredientsText?.trim() : undefined
        if (inci && inci.length >= 10) {
          onInciReady(inci, hit?.productName ?? label, hit?.brand ?? brand, ean, hit?.imageUrl ?? imageUrl)
        } else {
          setSearchError(NO_COMPOSITION)
        }
      } catch {
        setSearchError(NO_ANSWER)
      } finally {
        setResolvingEan(null)
      }
    },
    [disabled, onInciReady],
  )

  // ── D'une catégorie à l'autre ─────────────────────────────────────────
  const showSearch = debouncedQuery.trim().length >= MIN_QUERY

  const back = useCallback(() => {
    if (!showSearch && path.length > 0) setPath((p) => p.slice(0, -1))
    else onClose()
  }, [showSearch, path.length, onClose])

  // Le retour du téléphone défait une chose à la fois : le texte, la catégorie, la page.
  useAndroidBack(
    useCallback(() => {
      if (query.length > 0) setQuery('')
      else back()
      return true
    }, [query.length, back]),
  )

  // Le clavier s'ouvre en arrivant : on vient ici pour taper un nom. Petit délai : laisse
  // la transition se terminer, sinon il ne monte pas à coup sûr (surtout sur Android).
  const searchInputRef = useRef<TextInput>(null)
  useEffect(() => {
    const t = setTimeout(() => searchInputRef.current?.focus(), 350)
    return () => clearTimeout(t)
  }, [])

  const productRow = (item: CatalogRow | BrowseRow, index: number, count: number) => {
    const readable = Boolean(item.ingredients_text)
    return (
      <ListCell first={index === 0} last={index === count - 1}>
        <ProductLine
          brand={item.brand}
          name={item.name ?? 'Produit'}
          imageUrl={item.image_url}
          // MÊME plafond couleur que la fiche : un produit porte la même note partout.
          rating={
            !readable
              ? undefined
              : item.score == null
                ? null
                : applyColorCap(item.score, item.count_orange ?? 0, item.count_rouge ?? 0)
          }
          detail={readable ? null : 'Composition pas encore connue'}
          busy={resolvingEan != null && resolvingEan === (item.ean ?? item.name ?? '')}
          disabled={disabled || resolvingEan != null}
          divided={index > 0}
          onPress={() => void pickCatalog(item)}
        />
      </ListCell>
    )
  }

  const loadingMore = (on: boolean) =>
    on ? <ActivityIndicator size="small" color={colors.rose} style={styles.more} /> : null

  // ── Un nom tapé : les produits trouvés, sinon internet ────────────────
  const results = () => {
    const nothing = searched && !searchLoading && !searchError && searchResults.length === 0
    return (
      <FlatList
        data={searchResults}
        keyExtractor={(item, i) => item.ean ?? `${item.name ?? 'produit'}-${i}`}
        contentContainerStyle={[styles.list, listEnd]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        renderItem={({ item, index }) => productRow(item, index, searchResults.length)}
        onEndReachedThreshold={0.6}
        onEndReached={() => void loadMoreSearch()}
        ListFooterComponent={
          <>
            {loadingMore(searchLoadingMore)}
            {deepState === 'done' && webResults.length > 0 ? (
              <>
                <SectionHead title="Trouvé sur internet" />
                {webResults.map((c, i) => (
                  <ListCell key={c.id || `web-${i}`} first={i === 0} last={i === webResults.length - 1}>
                    <ProductLine
                      brand={c.brand}
                      name={c.productName ?? c.title ?? 'Produit sans nom'}
                      imageUrl={c.imageUrl ?? null}
                      detail={c.source ? `Source : ${c.source}` : null}
                      busy={resolvingWebId === c.id}
                      disabled={disabled || resolvingWebId != null}
                      divided={i > 0}
                      onPress={() => void pickWebCandidate(c)}
                    />
                  </ListCell>
                ))}
              </>
            ) : nothing ? (
              <NotFound
                name={debouncedQuery.trim()}
                state={deepState}
                canSearchWeb={debouncedQuery.trim().length >= 3 && appConfig.flag_deep_search}
                onSearchWeb={() => void runDeepSearch()}
                onPaste={onFallbackToManual}
              />
            ) : null}
          </>
        }
      />
    )
  }

  // ── Les produits d'une catégorie ──────────────────────────────────────
  const shelf = () => {
    if (browseLoading) return <ActivityIndicator color={colors.rose} style={styles.wait} />
    if (browseProducts.length === 0) {
      return (
        <View style={styles.message}>
          <Text style={styles.messageTitle}>Pas encore de produit ici</Text>
          <Text style={styles.messageText}>Cherche-le plutôt par son nom.</Text>
        </View>
      )
    }
    return (
      <FlatList
        data={browseProducts}
        keyExtractor={(item) => item.ean}
        contentContainerStyle={[styles.list, listEnd]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        renderItem={({ item, index }) => productRow(item, index, browseProducts.length)}
        onEndReachedThreshold={0.6}
        onEndReached={() => void loadMoreBrowse()}
        ListFooterComponent={loadingMore(browseLoadingMore)}
      />
    )
  }

  // ── Les catégories ────────────────────────────────────────────────────
  const shelves = () => {
    const root = path.length === 0
    const nodes = root ? CATEGORIES : currentChildren
    return (
      <FlatList
        // Une catégorie ouverte repart du haut de sa liste.
        key={path.join('/')}
        data={nodes as CategoryNode[]}
        keyExtractor={(node) => node.name}
        contentContainerStyle={[styles.list, listEnd]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={root ? <SectionHead title="Catégories" /> : null}
        renderItem={({ item, index }) => (
          <ListCell first={index === 0} last={index === nodes.length - 1}>
            <Pressable
              onPress={() => setPath((p) => [...p, item.name])}
              disabled={disabled}
              haptic="selection"
              style={[styles.shelf, index > 0 && styles.divided]}
              accessibilityRole="button"
            >
              {root ? <CategoryIcon name={item.name} size={24} color={colors.ink} /> : null}
              <Text style={styles.shelfName} numberOfLines={2}>
                {item.name}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={colors.inkLight} />
            </Pressable>
          </ListCell>
        )}
      />
    )
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <PaperGrain />
      <PageTop
        inline
        title={showSearch ? 'Rechercher un produit' : (path[path.length - 1] ?? 'Rechercher un produit')}
        onBack={back}
      />
      <View style={styles.field}>
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder="Une marque, un produit…"
          inputRef={searchInputRef}
          busy={searchLoading}
        />
        {notice ? <View style={styles.notice}>{notice}</View> : null}
        {searchError ? (
          <View style={styles.trouble} accessibilityLiveRegion="polite">
            <Text style={styles.troubleText}>{searchError}</Text>
            <QuietButton label="Coller la composition" icon="document-text-outline" onPress={onFallbackToManual} />
          </View>
        ) : null}
      </View>
      {showSearch ? results() : leafSlug !== null ? shelf() : shelves()}
    </SafeAreaView>
  )
}

/** Rien chez nous : on propose internet, puis de coller sa composition. Une chose à faire à la fois. */
const NotFound: FC<{
  name: string
  state: DeepState
  canSearchWeb: boolean
  onSearchWeb: () => void
  onPaste: () => void
}> = ({ name, state, canSearchWeb, onSearchWeb, onPaste }) => {
  if (state === 'running') {
    return (
      <View style={styles.message} accessibilityLiveRegion="polite">
        <ActivityIndicator color={colors.rose} />
        <Text style={styles.messageText}>Je cherche sur internet…</Text>
      </View>
    )
  }
  const web = (state === 'idle' && canSearchWeb) || state === 'error'
  const [title, text] =
    state === 'tomorrow'
      ? ["Tu as déjà cherché sur internet aujourd'hui", 'Reviens demain, ou colle sa composition.']
      : state === 'error'
        ? ['Internet ne répond pas', 'Vérifie ta connexion, puis réessaie.']
        : state === 'done'
          ? ['Rien trouvé sur internet non plus', 'Tu peux coller sa composition : elle est au dos du produit.']
          : canSearchWeb
            ? [`Je ne trouve pas « ${name} »`, "On peut chercher sa composition sur internet. C'est gratuit."]
            : [`Je ne trouve pas « ${name} »`, "Vérifie l'orthographe, ou colle sa composition."]
  return (
    <View style={styles.message}>
      <Text style={styles.messageTitle} accessibilityRole="header">
        {title}
      </Text>
      <Text style={styles.messageText}>{text}</Text>
      <View style={styles.messageActions}>
        {web ? (
          <>
            <PrimaryButton
              icon={state === 'error' ? 'refresh' : 'globe-outline'}
              label={state === 'error' ? 'Réessayer' : 'Chercher sur internet'}
              onPress={onSearchWeb}
            />
            <QuietButton label="Coller la composition" icon="document-text-outline" onPress={onPaste} />
          </>
        ) : (
          <PrimaryButton icon="document-text-outline" label="Coller la composition" onPress={onPaste} />
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  field: { paddingHorizontal: spacing.base },
  notice: { marginTop: spacing.md },
  trouble: { gap: spacing.md, paddingTop: spacing.md },
  troubleText: { ...typography.small, color: colors.ink },
  list: { paddingHorizontal: spacing.base, paddingTop: spacing.md },
  more: { paddingVertical: spacing.lg },
  wait: { marginTop: spacing['3xl'] },
  shelf: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
  },
  divided: { borderTopWidth: 1, borderTopColor: colors.borderMuted },
  shelfName: { ...typography.bodyMedium, color: colors.ink, flex: 1 },
  message: { alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.base, paddingTop: spacing.xl },
  messageTitle: { ...typography.h4, color: colors.ink, textAlign: 'center' },
  messageText: { ...typography.small, color: colors.inkMuted, textAlign: 'center' },
  messageActions: { alignSelf: 'stretch', gap: spacing.md, marginTop: spacing.md },
})
