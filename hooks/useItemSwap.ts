/**
 * Par quoi remplacer UN produit de sa routine. La même recherche que « Tes remplacements »
 * (`lib/offer/swapSource.ts`), avec les mêmes clés : ce qui a été cherché là-bas est déjà là.
 *
 * Cette page lit son droit de voir, elle ne le prend JAMAIS : l'alternative offerte par compte
 * n'est donnée que par la fiche et par « Tes remplacements ».
 */
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'

import { useAnswers } from '@/hooks/useAnswers'
import { useAuth } from '@/hooks/useAuth'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useMyScores } from '@/hooks/useMyScores'
import { useOfferRules } from '@/hooks/useOfferRules'
import type { ProductForMe } from '@/hooks/useProductForMe'
import { useProfile } from '@/hooks/useProfile'
import { askAccess } from '@/lib/offer/askAccess'
import { withChecked } from '@/lib/offer/checkedScores'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { draftFromProfile } from '@/lib/offer/profileDraft'
import { accessCode, givenReplacement, localAccess, madeBefore, openedReplacements } from '@/lib/offer/replacementAccess'
import { helpedConcern } from '@/lib/offer/sheetAlternatives'
import type { SwapSearch } from '@/lib/offer/swapList'
import { findSwaps } from '@/lib/offer/swapSource'
import { ROUTINE_ITEM } from '@/lib/offer/words'
import { searchFloor, wantedScore } from '@/lib/onboarding/alternative'
import type { ScannedProduct } from '@/lib/onboarding/draft'
import { itemSwap, type ItemSwap } from '@/lib/routine/itemSwap'

const DAY_MS = 24 * 60 * 60 * 1000
const NOBODY: ScannedProduct = { ean: null, brand: null, name: '', imageUrl: null, ingredientsText: '', score: null, scoreLabel: null }

export function useItemSwap(p: {
  analysisId: string
  createdAt: string | null
  product: ScannedProduct
  me: ProductForMe
  /** Le score de sa fiche, une fois vérifié. */
  checked: number | null
  /** Les codes des produits de sa routine. */
  inRoutine: ReadonlySet<string>
}): { swap: ItemSwap; ticks: string[]; retry: () => void } {
  const { analysisId, product, me, checked } = p
  const { user } = useAuth()
  const { profile } = useProfile()
  const { answers: read, ready, settled } = useAnswers()
  const premium = useIsPremium()
  const rules = useOfferRules()
  const known = useMyScores()
  const userId = user?.id ?? null
  const preferences = profile?.preferences

  const score = checked ?? me.score
  const low = score !== null && score < GOOD_FOR_YOU
  const code = accessCode(product.ean, analysisId)
  const answers = useMemo(() => ({ ...draftFromProfile(read, NOBODY), scanned: null }), [read])
  const found = useQuery({
    queryKey: ['swap-found', code, score ?? 0, answers],
    enabled: ready && low,
    staleTime: DAY_MS,
    // Son score vient d'être vérifié, un point plus loin : l'alternative reste à l'écran.
    placeholderData: (before) => before,
    queryFn: () => findSwaps(read, product, score ?? 0),
  })

  const open = premium || madeBefore(preferences, p.createdAt)
  const local = localAccess({ premium: false, offered: rules.replacements, opened: openedReplacements(preferences), ean: code })
  const asked = useQuery({
    queryKey: ['replacement-access', userId, code],
    enabled: Boolean(userId && profile) && !open && low,
    queryFn: async () => (await askAccess(code, false)) ?? local,
  })

  const least = wantedScore('better', searchFloor(score ?? 0))
  // Réseau coupé : ni « rien trouvé », ni une attente sans fin.
  const offline = !ready || found.fetchStatus === 'paused' || (found.isError && found.fetchStatus !== 'fetching')
  const search: SwapSearch = found.data
    ? { ...found.data, list: withChecked(found.data.list, known, least) }
    : { kind: offline ? 'unread' : 'loading' }

  const swap: ItemSwap = !ready && !settled ? { kind: 'loading' } : itemSwap({
    ask: {
      code,
      score,
      search,
      access: open ? 'all' : (asked.data ?? (asked.fetchStatus === 'paused' ? local : null)),
      given: givenReplacement(preferences, code),
    },
    sure: checked !== null || !me.personal,
    inRoutine: p.inRoutine,
  })
  const ticks = ROUTINE_ITEM.ticks({
    avoided: me.avoided,
    helps: 'face' in swap ? (helpedConcern([swap.face], me.draft.concerns, me.skin)?.concern ?? null) : null,
    skin: me.skin,
    personal: me.personal,
  })
  return { swap, ticks, retry: () => void found.refetch() }
}
