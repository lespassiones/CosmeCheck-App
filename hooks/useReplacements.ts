/**
 * Par quoi remplacer ce produit : de vrais produits du catalogue, cherchés et notés
 * comme dans le parcours (`findBetter`), et ce qu'elle a le droit d'en voir.
 *
 * C'est ce que vend Premium (`OFFRE.md`, partie 2). Gratuit : elle sait combien il y en
 * a et le meilleur score, un seul lui est offert, en entier. Premium, et tout ce
 * qu'elle avait analysé avant cette règle : tout est ouvert.
 *
 * Ce qui est annoncé est exactement ce qui s'ouvre : la même liste sert aux deux.
 */
import { useCallback, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { useAuth } from '@/hooks/useAuth'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useOfferRules } from '@/hooks/useOfferRules'
import type { CheckState } from '@/hooks/usePersonalCheck'
import type { ProductForMe } from '@/hooks/useProductForMe'
import { useProfile } from '@/hooks/useProfile'
import { askAccess } from '@/lib/offer/askAccess'
import {
  accessCode,
  localAccess,
  madeBefore,
  openedReplacements,
  withOpened,
  type ReplacementAccess,
} from '@/lib/offer/replacementAccess'
import { GOOD_FOR_YOU, findBetter, searchFloor, type BetterProduct } from '@/lib/onboarding/alternative'

const DAY_MS = 24 * 60 * 60 * 1000
const NONE: BetterProduct[] = []

export interface Replacements {
  /**
   *   - `hidden` : rien à dire (pas encore vérifié, ou rien trouvé) ;
   *   - `keep`   : il lui va, on ne propose rien ;
   *   - `found`  : `list` et `access` disent quoi montrer ;
   *   - `nothing`: cherché, rien trouvé, et tout lui est ouvert : on le dit.
   */
  kind: 'hidden' | 'keep' | 'found' | 'nothing'
  list: BetterProduct[]
  access: ReplacementAccess | null
  /** Ouvre son remplaçant offert sur ce produit. */
  claim: () => Promise<void>
  claiming: boolean
}

export function useReplacements(p: {
  me: ProductForMe
  check: CheckState
  analysisId: string | undefined
  /** Date de l'analyse : avant la nouvelle règle, tout reste ouvert. */
  createdAt: string | null
}): Replacements {
  const { me, check, createdAt } = p
  const { user } = useAuth()
  const { profile, updateProfile } = useProfile()
  const rules = useOfferRules()
  const premium = useIsPremium()
  const queryClient = useQueryClient()
  const [claiming, setClaiming] = useState(false)

  const checked = check.status === 'ready' ? (check.compatibility?.score ?? null) : null
  const mine = checked ?? me.score
  const open = premium || madeBefore(profile?.preferences, createdAt)
  // Pas encore vérifié, et elle peut le faire : une chose à la fois, d'abord son score.
  const said = check.status === 'ready' || check.status === 'locked' || check.status === 'consent' || (open && check.status !== 'loading')
  const wanted = mine !== null && mine < GOOD_FOR_YOU
  const floor = searchFloor(mine ?? 0)

  const code = accessCode(me.draft.scanned?.ean, p.analysisId ?? '')
  // Ses réponses seulement : la photo et le rayon arrivent après, ils ne relancent rien.
  const answers = { ...me.draft, scanned: null }
  const { data } = useQuery({
    queryKey: ['better', code, floor, answers],
    enabled: Boolean(profile) && wanted && (said || premium),
    staleTime: DAY_MS,
    queryFn: async () => {
      const found = await findBetter(me.draft, floor)
      // Réseau coupé : ce n'est pas « rien trouvé », on redemandera.
      if (found.looked === 0) throw new Error('better_not_read')
      return found.list
    },
  })
  const list = data ?? NONE

  const local = localAccess({
    premium: false,
    offered: rules.replacements,
    opened: openedReplacements(profile?.preferences),
    ean: code,
  })
  const userId = user?.id ?? null
  const { data: asked } = useQuery({
    queryKey: ['replacement-access', userId, code],
    enabled: Boolean(user) && !open && said && list.length > 0,
    queryFn: async () => (await askAccess(code, false)) ?? local,
  })
  const access = open ? 'all' : (asked ?? null)

  const claim = useCallback(async () => {
    setClaiming(true)
    const next = (await askAccess(code, true)) ?? (local === 'free' ? 'one' : local)
    // La mémoire du profil d'abord : elle décide quand le serveur ne répond pas.
    if (next === 'one') {
      void updateProfile({ replacements: withOpened(openedReplacements(profile?.preferences), code) }).catch(() => {})
    }
    queryClient.setQueryData(['replacement-access', userId, code], next)
    // Les autres fiches gardaient « tu en as 1 offert ».
    void queryClient.invalidateQueries({
      predicate: (q) => q.queryKey[0] === 'replacement-access' && q.queryKey[2] !== code,
    })
    setClaiming(false)
  }, [code, local, userId, profile?.preferences, updateProfile, queryClient])

  const kind = !said
    ? 'hidden'
    : !wanted
      ? checked !== null
        ? 'keep'
        : 'hidden'
      : list.length > 0
        ? access
          ? 'found'
          : 'hidden'
        : open && data
          ? 'nothing'
          : 'hidden'
  return { kind, list, access, claim, claiming }
}
