/**
 * « Tes remplacements » (Brian, 01/01/2027) : on remplace ce produit par celui-là. Une
 * rangée par produit qui ne lui va pas, le sien à gauche, mieux pour elle à droite.
 *
 * Gratuit : un seul remplaçant est net, celui qui change le plus pour elle
 * (`hooks/useSwapList.ts`). Premium : tous. Un seul bouton, vers ce qui reste fermé.
 */
import { useEffect, useRef, type FC } from 'react'
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router, useLocalSearchParams } from 'expo-router'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'

import { PaperGrain } from '@/components/design/PaperGrain'
import { OneLineTitle } from '@/components/offer/OneLineTitle'
import { ARROW_ROOM, SwapRow } from '@/components/offer/SwapRow'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { PageTop } from '@/components/shared/PageTop'
import { ProcessingOverlay } from '@/components/shared/ProcessingOverlay'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { useAuth } from '@/hooks/useAuth'
import { useLaunchAlternative } from '@/hooks/useLaunchAlternative'
import { useSwapIntoRoutine } from '@/hooks/useSwapIntoRoutine'
import { useSwapList, type SwapLine } from '@/hooks/useSwapList'
import { myAnalysisOf } from '@/lib/analysis/myAnalysis'
import { phCapture } from '@/lib/analytics/posthog'
import { topScore } from '@/lib/offer/betterRow'
import { openOffer } from '@/lib/offer/openOffer'
import { BETTER, SWAPS, betterLabel } from '@/lib/offer/words'
import { asCatalogProduct, type BetterProduct } from '@/lib/onboarding/alternative'

/** Dans la mesure, jamais un produit ni un score. */
const SPOT = { place: 'swaps', case: 'below' } as const

/** D'où elle vient (`ROUTES.REMPLACEMENTS.FROM`). */
const ORIGINS = ['home', 'sheet', 'purchase', 'routine'] as const

const back = () => {
  if (router.canGoBack()) router.back()
  else router.replace(ROUTES.TABS.HOME)
}

/** Les rangées s'effacent en passant sous les titres, au lieu d'être coupées net. Le grain du fond, lui, reste. */
const FADE = 28
/** L'iPhone n'a pas ce fondu : un voile à la couleur du papier. */
const TopFade: FC = () => (
  <View style={styles.fade} pointerEvents="none">
    <Svg width="100%" height="100%">
      <Defs>
        <LinearGradient id="sous-les-titres" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors.bg} stopOpacity={1} />
          <Stop offset="1" stopColor={colors.bg} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#sous-les-titres)" />
    </Svg>
  </View>
)

const Message: FC<{ text: string; button: string; onPress: () => void }> = ({ text, button, onPress }) => (
  <View style={styles.message}>
    <Text style={styles.messageText}>{text}</Text>
    <PrimaryButton label={button} onPress={onPress} />
  </View>
)

const SwapsScreen: FC = () => {
  const { user } = useAuth()
  const params = useLocalSearchParams<{ from?: string }>()
  const from = ORIGINS.find((o) => o === params.from) ?? 'other'
  useEffect(() => phCapture('swaps_opened', { from }), [from])
  const { kind, rows, count, personal, settled, why, retry } = useSwapList(from === 'routine')
  const { placeOf, put, undo } = useSwapIntoRoutine()
  const { analyze, isAnalyzing } = useLaunchAlternative()

  const closed = rows.flatMap((r) => (r.state === 'closed' && r.best ? [r.best] : []))
  const open = rows.filter((r) => r.state === 'open').length
  const found = open + closed.length
  const offered = rows.some((r) => r.state === 'open' && r.ask.access === 'one')

  // Une fois par ouverture de l'écran (`screen_viewed` compte déjà l'ouverture).
  const told = useRef({ shown: false, lock: false })
  useEffect(() => {
    if (!settled) return
    if (open > 0 && !told.current.shown) {
      told.current.shown = true
      phCapture('alternative_shown', { count: found, free: offered, where: 'app', ...SPOT })
    }
    if (closed.length > 0 && !told.current.lock) {
      told.current.lock = true
      phCapture('lock_viewed', { source: 'replacement', ...SPOT })
    }
  }, [settled, open, found, closed.length, offered])

  const sell = () => {
    phCapture('lock_tapped', { source: 'replacement', ...SPOT })
    openOffer('replacement', {
      count: closed.length,
      best: personal ? topScore(closed) : undefined,
      others: open > 0,
      kind: 'each',
    })
  }

  // Une fiche s'ouvre à la fois. Déjà analysé : on rouvre la sienne, sans en créer une autre.
  const opening = useRef(false)
  const openProduct = async (ean: string | null, fallback: () => Promise<void>) => {
    if (opening.current) return
    opening.current = true
    try {
      const mine = ean && user ? await myAnalysisOf(user.id, ean).catch(() => null) : null
      if (mine) router.push(ROUTES.ANALYSE.DETAIL(mine))
      else await fallback()
    } finally {
      opening.current = false
    }
  }
  const openBest = (p: BetterProduct) => void openProduct(p.ean, () => analyze(asCatalogProduct(p)))
  const openMine = ({ product, mine }: SwapLine) => {
    if (product.analysisId) return router.push(ROUTES.ANALYSE.DETAIL(product.analysisId))
    const sheet = mine.product
    if (!sheet?.ean) return
    void openProduct(sheet.ean, () =>
      analyze({
        ean: sheet.ean as string,
        brand: sheet.brand,
        name: sheet.name,
        imageUrl: sheet.imageUrl,
        score: sheet.score,
        scoreLabel: null,
        scoreTone: null,
        countTotal: null,
        ingredientsText: sheet.ingredientsText,
        countOrange: 0,
        countRouge: 0,
      }),
    )
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <PaperGrain />
      <PageTop onBack={back} heading={<OneLineTitle {...SWAPS.title(count)} left />} />

      {kind === 'loading' ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.rose} />
        </View>
      ) : kind === 'failed' ? (
        <Message text={SWAPS.failed} button={BETTER.retry} onPress={retry} />
      ) : kind === 'empty' ? (
        <Message
          text={SWAPS.empty.text}
          button={SWAPS.empty.button}
          onPress={() => router.dismissTo({ pathname: ROUTES.TABS.SCAN, params: { mode: 'barcode' } })}
        />
      ) : (
        <>
          {/* Hors de la liste : ils restent en haut, on sait toujours dans quelle colonne on est. */}
          <View style={styles.heads}>
            <Text style={styles.head} accessibilityRole="header">{SWAPS.mine(rows.length)}</Text>
            <View style={styles.headGap} />
            <Text style={[styles.head, styles.headBest]} accessibilityRole="header">{betterLabel(personal)}</Text>
          </View>
          <View style={styles.scroll}>
            <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false} fadingEdgeLength={FADE}>
              {rows.map((row, i) => (
                <SwapRow
                  key={row.ask.product.key}
                  row={row}
                  index={i}
                  personal={personal}
                  why={row.state === 'open' ? why(row) : ''}
                  onMine={() => openMine(row.ask)}
                  onBest={() => row.best && openBest(row.best)}
                  onClosed={sell}
                  onRetry={retry}
                  place={placeOf(row)}
                  onPut={() => void put(row)}
                  onUndo={() => void undo(row)}
                />
              ))}
            </ScrollView>
            {Platform.OS === 'android' ? null : <TopFade />}
          </View>
          {closed.length > 0 ? (
            <View style={styles.footer}>
              <PrimaryButton icon="lock-closed" label={SWAPS.open(closed.length, open > 0)} onPress={sell} />
            </View>
          ) : null}
        </>
      )}

      <ProcessingOverlay visible={isAnalyzing} />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  message: { paddingHorizontal: spacing.base, paddingTop: spacing.sm, gap: spacing.lg },
  messageText: { ...typography.body, color: colors.ink },
  scroll: { flex: 1 },
  fade: { position: 'absolute', top: 0, left: 0, right: 0, height: 14 },
  // Au repos, le voile de l'iPhone ne couvre pas la première carte.
  list: { paddingTop: Platform.OS === 'android' ? spacing.xs : 14, paddingHorizontal: spacing.base, paddingBottom: spacing.xl, gap: spacing.md },
  // Alignés sur les deux côtés d'une rangée (marge de la carte comprise).
  heads: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: spacing.base + spacing.md, paddingBottom: spacing.sm },
  head: { flex: 1, minWidth: 0, fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.inkMuted, textAlign: 'center' },
  headBest: { color: colors.ink },
  headGap: { width: ARROW_ROOM },
  footer: { paddingHorizontal: spacing.base, paddingTop: spacing.sm, paddingBottom: spacing.md },
})

export default SwapsScreen

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
