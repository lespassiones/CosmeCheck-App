/**
 * Ce que « Voir par quoi les remplacer » ouvre : la fiche du moins bon de ses produits qui a
 * VRAIMENT un remplaçant. Le moins bon de tous n'en a pas toujours (un produit sur cinq), et
 * le bouton n'ouvrait alors que « Je n'ai pas trouvé mieux ».
 *
 * Pur : la recherche est passée en paramètre (`hooks/useFirstSwap.ts`).
 */
import type { CheckedProduct } from '@/lib/offer/bilan'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'

/**
 *   - `found`   : sa fiche montre au moins un remplaçant ;
 *   - `none`    : tous ont été cherchés, aucun n'a mieux. On ne promet plus rien ;
 *   - `unknown` : réseau coupé, ou trop de produits : le moins bon, comme avant.
 */
export type FirstSwap = { kind: 'found'; analysisId: string } | { kind: 'none' } | { kind: 'unknown' }

/** Ce que dit une recherche : un remplaçant, aucun, ou pas pu lire. */
export type HasSwap = 'yes' | 'no' | 'unread'

/** Une dizaine de lectures du catalogue par produit : au-delà, on s'arrête. */
const MAX_SEARCHED = 4

/** Ses produits à remplacer, le moins bon d'abord. */
export const lowProducts = (checked: readonly CheckedProduct[]): CheckedProduct[] =>
  checked.filter((c) => c.analysisId && c.score < GOOD_FOR_YOU).sort((a, b) => a.score - b.score)

export async function findFirstSwap(
  checked: readonly CheckedProduct[],
  search: (product: CheckedProduct) => Promise<HasSwap>,
): Promise<FirstSwap> {
  const low = lowProducts(checked)
  let all = low.length > 0 && low.length <= MAX_SEARCHED
  // L'un après l'autre : on s'arrête au premier qui en a un.
  for (const product of low.slice(0, MAX_SEARCHED)) {
    const has = await search(product)
    if (has === 'yes') return { kind: 'found', analysisId: product.analysisId as string }
    if (has === 'unread') all = false
  }
  return { kind: all ? 'none' : 'unknown' }
}
