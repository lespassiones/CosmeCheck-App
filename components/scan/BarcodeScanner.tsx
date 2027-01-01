/**
 * BarcodeScanner — scan de code-barres temps réel via expo-camera (CameraView).
 *
 * Twin natif de BarcodeScannerInput (web). Détecte EAN-13/8, UPC-A/E. Un code
 * n'est accepté que lu DEUX FOIS DE SUITE à l'identique (lib/scan/stableBarcode :
 * la caméra lit parfois un code faux juste avant le vrai), puis l'Edge Function
 * 'product-by-barcode' est invoquée. Si trouvée → onInciReady(inci, productName,
 * ean). Si la fonction est indéployée / introuvable → message clair + repli
 * Manuel (degrade gracefully, ne crashe jamais).
 *
 * La caméra continue de lire PENDANT la recherche : si un autre code est lu deux
 * fois de suite, c'est lui le bon et la réponse du premier est ignorée
 * (lib/scan/latestLookup).
 *
 * Permissions : useCameraPermissions ; refus → CTA Réglages (Linking.openSettings).
 *
 * L'écran (01/01/2027) : le bouton Scan ouvre la caméra tout de suite. Dessous, les deux
 * autres façons de trouver un produit ; dès qu'un code est lu, la réponse prend leur
 * place et la caméra ne bouge pas.
 */

import { type FC, useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Linking, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated'
import { useFocusEffect } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useQueryClient } from '@tanstack/react-query'
import { CameraView, useCameraPermissions } from 'expo-camera'
import type { BarcodeScanningResult } from 'expo-camera'
import * as Haptics from 'expo-haptics'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { QuietButton } from '@/components/design/QuietButton'
import { NIGHT_TILE, PAYWALL_NIGHT, ROSE_ON_NIGHT, SOFT_ON_NIGHT } from '@/components/offer/theme'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { BackPill } from '@/components/shared/PageTop'
import { phCapture } from '@/lib/analytics/posthog'
import { SCAN_HISTORY_ROOT_KEY } from '@/lib/history/scanPages'
import { useScanHelp } from '@/hooks/useScanHelp'
import { createLatestLookup } from '@/lib/scan/latestLookup'
import { createStableBarcodeReader, STRUGGLE_LINE } from '@/lib/scan/stableBarcode'
import { supabase } from '@/lib/supabase/client'
import { OtherWays, type PendingAnalysis } from './OtherWays'
import { ScanPreviewCard, type ScanPreview } from './ScanPreviewCard'
import { ContributeProductSheet } from './ContributeProductSheet'

interface Props {
  /** Appelé quand l'INCI est disponible (produit trouvé). */
  onInciReady: (inci: string, productName?: string, ean?: string, brand?: string) => void
  /** Bascule vers le mode Manuel. */
  onFallbackToManual: () => void
  /** Bascule vers le mode Recherche par nom. */
  onFallbackToSearch: () => void
  /** « Retour », en haut à gauche. */
  onClose: () => void
  /** Une analyse restée en route, à reprendre. */
  pending?: PendingAnalysis | null
  /** false = onglet inactif → on suspend le scan (évite scans en arrière-plan). */
  isActive: boolean
  disabled?: boolean
}

// Même garde que le serveur : on rejette tout ce qui n'est pas un EAN/UPC.
const BARCODE_RE = /^\d{8,14}$/

/** Réponse de l'Edge Function `product-by-barcode`. */
interface BarcodeHit {
  found?: boolean
  reason?: string
  ingredientsText?: string
  brand?: string | null
  productName?: string | null
  preview?: ScanPreview
}

type ScanState =
  | { kind: 'scanning' }
  | { kind: 'looking-up'; barcode: string }
  | { kind: 'preview'; barcode: string; inci: string; name?: string; brand?: string; preview: ScanPreview }
  | { kind: 'not-found'; barcode: string; reason: 'incomplete' | 'registered' }
  | { kind: 'unavailable'; barcode: string }

type PreviewState = Extract<ScanState, { kind: 'preview' }>

/** Ce qui monte du bas quand un code est lu. */
const RISE = FadeInDown.duration(280).reduceMotion(ReduceMotion.System)

export const BarcodeScanner: FC<Props> = ({
  onInciReady,
  onFallbackToManual,
  onFallbackToSearch,
  onClose,
  pending = null,
  isActive,
  disabled = false,
}) => {
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const [permission, requestPermission] = useCameraPermissions()
  // Le téléphone a posé sa question : tant qu'elle attend, rien d'autre à lire.
  const [answered, setAnswered] = useState(false)
  const [state, setState] = useState<ScanState>({ kind: 'scanning' })
  // Écran de scan réellement affiché (faux dès qu'une fiche est poussée par-dessus).
  const [screenFocused, setScreenFocused] = useState(true)
  useFocusEffect(
    useCallback(() => {
      setScreenFocused(true)
      return () => setScreenFocused(false)
    }, []),
  )
  // EAN pour lequel la modale « Ajouter ce produit » est ouverte (contribution).
  const [contributeEan, setContributeEan] = useState<string | null>(null)
  const queryClient = useQueryClient()
  // Un code n'est accepté que lu deux fois de suite ; une seule recherche compte.
  const [reader] = useState(() => createStableBarcodeReader())
  const [lookups] = useState(() => createLatestLookup())
  // Verrou : un résultat qui attend un geste (inconnu, indisponible) suspend le
  // scan jusqu'à `resume`. Ouvert pendant une recherche : un autre code confirmé
  // prend la place du premier.
  const lockedRef = useRef(false)
  // Dernier code scanné + timestamp : évite de re-scanner le MÊME code en boucle
  // juste après le réarmement (le produit est encore dans le cadre).
  const recentRef = useRef<{ code: string; ts: number } | null>(null)
  // Produit actuellement affiché en aperçu : ignoré tant que sa carte est ouverte
  // (mais un AUTRE code-barres est scanné → scan continu, sans relancer).
  const previewedRef = useRef<PreviewState | null>(null)
  const onInciReadyRef = useRef(onInciReady)
  useEffect(() => {
    onInciReadyRef.current = onInciReady
  }, [onInciReady])

  // Réarme le scanner à CHAQUE fois que l'écran scan (re)prend le focus.
  // Cas clé : après un scan réussi on navigue vers l'analyse (push). Au retour,
  // le composant est resté monté en état 'looking-up' + verrouillé → sans ça,
  // la caméra reste figée sur « Recherche du produit… ». Le focus le débloque.
  // Écran quitté : la recherche en cours est abandonnée, sa réponse n'affiche rien.
  useFocusEffect(
    useCallback(() => {
      lockedRef.current = false
      recentRef.current = null
      previewedRef.current = null
      reader.reset()
      setState({ kind: 'scanning' })
      return () => {
        lookups.cancel()
      }
    }, [reader, lookups]),
  )

  const askCamera = async () => {
    try {
      const answer = await requestPermission()
      phCapture('camera_permission', { granted: answer.granted, where: 'app' })
    } finally {
      setAnswered(true)
    }
  }

  // Demande la permission au montage si encore indéterminée.
  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      void askCamera()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permission?.granted])

  const lookup = useCallback(async (barcode: string, turn: number) => {
    setState({ kind: 'looking-up', barcode })
    let hit: BarcodeHit | null = null
    let failed = false
    try {
      const { data, error } = await supabase.functions.invoke('product-by-barcode', {
        body: { barcode },
      })
      // Fonction non déployée / erreur réseau → indisponible (degrade).
      if (error) failed = true
      else hit = data as BarcodeHit | null
    } catch {
      failed = true
    }
    // Le serveur garde chaque code reçu, même si sa réponse n'est plus attendue :
    // l'Historique et l'accueil reliront les scans à leur prochaine ouverture.
    void queryClient.invalidateQueries({ queryKey: [SCAN_HISTORY_ROOT_KEY] })
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    // Un autre code a pris la place, ou l'écran a été quitté : rien à dire.
    if (!lookups.settle(turn)) return

    if (failed) {
      lockedRef.current = true
      setState({ kind: 'unavailable', barcode })
      return
    }
    const inci = hit?.found ? hit.ingredientsText?.trim() : undefined
    if (!hit || !inci || inci.length < 10) {
      const reason = hit?.found || hit?.reason === 'incomplete' ? 'incomplete' : 'registered'
      lockedRef.current = true
      phCapture('scan_not_found', { where: 'app' })
      setState({ kind: 'not-found', barcode, reason })
      return
    }
    // APERÇU INSTANTANÉ : on affiche la carte (haut d'analyse) SANS lancer
    // l'analyse. Le tap « Voir le produit » lancera l'analyse complète.
    const preview: ScanPreview = hit.preview ?? {
      ean: barcode, brand: hit.brand ?? null, name: hit.productName ?? null,
      category: null, score: null, scoreTone: null, scoreLabel: null,
      countOrange: 0, countRouge: 0, imageUrl: null,
    }
    // Scan continu : pas de verrou, un AUTRE code-barres passe tout de suite.
    const next: PreviewState = {
      kind: 'preview', barcode, inci, name: hit.productName ?? undefined, brand: hit.brand ?? undefined, preview,
    }
    previewedRef.current = next
    setState(next)
  }, [lookups, queryClient])

  const handleScan = useCallback(
    (result: BarcodeScanningResult) => {
      if (lockedRef.current || disabled || !isActive) return
      const now = Date.now()
      // Une lecture isolée ne suffit pas : on attend la même deux fois de suite.
      const value = reader.read(result.data?.trim() ?? '', now)
      if (!value || !BARCODE_RE.test(value)) return // ignore QR/URL/IMEI, continue à scanner
      // Scan continu : ignore le produit déjà affiché en aperçu (anti-spam),
      // mais laisse passer un AUTRE code-barres. Relu pendant la recherche de cet
      // autre code, c'est lui le bon : sa carte revient, sans nouvelle requête.
      const previewed = previewedRef.current
      if (previewed?.barcode === value) {
        if (lookups.cancel()) setState(previewed)
        return
      }
      // Anti-doublon : ignore le même code re-détecté dans les 3 s (produit
      // encore dans le cadre juste après un scan).
      if (recentRef.current && recentRef.current.code === value && now - recentRef.current.ts < 3000) {
        return
      }
      // Déjà cherché, ou déjà remplacé pendant cette recherche : rien de neuf.
      const turn = lookups.start(value)
      if (turn === null) return
      recentRef.current = { code: value, ts: now }
      phCapture('scan_code_confirmed', { ...reader.tally(), where: 'app' })
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      void lookup(value, turn)
    },
    [disabled, isActive, lookup, lookups, reader],
  )

  const resume = useCallback(() => {
    lockedRef.current = false
    previewedRef.current = null
    reader.reset()
    setState({ kind: 'scanning' })
  }, [reader])

  // Des lectures qui se contredisent sans fin : on aide à viser, on ne conclut rien.
  const needsHelp = useScanHelp(reader, isActive && screenFocused && state.kind === 'scanning')

  const top = (
    <>
      {screenFocused ? <StatusBar style="light" /> : null}
      <View style={[styles.top, { top: insets.top + spacing.sm }]}>
        <BackPill onPress={onClose} />
      </View>
    </>
  )
  const bottomPad = { paddingBottom: insets.bottom + spacing.base }
  const ways = <OtherWays onSearch={onFallbackToSearch} onPaste={onFallbackToManual} pending={pending} />

  // ── Le téléphone demande l'accès, ou on attend sa réponse ───────────
  if (!permission || (!permission.granted && permission.canAskAgain && !answered)) {
    return (
      <View style={styles.root}>
        {top}
        <View style={[styles.middle, styles.centered]}>
          <ActivityIndicator color={ROSE_ON_NIGHT} />
        </View>
      </View>
    )
  }

  // ── Pas de caméra : le dire, et laisser les deux autres chemins ouverts ─
  if (!permission.granted) {
    const ask = permission.canAskAgain
    return (
      <View style={styles.root}>
        {top}
        <View style={[styles.middle, styles.centered]}>
          <Ionicons name="camera-outline" size={44} color={SOFT_ON_NIGHT} />
          <Text style={styles.offTitle} accessibilityRole="header">
            La caméra est fermée
          </Text>
          <Text style={styles.offText}>Elle sert à lire le code-barres de tes produits.</Text>
          <View style={styles.offButton}>
            <PrimaryButton
              compact
              label={ask ? 'Autoriser la caméra' : 'Ouvrir les réglages'}
              onPress={() => void (ask ? askCamera() : Linking.openSettings())}
            />
          </View>
        </View>
        <View style={[styles.bottom, bottomPad]}>{ways}</View>
      </View>
    )
  }

  // Caméra ON aussi pendant l'aperçu → scan CONTINU (comme INCI Beauty) :
  // la fiche s'affiche par-dessus la caméra, un autre code est scanné direct.
  // Et SEULEMENT quand l'écran de scan est affiché : l'onglet reste monté sous la
  // fiche d'analyse, et expo-camera (iOS) ne coupe sa session qu'au démontage.
  const showCamera =
    screenFocused && (state.kind === 'scanning' || state.kind === 'looking-up' || state.kind === 'preview')

  return (
    <View style={styles.root}>
      {top}
      <View style={[styles.middle, { paddingTop: insets.top + TOP_ROOM, paddingBottom: insets.bottom + BOTTOM_ROOM }]}>
        <View style={[styles.cameraBox, { maxHeight: (Math.min(width, CAMERA_MAX) * 4) / 3 }]}>
          {isActive && showCamera ? (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{
                barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'],
              }}
              onBarcodeScanned={handleScan}
            />
          ) : null}

          {state.kind === 'not-found' || state.kind === 'unavailable' ? (
            // La caméra attend : le code qu'elle a lu, pour le comparer à l'emballage.
            <View style={[StyleSheet.absoluteFill, styles.centered]}>
              <Ionicons name="barcode-outline" size={56} color={SOFT_ON_NIGHT} />
              <Text style={styles.code}>{state.barcode}</Text>
            </View>
          ) : (
            <View style={styles.viewfinder} pointerEvents="none">
              <View style={styles.frame}>
                {(['tl', 'tr', 'bl', 'br'] as const).map((c) => (
                  <View key={c} style={[styles.corner, styles[`corner_${c}`]]} />
                ))}
              </View>
            </View>
          )}

          {state.kind === 'looking-up' ? (
            <View style={styles.viewfinder} pointerEvents="none">
              <View style={styles.looking} accessibilityLiveRegion="polite">
                <ActivityIndicator size="small" color={colors.rose} />
                <Text style={styles.lookingText}>Je cherche ce produit…</Text>
              </View>
            </View>
          ) : null}
        </View>

        <Text style={[styles.hint, needsHelp && styles.hintHelp]} accessibilityLiveRegion="polite">
          {needsHelp ? STRUGGLE_LINE : 'Place le code-barres dans le cadre.'}
        </Text>
      </View>

      <View style={[styles.bottom, bottomPad]} pointerEvents="box-none">
        {state.kind === 'scanning' || state.kind === 'looking-up' ? ways : null}

        {state.kind === 'preview' ? (
          <ScanPreviewCard
            preview={state.preview}
            onSeeProduct={() => onInciReadyRef.current(state.inci, state.name, state.barcode, state.brand)}
            onClose={resume}
          />
        ) : null}

        {/* Inconnu, ou connu sans sa composition : la même réponse. */}
        {state.kind === 'not-found' ? (
          <Animated.View key={state.barcode} entering={RISE} style={styles.card}>
            <Text style={styles.cardTitle} accessibilityRole="header">
              Ce produit n'est pas encore chez nous
            </Text>
            <Text style={styles.cardText}>Ajoute-le en 2 photos : on lira sa composition pour toi.</Text>
            <PrimaryButton
              compact
              icon="camera-outline"
              label="Ajouter ce produit"
              onPress={() => setContributeEan(state.barcode)}
            />
            <View style={styles.pair}>
              <QuietButton label="Rechercher" onPress={onFallbackToSearch} style={styles.half} />
              <QuietButton label="Scanner un autre" onPress={resume} style={styles.half} />
            </View>
          </Animated.View>
        ) : null}

        {/* Le service ne répond pas : réessayer d'abord, c'est presque toujours le réseau. */}
        {state.kind === 'unavailable' ? (
          <Animated.View entering={RISE} style={styles.card}>
            <Text style={styles.cardTitle} accessibilityRole="header">
              Je n'arrive pas à chercher ce produit
            </Text>
            <Text style={styles.cardText}>Vérifie ta connexion, puis rescanne-le.</Text>
            <PrimaryButton compact icon="refresh" label="Rescanner" onPress={resume} />
            <QuietButton label="Coller la composition" icon="document-text-outline" onPress={onFallbackToManual} />
          </Animated.View>
        ) : null}
      </View>

      <ContributeProductSheet
        visible={contributeEan !== null}
        ean={contributeEan ?? ''}
        onClose={() => {
          setContributeEan(null)
          resume()
        }}
      />
    </View>
  )
}

/** La place de « Retour » et celle des deux boutons : la caméra se centre entre les deux. */
const TOP_ROOM = 60
const BOTTOM_ROOM = 144
/** Sur une tablette, la caméra ne prend pas tout l'écran. */
const CAMERA_MAX = 560

const styles = StyleSheet.create({
  // La nuit prune de l'offre : la caméra s'y détache, et ce n'est pas un écran noir.
  root: { flex: 1, backgroundColor: PAYWALL_NIGHT },
  top: { position: 'absolute', left: spacing.base, zIndex: 2 },
  middle: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.base },
  centered: { alignItems: 'center', justifyContent: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: spacing.base },
  // Toute la place entre « Retour » et les deux boutons, sans dépasser l'image du téléphone.
  cameraBox: {
    flex: 1,
    width: '100%',
    maxWidth: CAMERA_MAX,
    alignSelf: 'center',
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: NIGHT_TILE,
  },
  viewfinder: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  frame: { width: '80%', aspectRatio: 1.6 },
  corner: { position: 'absolute', width: 32, height: 32, borderColor: colors.surface },
  corner_tl: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: radius.lg },
  corner_tr: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: radius.lg },
  corner_bl: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: radius.lg },
  corner_br: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: radius.lg },
  looking: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
  },
  lookingText: { ...typography.smallSemiBold, color: colors.ink },
  code: { ...typography.smallMedium, color: SOFT_ON_NIGHT, fontVariant: ['tabular-nums'], marginTop: spacing.xs },
  hint: {
    ...typography.small,
    color: SOFT_ON_NIGHT,
    textAlign: 'center',
    marginTop: spacing.md,
    // Deux lignes réservées : le message d'aide ne fait pas bouger la caméra.
    minHeight: 42,
  },
  hintHelp: { ...typography.smallSemiBold, color: colors.surface },
  card: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.card, backgroundColor: colors.surface },
  cardTitle: { ...typography.cardTitle, color: colors.ink },
  cardText: { ...typography.small, color: colors.inkMuted, marginTop: -spacing.sm },
  pair: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1 },
  offTitle: { ...typography.h3, color: colors.surface, textAlign: 'center', marginTop: spacing.md },
  offText: { ...typography.body, color: SOFT_ON_NIGHT, textAlign: 'center', marginTop: spacing.xs },
  offButton: { alignSelf: 'stretch', marginTop: spacing.xl },
})
