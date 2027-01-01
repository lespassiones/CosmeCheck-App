/**
 * La vérification « pour toi » d'une analyse : où elle en est, et la lancer.
 *
 * Une réponse gratuite ne se dépense JAMAIS toute seule (01/01/2027, `OFFRE.md`,
 * partie 2) : avec une réponse par semaine, ouvrir une fiche par curiosité la perdait.
 * En gratuit, l'état est `ask`, et c'est elle qui touche le bouton, ou « Voir mon score »
 * sur l'accueil (`asked`). Partent seuls : Premium, le produit du parcours (sa première
 * réponse lui est promise), et ce qui a déjà été payé. La règle : `checkStart`.
 *
 * Sans accord santé, rien ne part non plus : `consent`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { useCredits } from '@/hooks/useCredits'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useProfile } from '@/hooks/useProfile'
import { checkStart } from '@/lib/analysis/checkStart'
import { changesLists, invalidateAfterCheck } from '@/lib/analysis/invalidateLists'
import { isPaidFor, readSavedCheck } from '@/lib/analysis/personalBlocks'
import { checkForMe, isBeingChecked, type PersonalCheck } from '@/lib/analysis/personalCheck'
import { phCapture } from '@/lib/analytics/posthog'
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
  /** Elle vient de toucher « Voir mon score » : ça part sans deuxième toucher. */
  asked: boolean
  /** Page d'un produit de la routine : rien ne part sans un toucher, pas même avec Premium. */
  byHand?: boolean
}): { state: CheckState; check: () => void } {
  const { analysisId, result, hair, byHand = false } = p
  const queryClient = useQueryClient()
  const premium = useIsPremium()
  const { profile, skin, dataConsentGiven } = useProfile()
  const { credits, isLoading: creditsLoading } = useCredits()
  const [answer, setAnswer] = useState<PersonalCheck | null>(null)
  const [busy, setBusy] = useState(false)
  const [asked, setAsked] = useState(p.asked)
  const saved = useMemo(() => readSavedCheck(result), [result])

  const run = useCallback(
    async (quiet: boolean) => {
      if (!analysisId) return setAnswer({ status: 'error' })
      if (!quiet) setBusy(true)
      const next = await checkForMe(analysisId)
      // Un rafraîchissement discret raté laisse à l'écran ce qui y est.
      if (!quiet || next.status === 'ready') setAnswer(next)
      // Rien n'a été pris : sa demande tient, elle repart dès qu'elle a répondu.
      if (next.status === 'profileIncomplete') setAsked(true)
      setBusy(false)
      // Un recalcul discret change aussi son score : sans ça, la routine, l'accueil et l'historique
      // gardaient l'ancien (70 % là, 82 % sur la fiche) jusqu'à leur prochaine lecture.
      if (changesLists(next.status, quiet)) invalidateAfterCheck(queryClient)
    },
    [analysisId, queryClient],
  )
  /** Un départ se compte une fois : « Réessayer » n'en est pas un deuxième. */
  const counted = useRef(false)
  const count = useCallback((from: 'home' | 'sheet' | 'routine') => {
    if (!counted.current) phCapture('check_started', { from })
    counted.current = true
  }, [])
  const check = useCallback(() => {
    count(byHand ? 'routine' : 'sheet')
    void run(false)
  }, [byHand, count, run])

  // Pas de réseau pour lire ce qu'il lui reste : on demande quand même, le serveur tranche.
  const left = credits?.remaining !== undefined ? credits.remaining > 0 : creditsLoading ? null : true
  // Ses réponses ont changé (peau, cheveux), ou elle vient de s'abonner : un refus d'avant ne tient plus.
  const since = useMemo(() => JSON.stringify([analysisId, premium, skin]), [analysisId, premium, skin])
  useEffect(() => {
    setAnswer((a) => (a?.status === 'ready' ? a : null))
  }, [since])

  const ranFor = useRef<string | null>(null)
  const answered = isProfileStarted(skin)
  /** Déjà payé, ou promis : il ne lui faut aucune réponse. */
  const owed = isPaidFor(result) || isFirstAnalysis(analysisId)
  const free = isBeingChecked(analysisId) || (!byHand && (premium || owed))
  const next = checkStart({ ready: Boolean(profile) && dataConsentGiven && answered, saved, free, asked, left })
  const start = byHand && next === 'refresh' ? 'stay' : next
  useEffect(() => {
    if (start === 'drop') return setAsked(false)
    if ((start !== 'run' && start !== 'refresh') || ranFor.current === since) return
    ranFor.current = since
    if (start === 'run' && !free) count('home')
    setAsked(false)
    void run(start === 'refresh')
  }, [start, free, since, count, run])

  const state = useMemo<CheckState>(() => {
    if (answer?.status === 'ready') return answer
    if (saved) return { status: 'ready', blocks: saved.blocks, compatibility: saved.compatibility }
    if (busy || !profile) return { status: 'loading' }
    if (answer) return answer
    if (!dataConsentGiven) return { status: 'consent' }
    if (!answered) return { status: 'profileIncomplete', missingSection: hair ? 'hair' : 'skin' }
    if (start === 'run' || start === 'wait') return { status: 'loading' }
    return left === false && !(byHand && owed) ? { status: 'locked' } : { status: 'ask' }
  }, [answer, saved, busy, profile, dataConsentGiven, answered, hair, start, left, byHand, owed])

  return { state, check }
}
