/**
 * La page d'un produit de sa routine : que dire de son remplacement ?
 *
 * Le choix du produit est celui de « Tes remplacements » (`lib/offer/swapList.ts`). Fermée,
 * l'alternative perd ici son nom, sa marque et son code : l'écran ne peut pas les montrer,
 * même par erreur. Pur, essayé dans `lib/__tests__/routineItemSwap.test.ts`.
 */
import type { BandTone } from '@/lib/analysis/band'
import { canonicalCode } from '@/lib/history/codes'
import { noteOf } from '@/lib/offer/betterRow'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { swapRows, type SwapAsk } from '@/lib/offer/swapList'
import type { BetterProduct } from '@/lib/onboarding/alternative'
import type { SkinConcern } from '@/lib/skin/profile'

/** Ce qui se voit d'une alternative, ouverte ou fermée. */
export interface SwapFace {
  imageUrl: string | null
  score: number
  note: number
  band: readonly BandTone[] | null
  /** Ses soucis pour lesquels sa liste a un ingrédient connu. */
  helps: readonly SkinConcern[]
}

export type ItemSwap =
  /** Rien à en dire : pas de note, ou bon mais pas encore vérifié. */
  | { kind: 'silent' }
  | { kind: 'keep' }
  | { kind: 'loading' }
  /** `note` : sa note au catalogue, sur 20. `offered` : c'est l'alternative offerte à ce compte. */
  | { kind: 'open'; face: SwapFace; note: number | null; offered: boolean; product: BetterProduct }
  | { kind: 'closed'; face: SwapFace; note: number | null }
  | { kind: 'none' | 'shelf' | 'already' | 'unread' }

const codeOf = (ean: string): string => canonicalCode(ean) ?? ean

export function itemSwap(p: {
  /** Son score sur ce produit. `null` : produit sans note. */
  ask: Omit<SwapAsk, 'score'> & { score: number | null }
  /** Vérifié pour elle, ou sans ses réponses : on peut dire qu'il est bon. */
  sure: boolean
  /** Les codes des produits de sa routine. */
  inRoutine: ReadonlySet<string>
}): ItemSwap {
  const { score, search, access, given } = p.ask
  if (score === null) return { kind: 'silent' }
  if (score >= GOOD_FOR_YOU) return { kind: p.sure ? 'keep' : 'silent' }

  // Un produit qu'elle a déjà dans sa routine n'en remplace pas un autre. Celui qu'elle a déjà
  // vu en entier, lui, ne change pas : en filtrer un en ouvrirait un deuxième.
  const mine = access === 'one' ? null : p.inRoutine
  const ask: SwapAsk = {
    ...p.ask,
    score,
    given: access === 'one' ? given : null,
    search: search.kind === 'read' && mine ? { ...search, list: search.list.filter((b) => !mine.has(codeOf(b.ean))) } : search,
  }
  const [{ best, state }] = swapRows([ask])
  if (state === 'waiting') return { kind: 'loading' }
  if (best) {
    const face = { imageUrl: best.imageUrl, score: best.score, note: noteOf(best), band: best.band ?? null, helps: best.helps ?? [] }
    const note = best.note ?? null
    return state === 'open' ? { kind: 'open', face, note, offered: access === 'one', product: best } : { kind: 'closed', face, note }
  }
  if (state === 'unread' || state === 'shelf') return { kind: state }
  const [all] = swapRows([{ ...ask, search }])
  return { kind: all.best ? 'already' : 'none' }
}
