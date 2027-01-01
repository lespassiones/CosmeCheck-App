/**
 * useAlternativesDeck : « par quoi remplacer les produits de ma routine ».
 *
 * La recherche est celle de la fiche (`lib/offer/routineSwaps.ts`) : de vrais produits
 * du catalogue, notés pour elle, sans IA et sans réponse dépensée (avant le
 * 01/01/2027 : un appel à l'IA par produit, jusqu'à 45 secondes).
 *
 * Premium, et tout ce qu'elle avait analysé avant la nouvelle règle : le jeu de cartes
 * s'ouvre (garder en favori, comparer, voir la fiche). Gratuit : l'offre s'ouvre, avec
 * le vrai nombre de produits remplaçables. Zéro trouvé : on le dit, on ne vend rien.
 */

import { useCallback, useState } from 'react'
import { router } from 'expo-router'
import { useQueryClient } from '@tanstack/react-query'

import { ROUTES } from '@/constants/routes'
import { db } from '@/lib/supabase/client'
import { phCapture } from '@/lib/analytics/posthog'
import { canonicalCode } from '@/lib/history/codes'
import { readCatalogRows } from '@/lib/history/catalogRows'
import { openOffer } from '@/lib/offer/openOffer'
import { knowsHer } from '@/lib/offer/person'
import { madeBefore } from '@/lib/offer/replacementAccess'
import { findRoutineSwaps, type RoutineSwap } from '@/lib/offer/routineSwaps'
import { ROUTINE_SWAPS } from '@/lib/offer/words'
import { asCatalogProduct, reasonsFor } from '@/lib/onboarding/alternative'
import { readAiCache, compareInsightsKey, TTL_COMPARE_INSIGHTS_MS } from '@/lib/storage/aiCache'
import { showToast } from '@/components/shared/Toast'
import { useAnswers } from '@/hooks/useAnswers'
import { useAuth } from '@/hooks/useAuth'
import { creditsQueryOptions } from '@/hooks/useCredits'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useMyScores } from '@/hooks/useMyScores'
import { useProfile } from '@/hooks/useProfile'
import { useKeepFavorite } from '@/hooks/useKeepFavorite'
import { useLaunchAlternative } from '@/hooks/useLaunchAlternative'
import type { DeckSuggestion } from '@/components/routine/SuggestionsDeck'
import type { RoutineItem } from '@/hooks/useRoutine'
import { showCreditsExhausted } from '@/lib/credits/exhaustedStore'
import { runAfterModalClose } from '@/lib/navigation/afterModalClose'

/** Les photos de ses produits, lues au catalogue. Ratées : les cartes s'ouvrent sans. */
async function photosOf(swaps: readonly RoutineSwap[]): Promise<Map<string, string>> {
  const codes = swaps.map((s) => s.analysis.ean).filter((e): e is string => Boolean(e))
  const rows = codes.length > 0 ? await readCatalogRows(codes).catch(() => []) : []
  return new Map(rows.flatMap((r) => (r.image_url ? [[canonicalCode(r.ean) ?? r.ean, r.image_url] as const] : [])))
}

export interface UseAlternativesDeckResult {
  deckOpen: boolean
  deck: DeckSuggestion[]
  deckLoading: boolean
  keepingKey: string | null
  comparingKey: string | null
  keptKeys: Set<string>
  openSuggestions: () => Promise<void>
  handleKeep: (s: DeckSuggestion) => Promise<void>
  handleCompare: (s: DeckSuggestion) => Promise<void>
  handleOpenAlternative: (s: DeckSuggestion) => void
  closeDeck: () => void
}

export function useAlternativesDeck(items: RoutineItem[]): UseAlternativesDeckResult {
  const qc = useQueryClient()
  const { user } = useAuth()
  const { profile } = useProfile()
  const { answers } = useAnswers()
  const checked = useMyScores()
  const personal = knowsHer(profile?.preferences)
  const premium = useIsPremium()
  const { keep, ensureAnalysisId } = useKeepFavorite()
  const { analyze: launchAlternative } = useLaunchAlternative()

  const [deckOpen, setDeckOpen] = useState(false)
  const [deck, setDeck] = useState<DeckSuggestion[]>([])
  const [deckLoading, setDeckLoading] = useState(false)
  const [keepingKey, setKeepingKey] = useState<string | null>(null)
  const [comparingKey, setComparingKey] = useState<string | null>(null)
  const [keptKeys, setKeptKeys] = useState<Set<string>>(new Set())

  const seedKept = useCallback(
    async (deckData: DeckSuggestion[]) => {
      try {
        const userId = user?.id
        if (!userId) {
          setKeptKeys(new Set())
          return
        }
        const { data } = await db()
          .from('analyses')
          .select('ean,name')
          .eq('user_id', userId)
          .eq('favori', true)
        const eans = new Set<string>()
        const names = new Set<string>()
        for (const r of (data as { ean: string | null; name: string | null }[] | null) ?? []) {
          if (r.ean) eans.add(String(r.ean))
          if (r.name) names.add(r.name.trim().toLowerCase())
        }
        const kept = new Set<string>()
        for (const s of deckData) {
          const e = s.alternative.ean
          const nm = s.alternative.name?.trim().toLowerCase()
          if ((e && eans.has(String(e))) || (nm && names.has(nm))) kept.add(s.key)
        }
        setKeptKeys(kept)
      } catch {
        setKeptKeys(new Set())
      }
    },
    [user?.id],
  )

  const openSuggestions = useCallback(async () => {
    if (deckLoading) return
    setDeckLoading(true)
    try {
      const analyses = items.flatMap((it) => (it.analysis ? [it.analysis] : []))
      const { swaps, low, unread } = await findRoutineSwaps(answers, analyses, checked)
      if (swaps.length === 0) {
        if (unread > 0) showToast(ROUTINE_SWAPS.unread, 'error')
        else showToast(low > 0 ? ROUTINE_SWAPS.nothing : ROUTINE_SWAPS.allGood(personal), low > 0 ? 'info' : 'success')
        return
      }
      // Ce qu'elle avait analysé avant la nouvelle règle reste ouvert, remplaçants compris.
      const open = premium ? swaps : swaps.filter((s) => madeBefore(profile?.preferences, s.analysis.created_at))
      if (open.length === 0) {
        phCapture('lock_tapped', { source: 'routine' })
        // Différé : l'écran d'attente (une Modal) est en train de se fermer.
        runAfterModalClose(() => openOffer('routine', { count: swaps.length }))
        return
      }
      const photos = await photosOf(open)
      const deckData: DeckSuggestion[] = open.map((s) => ({
        key: s.analysis.id,
        productAnalysisId: s.analysis.id,
        productTitle: s.title,
        productScore: s.score,
        productImageUrl: photos.get(canonicalCode(s.analysis.ean) ?? '') ?? null,
        alternative: asCatalogProduct(s.best),
        alternativeScore: s.best.score,
        personal,
        reason: reasonsFor(s.best)[0] ?? null,
      }))
      phCapture('alternative_shown', { count: deckData.length, free: false, where: 'app' })
      await seedKept(deckData)
      setDeck(deckData)
      // L'écran d'attente (Modal) et le jeu (Modal) ne doivent pas basculer dans le
      // même rendu : sur iOS le jeu ne s'affichait parfois pas.
      setDeckLoading(false)
      runAfterModalClose(() => setDeckOpen(true))
    } catch {
      showToast(ROUTINE_SWAPS.unread, 'error')
    } finally {
      setDeckLoading(false)
    }
  }, [items, profile?.preferences, answers, checked, personal, premium, deckLoading, seedKept])

  const handleKeep = useCallback(
    async (s: DeckSuggestion) => {
      if (keptKeys.has(s.key) || keepingKey === s.key) return
      setKeepingKey(s.key)
      try {
        const ok = await keep(s.alternative)
        if (ok) setKeptKeys((prev) => new Set(prev).add(s.key))
        else showToast("Impossible d'ajouter. Réessaie.", 'error')
      } finally {
        setKeepingKey(null)
      }
    },
    [keep, keptKeys, keepingKey],
  )

  const handleOpenAlternative = useCallback(
    (s: DeckSuggestion) => {
      setDeckOpen(false)
      runAfterModalClose(() => void launchAlternative(s.alternative))
    },
    [launchAlternative],
  )

  const handleCompare = useCallback(
    async (s: DeckSuggestion) => {
      const routineId = s.productAnalysisId
      if (!routineId) return
      setComparingKey(s.key)
      try {
        const altId = await ensureAnalysisId(s.alternative)
        if (!altId) {
          showToast('Comparaison impossible. Réessaie.', 'error')
          return
        }
        const already = await readAiCache(
          'compare-insights',
          compareInsightsKey(routineId, altId),
          TTL_COMPARE_INSIGHTS_MS,
        )
        if (!already) {
          // Solde LU, pas débité : `compare-insights` débite déjà 1 crédit côté
          // serveur (gate). Débiter ici faisait payer la comparaison deux fois,
          // et avec 1 seul crédit le serveur refusait juste après ce paiement.
          const credits = await qc
            .fetchQuery(creditsQueryOptions(user?.id ?? null))
            .catch(() => null)
          if (credits && (credits.remaining ?? 0) <= 0) {
            setDeckOpen(false)
            runAfterModalClose(showCreditsExhausted)
            return
          }
        }
        // Le deck est une Modal : naviguer pendant qu'elle est affichée peut
        // laisser un calque invisible qui bloque tous les touchers (iOS).
        setDeckOpen(false)
        runAfterModalClose(() => router.push(`${ROUTES.COMPARE.INDEX}?ids=${routineId},${altId}` as never))
      } catch {
        showToast('Comparaison impossible. Réessaie.', 'error')
      } finally {
        setComparingKey(null)
      }
    },
    [ensureAnalysisId, qc, user?.id],
  )

  const closeDeck = useCallback(() => setDeckOpen(false), [])

  return {
    deckOpen,
    deck,
    deckLoading,
    keepingKey,
    comparingKey,
    keptKeys,
    openSuggestions,
    handleKeep,
    handleCompare,
    handleOpenAlternative,
    closeDeck,
  }
}
