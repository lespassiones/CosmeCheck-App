/**
 * « Tes remplacements » : ses produits sous 70, et par quoi remplacer chacun.
 *
 * Gratuit : un seul remplaçant est offert par compte, le même que sur la fiche d'un
 * produit. Cet écran le prend tout seul, une fois, sur la rangée qui gagne le plus
 * (`toOffer`). S'il est déjà pris, rien n'est repris : il reste net là où elle l'a vu.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'

import { useAnswers } from '@/hooks/useAnswers'
import { useAuth } from '@/hooks/useAuth'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useOfferPerson } from '@/hooks/useOfferPerson'
import { useOfferRules } from '@/hooks/useOfferRules'
import { useProfile } from '@/hooks/useProfile'
import { useTakeReplacement } from '@/hooks/useTakeReplacement'
import { askAccess } from '@/lib/offer/askAccess'
import type { CheckedProduct } from '@/lib/offer/bilan'
import { withChecked } from '@/lib/offer/checkedScores'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { avoidedNames, draftFromProfile, skinRead } from '@/lib/offer/profileDraft'
import { givenReplacement, localAccess, madeBefore, openedReplacements } from '@/lib/offer/replacementAccess'
import { helpedConcern } from '@/lib/offer/sheetAlternatives'
import { inOrder, swapRows, toOffer, type SwapAsk, type SwapRow, type SwapSearch } from '@/lib/offer/swapList'
import { findSwaps, readSwapMine, type SwapMine } from '@/lib/offer/swapSource'
import { SWAPS } from '@/lib/offer/words'
import { searchFloor, wantedScore } from '@/lib/onboarding/alternative'
import type { ScannedProduct } from '@/lib/onboarding/draft'

const DAY_MS = 24 * 60 * 60 * 1000
const NO_MINE: SwapMine[] = []
const NOBODY: ScannedProduct = { ean: null, brand: null, name: '', imageUrl: null, ingredientsText: '', score: null, scoreLabel: null }
const SHELF_UNKNOWN: SwapSearch = { kind: 'read', list: [], noShelf: true }

export interface SwapLine extends SwapAsk {
  product: CheckedProduct
  mine: SwapMine
}

export interface SwapList {
  kind: 'loading' | 'failed' | 'empty' | 'ready'
  rows: SwapRow<SwapLine>[]
  /** Ses produits à remplacer, comme sur l'accueil. `null` : pas encore lus. */
  count: number | null
  /** Ses réponses ont servi : des « % », et « pour toi ». */
  personal: boolean
  /** Rien ne changera plus tout seul : tout est cherché, et l'offert est choisi. */
  settled: boolean
  /** Pourquoi celui-là, en une ligne. */
  why: (row: SwapRow<SwapLine>) => string
  retry: () => void
}

export function useSwapList(): SwapList {
  const { user } = useAuth()
  const { profile } = useProfile()
  const { person, isLoading, failed, retry: retryPerson } = useOfferPerson()
  const premium = useIsPremium()
  const rules = useOfferRules()
  const take = useTakeReplacement()
  const userId = user?.id ?? null
  const preferences = profile?.preferences
  const { answers: read, ready } = useAnswers()

  const { checked } = person.bilan
  const low = useMemo(() => checked.filter((c) => c.score < GOOD_FOR_YOU).sort((a, b) => a.score - b.score), [checked])
  const mineQuery = useQuery({
    queryKey: ['swap-mine', userId, low.map((c) => `${c.key}:${c.analysisId ?? ''}`)],
    enabled: Boolean(userId) && low.length > 0,
    staleTime: DAY_MS,
    queryFn: () => readSwapMine(low),
  })
  const mine = mineQuery.data ?? NO_MINE

  // Ses réponses seulement : prendre le remplaçant offert écrit dans le profil, et ne relance rien.
  const answers = useMemo(() => ({ ...draftFromProfile(read, NOBODY), scanned: null }), [read])
  const scoreOf = new Map(low.map((c) => [c.key, c.score]))
  const searches = useQueries({
    queries: mine.map((m) => ({
      queryKey: ['swap-found', m.code, scoreOf.get(m.key) ?? 0, answers],
      enabled: ready && m.product !== null,
      staleTime: DAY_MS,
      queryFn: () => findSwaps(read, m.product as ScannedProduct, scoreOf.get(m.key) ?? 0),
    })),
  })

  const opened = openedReplacements(preferences)
  const local = (code: string) => localAccess({ premium: false, offered: rules.replacements, opened, ean: code })
  const isOpen = (m: SwapMine) => premium || madeBefore(preferences, m.createdAt)
  const accesses = useQueries({
    queries: mine.map((m) => ({
      queryKey: ['replacement-access', userId, m.code],
      enabled: Boolean(userId && profile) && !isOpen(m),
      queryFn: async () => (await askAccess(m.code, false)) ?? local(m.code),
    })),
  })

  // Déjà vérifié : son vrai score, celui de sa fiche.
  const known = new Map(person.personal ? checked.map((c) => [c.key, c.score]) : [])
  const asks = mine.flatMap((m, i): SwapLine[] => {
    const product = low.find((c) => c.key === m.key)
    if (!product) return []
    const { data: found, isError, fetchStatus } = searches[i]
    const least = wantedScore('better', searchFloor(product.score))
    const data = found && { ...found, list: withChecked(found.list, known, least) }
    return [
      {
        product,
        mine: m,
        code: m.code,
        score: product.score,
        search: !m.product ? SHELF_UNKNOWN : (data ?? { kind: isError && fetchStatus !== 'fetching' ? 'unread' : 'loading' }),
        access: isOpen(m) ? 'all' : (accesses[i].data ?? null),
        given: givenReplacement(preferences, m.code),
      },
    ]
  })
  const all = swapRows(asks)
  const offer = toOffer(all)

  // Une fois par ouverture. Le serveur, lui, n'en donne jamais deux.
  const tried = useRef(false)
  const [taken, setTaken] = useState(false)
  const target = offer !== 'wait' && offer?.best ? { code: offer.ask.code, given: offer.best.ean } : null
  const targetKey = target?.code
  useEffect(() => {
    if (!target || tried.current) return
    tried.current = true
    void take({ ...target, local: local(target.code) }).finally(() => setTaken(true))
    // `targetKey` résume `target` : le reste ne doit pas relancer la prise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey])

  // Tant que l'offert n'est pas choisi, on ne floute rien : rien ne se ferme sous ses yeux.
  const choosing = !taken && (offer === 'wait' || target !== null)
  const rows = inOrder(
    choosing ? all.map((r) => (r.state === 'closed' ? { ...r, state: 'waiting' as const } : r)) : all,
  )

  const why = (row: SwapRow<SwapLine>): string => {
    const product = row.ask.mine.product ?? NOBODY
    const draft = draftFromProfile(preferences, product)
    const skin = skinRead(draft, product)
    return SWAPS.why({
      avoided: avoidedNames(draft),
      helps: row.best ? (helpedConcern([row.best], draft.concerns, skin)?.concern ?? null) : null,
      skin,
      score: row.best?.score ?? 0,
      mine: row.ask.score,
      personal: person.personal,
    })
  }

  const kind: SwapList['kind'] =
    failed || (mineQuery.isError && !mineQuery.data)
      ? mineQuery.isFetching
        ? 'loading'
        : 'failed'
      : isLoading || !profile
        ? 'loading'
        : low.length === 0
          ? 'empty'
          : mineQuery.data
            ? 'ready'
            : 'loading'

  return {
    kind,
    rows,
    count: isLoading || failed ? null : low.length,
    personal: person.personal,
    settled: kind === 'ready' && rows.every((r) => r.state !== 'waiting'),
    why,
    retry: () => {
      if (failed) retryPerson()
      if (mineQuery.isError) void mineQuery.refetch()
      searches.forEach((q) => {
        if (q.isError) void q.refetch()
      })
    },
  }
}
