/**
 * Les alternatives d'un produit : de vrais produits du catalogue, cherchés et notés comme
 * dans le parcours (`findBetter`), et ce qu'elle a le droit d'en voir.
 *
 * C'est ce que vend Premium (`OFFRE.md`, partie 2). Gratuit : elle sait combien il y en a
 * et leurs scores, un seul lui est offert, en entier. Premium, et tout ce qu'elle avait
 * analysé avant cette règle : tout est ouvert.
 *
 * Chaque fiche a les siennes, même quand le produit est bon ou pas encore vérifié : où
 * elles vont et ce qu'on cherche, c'est `lib/offer/sheetAlternatives.ts`. Ce qui est
 * annoncé est exactement ce qui s'ouvre : la même liste sert aux deux.
 */
import { useCallback, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { useAlternativeTitle } from '@/hooks/useAlternativeTitle'
import { useAnswers } from '@/hooks/useAnswers'
import { useAuth } from '@/hooks/useAuth'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useMyScores } from '@/hooks/useMyScores'
import { useOfferRules } from '@/hooks/useOfferRules'
import type { CheckState } from '@/hooks/usePersonalCheck'
import type { ProductForMe } from '@/hooks/useProductForMe'
import { useProfile } from '@/hooks/useProfile'
import { useTakeReplacement } from '@/hooks/useTakeReplacement'
import type { EventProps } from '@/lib/analytics/events'
import { hasShades, isOtherFormat } from '@/lib/catalog/nextShelf'
import { aisleSaid } from '@/lib/catalog/shelfSaid'
import { askAccess } from '@/lib/offer/askAccess'
import {
  accessCode,
  givenFirst,
  givenReplacement,
  localAccess,
  madeBefore,
  openedReplacements,
  type ReplacementAccess,
} from '@/lib/offer/replacementAccess'
import { withChecked } from '@/lib/offer/checkedScores'
import { lastWord, type LastWord } from '@/lib/offer/lastWord'
import { alternativesPlan, type AlternativesPlan } from '@/lib/offer/sheetAlternatives'
import type { TitleNo } from '@/lib/offer/titleTurn'
import { findBetter, searchFloor, sortedForHer, wantedScore, type BetterProduct } from '@/lib/onboarding/alternative'

const DAY_MS = 24 * 60 * 60 * 1000
const NONE: BetterProduct[] = []
type Via = EventProps<'alternative_shown'>['via']

export interface Replacements {
  /** Où elles vont, et ce qu'on cherche. `null` : sa réponse arrive, on attend son score. */
  plan: AlternativesPlan | null
  /**
   *   - `hidden`  : rien à placer encore ;
   *   - `loading` : on cherche ;
   *   - `found`   : `list` et `access` disent quoi montrer ;
   *   - `nothing` : cherché, rien trouvé. On le dit ;
   *   - `unread`  : réseau coupé. `retry` recommence.
   */
  kind: 'hidden' | 'loading' | 'found' | 'nothing' | 'unread'
  list: BetterProduct[]
  /** Chacun est mieux noté que le sien (`BetterSearch`). */
  higher: boolean
  /** Le premier vient d'un rayon voisin : ce que c'est, pour le titre. Un simple autre format n'y est pas. */
  instead: string | null
  /** On y choisit sa teinte. */
  shades: boolean
  /** Rien trouvé : la vraie raison, et le rayon où l'on a cherché. */
  last: LastWord | null
  shelf: string | null
  /** Par quelle marche la première est arrivée : pour la mesure. */
  via: Via
  access: ReplacementAccess | null
  /** Le titre de ce produit, tant que rien n'est vérifié (`lib/offer/titleTurn.ts`). */
  title: TitleNo
  retry: () => void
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
  const { profile } = useProfile()
  const { ready } = useAnswers()
  const checked = useMyScores()
  const rules = useOfferRules()
  const premium = useIsPremium()
  const take = useTakeReplacement()
  const [claiming, setClaiming] = useState(false)

  const open = premium || madeBefore(profile?.preferences, createdAt)
  const note = me.draft.scanned?.score ?? null
  const mine = me.personal ? me.score : null
  const known = {
    status: check.status,
    checked: check.status === 'ready' ? (check.compatibility?.score ?? null) : null,
    mine,
    note,
    open,
  }
  const plan = alternativesPlan(known)
  // Premium : sa réponse part toute seule. On cherche pendant ce temps, sans rien montrer.
  const sought = plan ?? (premium && mine !== null ? alternativesPlan({ ...known, checked: mine }) : null)
  const aim = sought?.aim ?? 'rated'
  const floor = aim === 'better' ? searchFloor(known.checked ?? mine ?? 0) : aim === 'rated' ? Math.round((note ?? 0) * 5) : 0

  const code = accessCode(me.draft.scanned?.ean, p.analysisId ?? '')
  // Ses réponses seulement : la photo et le rayon arrivent après, ils ne relancent rien.
  const answers = { ...me.draft, scanned: null }
  const own = me.draft.scanned
  // Sa réponse à « C'est quoi ? » (`shelfSaid`) : elle relance la recherche.
  const said = own?.shelf && own.shelf === own.category && !own.guessed ? own.shelf : null
  // Sans code-barres, le catalogue ne dira rien : seul ce rayon compte.
  const filed = said ?? (own?.ean ? null : (own?.category ?? null))
  const { data: read, fetchStatus, refetch } = useQuery({
    queryKey: ['better', code, aim, floor, answers, filed],
    enabled: ready && sought !== null,
    staleTime: DAY_MS,
    queryFn: async () => {
      const found = await findBetter(me.draft, floor, aim)
      // Réseau coupé : ce n'est pas « rien trouvé », on redemandera.
      if (found.why === 'network') throw new Error('better_not_read')
      return found
    },
  })
  // Rien n'est vérifié pour elle (`rated`) : les notes des produits, pas ses scores.
  const data = useMemo(
    () => (read && aim !== 'rated' ? { ...read, list: withChecked(read.list, checked, wantedScore(aim, floor)) } : read),
    [read, checked, aim, floor],
  )
  const some = plan !== null && (data?.list.length ?? 0) > 0

  const local = localAccess({
    premium: false,
    offered: rules.replacements,
    opened: openedReplacements(profile?.preferences),
    ean: code,
  })
  const userId = user?.id ?? null
  const { data: asked } = useQuery({
    queryKey: ['replacement-access', userId, code],
    enabled: Boolean(user) && !open && some,
    queryFn: async () => (await askAccess(code, false)) ?? local,
  })
  const access = open ? 'all' : (asked ?? null)

  // Celui qu'elle a déjà vu en entier reste devant.
  const given = access === 'one' ? givenReplacement(profile?.preferences, code) : null
  const list = useMemo(() => (data ? givenFirst(data.list, given) : NONE), [data, given])

  const first = list[0]?.ean
  const claim = useCallback(async () => {
    setClaiming(true)
    await take({ code, local, given: first ?? null })
    setClaiming(false)
  }, [code, first, local, take])

  const found = some && access !== null
  const unchecked = plan?.aim === 'rated'
  const higher = data?.higher ?? false
  const top = list[0]
  const instead = top?.instead && !isOtherFormat(top.instead) ? top.instead : null
  // « Essaie plutôt… » prend la place du titre : aucun des cinq n'est usé pour rien.
  const title = useAlternativeTitle({ code, sorted: me.personal && sortedForHer(me.draft), higher, shown: found && unchecked && !instead })
  const shelf = data?.shelf ?? (own ? aisleSaid({ category: own.category ?? null }, own.name) : null)

  const kind = !plan
    ? 'hidden'
    : data
      ? data.list.length === 0
        ? 'nothing'
        : found && (title || instead || !unchecked)
          ? 'found'
          : 'loading'
      : // Ni réponse, ni recherche en cours : elle a échoué, ou attend le réseau.
        ready && fetchStatus !== 'fetching'
        ? 'unread'
        : 'loading'

  return {
    plan,
    kind,
    list,
    higher,
    instead,
    shades: hasShades(shelf),
    last:
      data && data.list.length === 0
        ? lastWord({
            name: own?.name ?? null,
            category: shelf,
            note,
            mine: aim === 'rated' ? null : (known.checked ?? mine),
            avoidsPerfume: me.draft.restrictions.includes('parfum'),
            noShelf: data.why === 'shelf' && !said,
          })
        : null,
    shelf,
    via: top?.instead ? (instead ? 'next' : 'format') : top?.less ? 'simpler' : (data?.reach ?? 'known'),
    access,
    title: title ?? 2,
    retry: () => void refetch(),
    claim,
    claiming,
  }
}
