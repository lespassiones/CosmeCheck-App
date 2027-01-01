/**
 * La vérification « pour toi » d'une analyse : où elle en est, et la lancer.
 *
 * Une réponse gratuite ne se dépense JAMAIS toute seule (01/01/2027, `OFFRE.md`,
 * partie 2) : avec une réponse par semaine, ouvrir une fiche par curiosité la perdait.
 * En gratuit, l'état est `ask`, et c'est elle qui touche le bouton. Partent seuls :
 * Premium, le produit du parcours (sa première réponse lui est promise), et ce qui a
 * déjà été payé.
 *
 * Sans accord santé, rien ne part non plus : `consent`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { useCredits } from '@/hooks/useCredits'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useProfile } from '@/hooks/useProfile'
import { invalidateAfterCheck } from '@/lib/analysis/invalidateLists'
import { isPaidFor, readSavedCheck } from '@/lib/analysis/personalBlocks'
import { checkForMe, isBeingChecked, type PersonalCheck } from '@/lib/analysis/personalCheck'
import { isFirstAnalysis } from '@/lib/onboarding/firstProduct'
import { isProfileStarted } from '@/lib/skin/profile'

export type CheckState =
  | { status: 'loading' }
  /** À elle de décider : ça prend une réponse gratuite. */
  | { status: 'ask' }
  /** Pas d'accord santé : on le lui demande ici, au moment où il sert. */
  | { status: 'consent' }
  | PersonalCheck

export function usePersonalCheck(p: {
  analysisId: string | undefined
  /** `analyses.result_json`, qui garde une vérification déjà faite. */
  result: unknown
  /** Produit pour les cheveux : ce qu'il faut lui demander si son profil est vide. */
  hair: boolean
}): { state: CheckState; check: () => void } {
  const { analysisId, result, hair } = p
  const queryClient = useQueryClient()
  const premium = useIsPremium()
  const { profile, skin, dataConsentGiven } = useProfile()
  const { credits } = useCredits()
  const [answer, setAnswer] = useState<PersonalCheck | null>(null)
  const [busy, setBusy] = useState(false)
  const saved = useMemo(() => readSavedCheck(result), [result])

  const run = useCallback(
    async (quiet: boolean) => {
      if (!analysisId) return setAnswer({ status: 'error' })
      if (!quiet) setBusy(true)
      const next = await checkForMe(analysisId)
      // Un rafraîchissement discret raté laisse à l'écran ce qui y est.
      if (!quiet || next.status === 'ready') setAnswer(next)
      setBusy(false)
      if (!quiet && (next.status === 'ready' || next.status === 'locked')) invalidateAfterCheck(queryClient)
    },
    [analysisId, queryClient],
  )
  const check = useCallback(() => void run(false), [run])

  const auto = premium || isPaidFor(result) || isFirstAnalysis(analysisId) || isBeingChecked(analysisId)
  // Ses réponses ont changé (peau, cheveux), ou elle vient de s'abonner : un refus d'avant ne tient plus.
  const since = useMemo(() => JSON.stringify([analysisId, premium, skin]), [analysisId, premium, skin])
  useEffect(() => {
    setAnswer((a) => (a?.status === 'ready' ? a : null))
  }, [since])

  const ranFor = useRef<string | null>(null)
  const answered = isProfileStarted(skin)
  const mayRun = Boolean(profile) && dataConsentGiven && answered && (saved ? !saved.fresh : auto)
  useEffect(() => {
    if (!mayRun || ranFor.current === since) return
    ranFor.current = since
    void run(saved !== null)
  }, [mayRun, since, run, saved])

  const state = useMemo<CheckState>(() => {
    if (answer?.status === 'ready') return answer
    if (saved) return { status: 'ready', blocks: saved.blocks, compatibility: saved.compatibility }
    if (busy || !profile) return { status: 'loading' }
    if (answer) return answer
    if (!dataConsentGiven) return { status: 'consent' }
    if (!answered) return { status: 'profileIncomplete', missingSection: hair ? 'hair' : 'skin' }
    if (auto) return { status: 'loading' }
    return credits?.remaining !== undefined && credits.remaining <= 0 ? { status: 'locked' } : { status: 'ask' }
  }, [answer, saved, busy, profile, dataConsentGiven, answered, hair, auto, credits])

  return { state, check }
}
