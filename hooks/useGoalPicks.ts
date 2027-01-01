/**
 * Les produits trouvés pour ses objectifs (`OBJECTIFS.md`, 9.4 e) : une recherche, gardée
 * sur le téléphone, que la carte de l'accueil et l'écran « Pour toi » partagent. Aucune IA,
 * aucun crédit. Changer une réponse change la clé : la recherche repart seule.
 */
import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { useAnswers } from '@/hooks/useAnswers'
import { useAuth } from '@/hooks/useAuth'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useMyScores } from '@/hooks/useMyScores'
import { useOfferPerson } from '@/hooks/useOfferPerson'
import { useProfile } from '@/hooks/useProfile'
import type { RoutineItem } from '@/hooks/useRoutine'
import { hashSeed } from '@/lib/analysis/tierShuffle'
import { findGoalPicks, withKnownScores, type GoalPicks } from '@/lib/goals/find'
import { mineFrom } from '@/lib/goals/mine'
import { readNeeds, type GoalNeeds } from '@/lib/goals/needs'
import { givenEans, skinOf, type GoalFacts } from '@/lib/goals/view'
import { avoidedNames, draftFromProfile, INFERRED } from '@/lib/offer/profileDraft'
import type { ScannedProduct } from '@/lib/onboarding/draft'
import {
  GOALS_COVERAGE_VERSION,
  goalsSignatureFromSkin,
  routineSignatureFromItems,
  type GoalCoverageRow,
} from '@/lib/routine/goalsCoverage'

export const GOAL_PICKS_KEY = 'goal-picks'
/** À monter quand une règle du choix change : ce qui est gardé sur les téléphones est refait. */
const VERSION = 1
const PARTIAL_MS = 10 * 60 * 1000
const WEEK_MS = 7 * 24 * 60 * 60 * 1000

export type GoalPicksState =
  | { kind: 'off' }
  | { kind: 'loading' }
  | { kind: 'ask' | 'searching'; needs: GoalNeeds }
  | { kind: 'failed'; needs: GoalNeeds; retry: () => void }
  | { kind: 'ready'; needs: GoalNeeds; found: GoalPicks }

const NO_NEEDS: GoalNeeds = { list: [], chosen: false, unsure: [], unread: [], fewer: false, clean: false }

/** Tout ce que la recherche lit d'elle, réduit à un nombre : aucune réponse en clair dans la clé. */
export function answersHash(answers: Record<string, unknown> | undefined): number {
  const onboarding = (answers?.onboarding ?? {}) as Record<string, unknown>
  return hashSeed(
    JSON.stringify([answers?.skin, answers?.restrictions, onboarding.otherPains, onboarding.otherTried, answers?.[INFERRED]]),
  )
}

/** `wait` : 1200 sur l'accueil, qui s'affiche d'abord ; 0 sur l'écran. */
export function useGoalPicks(wait: number): GoalPicksState {
  const { user } = useAuth()
  const { profileUnavailable, refresh } = useProfile()
  const { answers, ready } = useAnswers()
  const { isLoading: checking } = useOfferPerson()
  const checked = useMyScores()
  const queryClient = useQueryClient()
  const userId = user?.id ?? null
  const needs = useMemo(() => (ready ? readNeeds(answers) : null), [answers, ready])

  const [waited, setWaited] = useState(wait === 0)
  useEffect(() => {
    if (waited) return
    const timer = setTimeout(() => setWaited(true), wait)
    return () => clearTimeout(timer)
  }, [wait, waited])

  const off = ready && needs === null
  useEffect(() => {
    // Accord retiré : ce qu'on avait trouvé avec ses réponses ne reste pas sur le téléphone.
    if (off) queryClient.removeQueries({ queryKey: [GOAL_PICKS_KEY] })
  }, [off, queryClient])

  const searching = needs !== null && needs.list.length > 0
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: [GOAL_PICKS_KEY, userId, VERSION, searching ? answersHash(answers) : 0],
    enabled: Boolean(userId) && searching && waited,
    staleTime: (query) => (query.state.data?.partial ? PARTIAL_MS : WEEK_MS),
    gcTime: WEEK_MS,
    retry: 1,
    queryFn: () => findGoalPicks(answers),
  })
  const found = useMemo(() => (data && searching ? withKnownScores(data, checked) : null), [data, searching, checked])

  if (!ready) return profileUnavailable ? { kind: 'failed', needs: NO_NEEDS, retry: refresh } : { kind: 'loading' }
  if (!needs) return { kind: 'off' }
  if (!searching) return { kind: 'ask', needs }
  // Ses scores vérifiés peuvent changer le nombre : on ne l'annonce pas avant de les avoir.
  if (found) return checking ? { kind: 'searching', needs } : { kind: 'ready', needs, found }
  if (isError && !isFetching) return { kind: 'failed', needs, retry: () => void refetch() }
  return { kind: 'searching', needs }
}

const NOBODY: ScannedProduct = { ean: null, brand: null, name: '', imageUrl: null, ingredientsText: '', score: null, scoreLabel: null }

/** Elle a choisi, et rien de ce qu'elle a demandé ne se cherche. */
export const onlyUnknown = (needs: GoalNeeds): boolean =>
  needs.chosen && needs.list.length === 0 && needs.unsure.length + needs.unread.length > 0

/**
 * Tout ce que la vue demande. Le « Couvert » de l'IA est lu dans ce qui est déjà sur le
 * téléphone, et ne compte que s'il parle encore de ces objectifs et de cette routine.
 */
export function useGoalFacts(state: GoalPicksState, items: readonly RoutineItem[] | undefined): GoalFacts | null {
  const { user } = useAuth()
  const { profile, skin } = useProfile()
  const { answers } = useAnswers()
  const premium = useIsPremium()
  const checked = useMyScores()
  const { data: coverage } = useQuery<GoalCoverageRow | null>({ queryKey: ['goalsCoverage', user?.id ?? null], enabled: false })
  const found = state.kind === 'ready' ? state.found : null
  const preferences = profile?.preferences
  return useMemo(() => {
    if (!found) return null
    const mine = mineFrom(answers, (items ?? []).flatMap((it) => it.analysis ?? []), found.needs.list, checked)
    const current =
      coverage?.model_version === GOALS_COVERAGE_VERSION &&
      coverage.goals_signature === goalsSignatureFromSkin(skin) &&
      coverage.routine_signature === routineSignatureFromItems([...(items ?? [])])
    return {
      found,
      premium,
      mine,
      given: givenEans(preferences),
      skin: skinOf(answers, found.needs.list),
      avoided: avoidedNames(draftFromProfile(answers, NOBODY)),
      aiSaysNo: current && Array.isArray(coverage.coverage) && coverage.coverage.some((c) => c.tone !== 'vert'),
    }
  }, [found, answers, items, checked, coverage, skin, premium, preferences])
}
