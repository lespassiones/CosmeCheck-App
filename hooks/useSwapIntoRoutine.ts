/**
 * Mettre le remplaçant dans sa routine, à la place de l'ancien. La ligne de la routine reste
 * la même (moment, fréquence, place) : seul le produit change, et « Annuler » remet l'ancien.
 *
 * Aucune vérification n'est lancée : le produit entre dans la routine comme s'il venait
 * d'être ajouté à la main.
 */
import { useRef, useState } from 'react'

import { showToast } from '@/components/shared/Toast'
import { useAuth } from '@/hooks/useAuth'
import { useKeepFavorite } from '@/hooks/useKeepFavorite'
import { useRoutine, type RoutineItem } from '@/hooks/useRoutine'
import { myAnalysisOf } from '@/lib/analysis/myAnalysis'
import { phCapture } from '@/lib/analytics/posthog'
import { canonicalCode } from '@/lib/history/codes'
import type { SwapLine } from '@/hooks/useSwapList'
import type { SwapRow } from '@/lib/offer/swapList'
import { SWAPS } from '@/lib/offer/words'
import { asCatalogProduct } from '@/lib/onboarding/alternative'

/** `in` : il y est. `undo` : on vient de l'y mettre ici, on peut revenir en arrière. */
export interface SwapPlace {
  state: 'can' | 'busy' | 'in'
  undo: boolean
}

const sameCode = (a: string | null | undefined, b: string | null | undefined): boolean =>
  Boolean(a && b) && (canonicalCode(a) ?? a) === (canonicalCode(b) ?? b)

export function useSwapIntoRoutine() {
  const { user } = useAuth()
  const { items, replaceInRoutine } = useRoutine()
  const { ensureAnalysisId } = useKeepFavorite()
  const [busy, setBusy] = useState<string | null>(null)
  const [done, setDone] = useState<Record<string, { itemId: string; before: string }>>({})
  const running = useRef(false)

  const itemOf = ({ product, mine }: SwapLine): RoutineItem | undefined =>
    items.find((it) => it.analysis_id === product.analysisId) ??
    items.find((it) => sameCode(it.analysis?.ean, mine.product?.ean))

  /** `null` : rien à proposer, l'ancien n'est pas dans sa routine ou le nouveau est fermé. */
  const placeOf = (row: SwapRow<SwapLine>): SwapPlace | null => {
    const { best, state, ask } = row
    if (!best || state !== 'open') return null
    const key = ask.product.key
    if (busy === key) return { state: 'busy', undo: false }
    if (done[key]) return { state: 'in', undo: true }
    if (items.some((it) => sameCode(it.analysis?.ean, best.ean))) return { state: 'in', undo: false }
    return itemOf(ask) ? { state: 'can', undo: false } : null
  }

  /** Un changement à la fois : deux touchers de suite n'en font qu'un. */
  const run = async (key: string, job: () => Promise<void>) => {
    if (running.current) return
    running.current = true
    setBusy(key)
    try {
      await job()
    } catch {
      showToast(SWAPS.routine.failed, 'error')
    } finally {
      running.current = false
      setBusy(null)
    }
  }

  const put = (row: SwapRow<SwapLine>) =>
    run(row.ask.product.key, async () => {
      const { best, ask } = row
      const item = itemOf(ask)
      if (!best || !item || !user) return
      const id = (await myAnalysisOf(user.id, best.ean).catch(() => null)) ?? (await ensureAnalysisId(asCatalogProduct(best)))
      if (!id) throw new Error('swap_not_ready')
      await replaceInRoutine(item.id, id)
      setDone((d) => ({ ...d, [ask.product.key]: { itemId: item.id, before: item.analysis_id } }))
      phCapture('routine_item_replaced', { undone: false })
    })

  const undo = (row: SwapRow<SwapLine>) =>
    run(row.ask.product.key, async () => {
      const { key } = row.ask.product
      const was = done[key]
      if (!was) return
      await replaceInRoutine(was.itemId, was.before)
      setDone(({ [key]: _, ...rest }) => rest)
      phCapture('routine_item_replaced', { undone: true })
    })

  return { placeOf, put, undo }
}
