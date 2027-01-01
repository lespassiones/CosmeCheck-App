/**
 * L'onglet Scan : trouver un produit, de trois façons.
 *
 *   - la caméra (`mode=barcode`, et sans `mode`) : le bouton Scan l'ouvre tout de suite,
 *     avec les deux autres façons dessous (01/01/2027) ;
 *   - `mode=search` : par son nom, ou par catégorie ;
 *   - `mode=manual` : sa composition collée ;
 *   - `mode=link` : l'adresse d'une page (aucun bouton n'y mène aujourd'hui).
 *
 * L'analyse (Edge Function `analyser`) est lancée depuis ici via le hook
 * `useAnalysis`, puis la fiche `/analyse/[id]` se pose par-dessus. ProcessingOverlay est
 * rendu globalement pendant l'analyse.
 */

import { type FC, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'

import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { ROUTES } from '@/constants/routes'
import { useAnalysis } from '@/hooks/useAnalysis'
import { useAndroidBack } from '@/hooks/useAndroidBack'
import { useAuth } from '@/hooks/useAuth'
import { useProfile } from '@/hooks/useProfile'
import { NO_ANSWER_MESSAGE, type RunAnalysisParams } from '@/lib/analysis/analyser'
import { cacheProductImage } from '@/lib/storage/productImageCache'
import { clearPendingInci, getPendingInci } from '@/lib/storage/session'
import { PaperGrain } from '@/components/design/PaperGrain'
import { ProcessingOverlay } from '@/components/shared/ProcessingOverlay'
import { showToast } from '@/components/shared/Toast'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { ScanFrame } from '@/components/scan/ScanFrame'
import { BarcodeScanner } from '@/components/scan/BarcodeScanner'
import { ManualInciInput } from '@/components/scan/ManualInciInput'
import { PasteLinkFlow } from '@/components/scan/PasteLinkFlow'
import { ProductSearchMode } from '@/components/scan/ProductSearchMode'

type Mode = 'barcode' | 'link' | 'manual' | 'search'

/** Sans façon demandée, c'est la caméra. */
function normalizeMode(raw: string | undefined | null): Mode {
  return raw === 'link' || raw === 'manual' || raw === 'search' ? raw : 'barcode'
}

const ScanScreen: FC = () => {
  const router = useRouter()
  const params = useLocalSearchParams<{ mode?: string; returnTo?: string }>()
  const mode = useMemo(() => normalizeMode(params.mode), [params.mode])
  // La page où « Retour » ramène : l'onglet d'où l'on a touché Scan, ou la feuille
  // « Vérifier une promesse ». Sans ça, on retombait toujours sur l'accueil : naviguer
  // vers un onglet dédoublonne le navigateur d'onglets et retire l'écran d'origine.
  const returnTo = typeof params.returnTo === 'string' && params.returnTo ? params.returnTo : null
  // D'une façon à l'autre, on garde la page d'origine.
  const go = useCallback(
    (next: Mode) =>
      router.replace({ pathname: ROUTES.TABS.SCAN, params: { mode: next, ...(returnTo ? { returnTo } : {}) } }),
    [router, returnTo],
  )

  const { user } = useAuth()
  const { restrictions } = useProfile()
  const { runAnalysis, isAnalyzing, error, reset: resetAnalysis } = useAnalysis()

  const lastParamsRef = useRef<RunAnalysisParams | null>(null)
  const [failed, setFailed] = useState(false)

  // L'onglet Scan reste monté : l'échec d'un produit (et son « Réessayer »)
  // réapparaissait plus tard dans un autre mode et relançait l'ANCIEN produit.
  useEffect(() => {
    setFailed(false)
    lastParamsRef.current = null
    resetAnalysis()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  /** Lance l'analyse Edge Function puis navigue vers /analyse/[id]. */
  const launch = useCallback(
    async (
      source: RunAnalysisParams['source'],
      inci: string,
      extra?: {
        productName?: string
        brand?: string
        barcode?: string
        sourceUrl?: string
        /** URL d'image produit (catalogue/OBF/web). Cachée client-side car le
         *  schéma `analyses` n'a pas de colonne dédiée. */
        imageUrl?: string
      },
    ) => {
      const userId = user?.id
      if (!userId) {
        setFailed(true)
        return
      }
      const p: RunAnalysisParams = {
        inciInput: inci,
        source,
        userId,
        userRestrictions: restrictions,
        productName: extra?.productName,
        brand: extra?.brand,
        barcode: extra?.barcode,
        sourceUrl: extra?.sourceUrl,
      }
      lastParamsRef.current = p
      setFailed(false)
      const result = await runAnalysis(p)
      if (result) {
        // Cache l'URL image keyed par l'analysisId (best-effort, async).
        if (extra?.imageUrl) {
          void cacheProductImage(result.analysisId, extra.imageUrl).catch(() => {})
        }
        router.push(ROUTES.ANALYSE.DETAIL(result.analysisId))
      } else {
        setFailed(true)
      }
    },
    [user?.id, restrictions, runAnalysis, router],
  )

  // ── Reprise d'une analyse interrompue (crash / échec réseau) ────────────
  // Le pending est posé avant chaque analyse et purgé au succès ; s'il subsiste quand la
  // caméra s'ouvre, c'est qu'une analyse a échoué → on propose de la relancer.
  const [pending, setPending] = useState<{
    inci: string
    source: RunAnalysisParams['source']
    productName: string | null
  } | null>(null)

  useFocusEffect(
    useCallback(() => {
      if (mode !== 'barcode') return
      let cancelled = false
      void getPendingInci()
        .then((p) => {
          if (cancelled) return
          if (p.inci && p.inci.trim().length >= 10 && p.source) {
            setPending({ inci: p.inci, source: p.source, productName: p.productName })
          } else {
            setPending(null)
          }
        })
        .catch(() => {})
      return () => {
        cancelled = true
      }
    }, [mode]),
  )

  const resumePending = useCallback(() => {
    if (!pending) return
    // La carte disparaît dès la reprise : restée affichée, un 2e tap créait un
    // doublon dans l'historique. En cas d'échec, l'INCI reste stocké et la
    // ligne revient à la prochaine ouverture de la caméra.
    setPending(null)
    void launch(pending.source, pending.inci, {
      productName: pending.productName ?? undefined,
    })
  }, [pending, launch])

  const dismissPending = useCallback(() => {
    setPending(null)
    void clearPendingInci().catch(() => {})
  }, [])

  const retry = useCallback(() => {
    const last = lastParamsRef.current
    if (!last) return
    setFailed(false)
    void (async () => {
      const result = await runAnalysis(last)
      // push comme le chemin principal (l.121) : replace depuis un onglet remplaçait
      // TOUT le navigateur d'onglets (reconstruits au retour, animations rejouées).
      if (result) router.push(ROUTES.ANALYSE.DETAIL(result.analysisId))
      else setFailed(true)
    })()
  }, [runAnalysis, router])

  const close = useCallback(() => {
    // Si un écran d'origine explicite est fourni (ex. ouvert depuis la feuille
    // « Vérifier une promesse »), on y retourne — `navigate` dépile jusqu'à lui s'il
    // existe encore, sinon le ré-empile proprement.
    if (returnTo) {
      router.navigate(returnTo as Parameters<typeof router.navigate>[0])
      return
    }
    if (router.canGoBack()) router.back()
    else router.replace(ROUTES.TABS.HOME)
  }, [router, returnTo])

  // Le retour du téléphone fait la même chose que « Retour ». La recherche a le sien :
  // elle remonte d'abord d'une catégorie.
  useAndroidBack(
    useCallback(() => {
      if (mode === 'search') return false
      close()
      return true
    }, [mode, close]),
  )

  // Plus de réponse de Perle : la feuille du bilan s'ouvre, on masque la bannière.
  const showErrorBanner = failed && !!error && error !== NO_ANSWER_MESSAGE && !isAnalyzing

  // Code-barres : pas de bannière sur la caméra plein écran. Sans ce message,
  // un échec (délai, serveur) faisait juste disparaître l'overlay.
  useEffect(() => {
    if (mode === 'barcode' && showErrorBanner && error) showToast(error, 'error')
  }, [mode, showErrorBanner, error])

  const errorBanner = showErrorBanner ? (
    <View style={styles.error} accessibilityLiveRegion="polite">
      <Ionicons name="cloud-offline-outline" size={20} color={colors.roseDeep} />
      <Text style={styles.errorText} numberOfLines={3}>
        {error}
      </Text>
      {lastParamsRef.current ? (
        <Pressable onPress={retry} haptic="primary" style={styles.retry} accessibilityRole="button">
          <Text style={styles.retryText}>Réessayer</Text>
        </Pressable>
      ) : null}
    </View>
  ) : null

  const overlay = <ProcessingOverlay visible={isAnalyzing} />
  const paste = () => go('manual')

  if (mode === 'barcode') {
    return (
      <View style={styles.root}>
        <PaperGrain />
        <BarcodeScanner
          isActive={!isAnalyzing}
          disabled={isAnalyzing}
          onClose={close}
          onInciReady={(inci, productName, ean, brand) =>
            void launch('barcode', inci, { productName, barcode: ean, brand })
          }
          onFallbackToManual={paste}
          onFallbackToSearch={() => go('search')}
          pending={
            pending && !isAnalyzing
              ? { name: pending.productName, onResume: resumePending, onDismiss: dismissPending }
              : null
          }
        />
        {overlay}
      </View>
    )
  }

  if (mode === 'search') {
    return (
      <View style={styles.root}>
        <PaperGrain />
        <ProductSearchMode
          disabled={isAnalyzing}
          notice={errorBanner}
          onClose={close}
          onInciReady={(inci, productName, brand, ean, imageUrl) =>
            void launch('search', inci, { productName, brand, barcode: ean, imageUrl })
          }
          onFallbackToManual={paste}
        />
        {overlay}
      </View>
    )
  }

  if (mode === 'manual') {
    return (
      <View style={styles.root}>
        <PaperGrain />
        <ScanFrame title="Coller la composition" onClose={close}>
          {errorBanner}
          <ManualInciInput
            disabled={isAnalyzing}
            onInciReady={(inci, productName) => void launch('manual', inci, { productName })}
          />
        </ScanFrame>
        {overlay}
      </View>
    )
  }

  return (
    <View style={styles.root}>
      <PaperGrain />
      <ScanFrame title="Coller le lien" onClose={close}>
        {errorBanner}
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <PasteLinkFlow
            disabled={isAnalyzing}
            onInciReady={(inci, extra) =>
              void launch('link', inci, {
                productName: extra.productName,
                brand: extra.brand,
                sourceUrl: extra.sourceUrl,
                imageUrl: extra.imageUrl,
              })
            }
            onFallbackToManual={paste}
          />
        </KeyboardAvoidingView>
      </ScanFrame>
      {overlay}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.roseSoft,
    borderRadius: radius.lg,
    paddingLeft: spacing.base,
    marginBottom: spacing.md,
  },
  errorText: { ...typography.small, color: colors.roseDeep, flex: 1, paddingVertical: spacing.md },
  retry: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.base },
  retryText: { ...typography.smallSemiBold, color: colors.roseDeep },
})

export default ScanScreen

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
