/**
 * « Tes remplacements » : ses produits sous 70, et par quoi remplacer chacun.
 *
 * Gratuit : un seul remplaçant est offert par compte, le même que sur la fiche d'un
 * produit. Cet écran le prend tout seul, une fois, sur la rangée qui gagne le plus
 * (`toOffer`). S'il est déjà pris, rien n'est repris : il reste net là où elle l'a vu.
 *
 * Depuis sa routine : les produits de SA routine, comptés comme là-bas (`useRoutineFit`).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'

import { useAnswers } from '@/hooks/useAnswers'
import { useAuth } from '@/hooks/useAuth'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useOfferPerson } from '@/hooks/useOfferPerson'
import { useOfferRules } from '@/hooks/useOfferRules'
import { useProfile } from '@/hooks/useProfile'
import { useRoutine, type RoutineItem } from '@/hooks/useRoutine'
import { useRoutineFit } from '@/hooks/useRoutineFit'
import { useTakeReplacement } from '@/hooks/useTakeReplacement'
import { readMyProduct } from '@/components/routine/MyProductLine'
import { aisleSaid } from '@/lib/catalog/shelfSaid'
import { canonicalCode } from '@/lib/history/codes'
import { askAccess } from '@/lib/offer/askAccess'
import type { CheckedProduct } from '@/lib/offer/bilan'
import { withChecked } from '@/lib/offer/checkedScores'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { avoidedNames, draftFromProfile, skinRead } from '@/lib/offer/profileDraft'
import { givenReplacement, localAccess, madeBefore, openedReplacements } from '@/lib/offer/replacementAccess'
import { helpedConcern } from '@/lib/offer/sheetAlternatives'
import { lastWord, type LastWord } from '@/lib/offer/lastWord'
import { inOrder, swapRows, toOffer, type SwapAsk, type SwapRow, type SwapSearch } from '@/lib/offer/swapList'
import { productKey, readReplaced } from '@/lib/offer/replaced'
import { findSwaps, readSwapMine, type SwapMine } from '@/lib/offer/swapSource'
import { SWAPS, lastLine } from '@/lib/offer/words'
import { searchFloor, wantedScore } from '@/lib/onboarding/alternative'
import type { ScannedProduct } from '@/lib/onboarding/draft'

const DAY_MS = 24 * 60 * 60 * 1000
const NO_MINE: SwapMine[] = []
const NOBODY: ScannedProduct = { ean: null, brand: null, name: '', imageUrl: null, ingredientsText: '', score: null, scoreLabel: null }
const SHELF_UNKNOWN: SwapSearch = { kind: 'read', list: [], noShelf: true }

export interface SwapLine extends SwapAsk {
  product: CheckedProduct
  mine: SwapMine
  /** Vérifié pour elle. Sinon, son score ne s'affiche pas. */
  checked: boolean
  /** Rien à la place : la vraie raison, en une phrase. `null` : sa liste est illisible. */
  last: { word: LastWord; text: string } | null
}

export interface SwapList {
  kind: 'loading' | 'failed' | 'empty' | 'ready'
  rows: SwapRow<SwapLine>[]
  /** Ses produits à remplacer, comme sur l'accueil ou sur sa routine. `null` : pas encore lus. */
  count: number | null
  /** Ses réponses ont servi : des « % », et « pour toi ». */
  personal: boolean
  /** Rien ne changera plus tout seul : tout est cherché, et l'offert est choisi. */
  settled: boolean
  /** Pourquoi celui-là, en une ligne. */
  why: (row: SwapRow<SwapLine>) => string
  retry: () => void
}

const NO_ITEMS: RoutineItem[] = []

export function useSwapList(fromRoutine = false): SwapList {
  const { user } = useAuth()
  const { profile } = useProfile()
  const { person, isLoading, failed, retry: retryPerson } = useOfferPerson()
  const premium = useIsPremium()
  const rules = useOfferRules()
  const take = useTakeReplacement()
  const userId = user?.id ?? null
  const preferences = profile?.preferences
  const { answers: read, ready } = useAnswers()

  const { scored } = person
  // Remplacés avant d'ouvrir l'écran : ils n'y sont plus. Remplacés d'ici : la rangée reste, avec
  // « Annuler », et seul le nombre du titre baisse.
  const replaced = readReplaced(preferences)
  const [gone, setGone] = useState<string[] | null>(null)
  if (gone === null && profile) setGone(replaced)
  // Sa routine telle qu'à l'ouverture : un produit remplacé d'ici reste sous ses yeux, avec « Annuler ».
  const routine = useRoutine()
  const [opening, setOpening] = useState<RoutineItem[] | null>(null)
  const routineFailed = fromRoutine && !opening && routine.items.length === 0 && routine.error !== null
  if (fromRoutine && !opening && !routine.isLoading && !routineFailed) setOpening(routine.items.filter((it) => it.analysis))
  const fit = useRoutineFit(opening ?? NO_ITEMS)
  const routineWaits = fromRoutine && (!opening || !fit.ready)
  const unchecked = new Set(fromRoutine ? fit.lows.flatMap((l) => (l.checked ? [] : [l.item.analysis_id])) : [])
  const owned = new Set(fromRoutine ? (opening ?? NO_ITEMS).flatMap((it) => canonicalCode(it.analysis?.ean) ?? []) : [])

  const low = useMemo((): CheckedProduct[] => {
    const mine = fromRoutine
      ? fit.lows.flatMap(({ item, score }): CheckedProduct[] => {
          if (!item.analysis) return []
          const { brand, title } = readMyProduct(item.analysis)
          return [{ key: item.analysis.id, brand, name: title, imageUrl: null, score, analysisId: item.analysis.id }]
        })
      : scored.filter((c) => c.score < GOOD_FOR_YOU && !gone?.includes(c.key))
    return mine.sort((a, b) => a.score - b.score)
  }, [fromRoutine, fit.lows, scored, gone])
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
      queryKey: ['swap-found', m.code, scoreOf.get(m.key) ?? 0, answers, m.product?.category ?? null],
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

  const lastSaid = (p: ScannedProduct, found: { noShelf: boolean; shelf?: string | null }, score: number): SwapLine['last'] => {
    const draft = draftFromProfile(preferences, p)
    const category = found.shelf ?? aisleSaid({ category: p.category ?? null }, p.name)
    const said = Boolean(p.shelf) && p.shelf === p.category && !p.guessed
    const word = lastWord({ name: p.name, category, note: p.score, mine: score, avoidsPerfume: draft.restrictions.includes('parfum'), noShelf: found.noShelf && !said })
    return { word, text: lastLine({ word, aim: 'better', personal: person.personal, warned: false, avoided: avoidedNames(draft), category }) }
  }

  // Déjà vérifié : son vrai score, celui de sa fiche.
  const known = new Map(person.personal ? scored.map((c) => [c.key, c.score]) : [])
  const asks = mine.flatMap((m, i): SwapLine[] => {
    const line = low.find((c) => c.key === m.key)
    if (!line) return []
    const product = line.imageUrl ? line : { ...line, imageUrl: m.imageUrl }
    const { data: found, isError, fetchStatus } = searches[i]
    const least = wantedScore('better', searchFloor(product.score))
    const why = m.product && found ? lastSaid(m.product, found, product.score) : null
    const data = found && { ...found, list: withChecked(found.list, known, least) }
    return [
      {
        product,
        mine: m,
        checked: !unchecked.has(product.key),
        code: m.code,
        score: product.score,
        search: !m.product ? SHELF_UNKNOWN : (data ?? { kind: isError && fetchStatus !== 'fetching' ? 'unread' : 'loading' }),
        access: isOpen(m) ? 'all' : (accesses[i].data ?? null),
        given: givenReplacement(preferences, m.code),
        last: why,
      },
    ]
  })
  const all = swapRows(asks, owned)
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
      mine: row.ask.checked || !person.personal ? row.ask.score : null,
      personal: person.personal,
    })
  }

  const kind: SwapList['kind'] =
    failed || routineFailed || (mineQuery.isError && !mineQuery.data)
      ? mineQuery.isFetching
        ? 'loading'
        : 'failed'
      : isLoading || !profile || routineWaits
        ? 'loading'
        : low.length === 0
          ? 'empty'
          : mineQuery.data
            ? 'ready'
            : 'loading'

  const now = new Set(replaced.filter((k) => !gone?.includes(k)))
  const here = (
    fromRoutine ? fit.lows.map(({ item }) => productKey({ analysisId: item.analysis_id, ean: item.analysis?.ean })) : low.map((c) => c.key)
  ).filter((k) => now.has(k)).length

  return {
    kind,
    rows,
    count: isLoading || failed || routineFailed || routineWaits ? null : low.length - here,
    personal: person.personal,
    settled: kind === 'ready' && rows.every((r) => r.state !== 'waiting'),
    why,
    retry: () => {
      if (failed) retryPerson()
      if (routineFailed) routine.refresh()
      if (mineQuery.isError) void mineQuery.refetch()
      searches.forEach((q) => {
        if (q.isError) void q.refetch()
      })
    },
  }
}
