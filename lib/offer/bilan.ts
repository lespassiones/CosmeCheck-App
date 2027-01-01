/**
 * Le bilan : ce qu'elle a déjà vérifié pour elle, et ce qu'il lui reste.
 *
 * C'est l'argument de l'offre, avant tout prix : « 3 produits vérifiés : 1 à
 * garder, 2 à remplacer. Il t'en reste 2. » Chaque nombre est un vrai compte.
 *
 * Pur. Les produits viennent de ses analyses (`hooks/useBilan`) ou, avant le
 * compte, de ses réponses du parcours.
 */
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'

export interface CheckedProduct {
  /** Code-barres, ou l'analyse quand il n'y en a pas : un produit compte une fois. */
  key: string
  brand: string | null
  name: string
  imageUrl: string | null
  /** Score « pour toi », 0 à 100. */
  score: number
  /** Son analyse, pour rouvrir sa fiche. Absente : vérifié dans le parcours seulement. */
  analysisId?: string
}

export interface Bilan {
  /** Un par produit, le plus récent d'abord. */
  checked: CheckedProduct[]
  keep: number
  replace: number
  /** Produits qu'elle dit utiliser par jour. `null` : pas dit. */
  total: number | null
  /** Produits qu'il lui reste à vérifier. `null` : on ne sait pas. */
  left: number | null
  /** « Plus de 10 produits » : `total` et `left` sont des minimums. */
  atLeast: boolean
}

/** Au-delà, la réponse est « Plus de 10 » : on ne connaît que le minimum. */
const MANY = 10

export const EMPTY_BILAN: Bilan = { checked: [], keep: 0, replace: 0, total: null, left: null, atLeast: false }

/** Un par produit, le premier donné. */
export function oncePerProduct(products: readonly CheckedProduct[]): CheckedProduct[] {
  const byKey = new Map<string, CheckedProduct>()
  for (const p of products) if (!byKey.has(p.key)) byKey.set(p.key, p)
  return [...byKey.values()]
}

export function buildBilan(
  products: readonly CheckedProduct[],
  perDay: number | null | undefined,
  /** Remplacés dans sa routine : elle ne les utilise plus (`lib/offer/replaced.ts`). */
  replaced: readonly string[] = [],
): Bilan {
  const all = oncePerProduct(products)
  const checked = all.filter((p) => !replaced.includes(p.key))
  const keep = checked.filter((p) => p.score >= GOOD_FOR_YOU).length
  const atLeast = Boolean(perDay && perDay > MANY)
  const total = perDay && perDay > 0 ? (atLeast ? MANY + 1 : perDay) : null
  return {
    checked,
    keep,
    replace: checked.length - keep,
    total,
    // Tout était vérifié : en remplacer un ne redemande pas de scanner.
    left: total === null ? null : all.length >= total ? 0 : total - checked.length,
    atLeast,
  }
}
