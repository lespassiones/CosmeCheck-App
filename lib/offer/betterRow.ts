/**
 * Les vignettes des remplaçants encore fermés (01/01/2027). Pur, testé dans
 * `lib/__tests__/betterRow.test.ts`.
 *
 * Quatre vrais produits et « +6 », ou les cinq : le nombre est toujours le vrai. Le plus
 * haut score est toujours là, c'est celui qu'on annonce ; ensuite une photo nette passe
 * avant une photo prise à la main. Les scores se lisent du plus haut au plus bas.
 */
import { hasCleanPhoto } from '@/lib/catalog/photo'

export interface RowProduct {
  ean: string
  imageUrl: string | null
  score: number
}

/** Ce qui tient sur la ligne d'un petit écran sans se lire à la loupe. */
export const ROW_MAX = 5

export function rowTiles(products: readonly RowProduct[], max = ROW_MAX): { shown: RowProduct[]; more: number } {
  const room = products.length <= max ? max : max - 1
  const top = products.reduce<RowProduct | null>((best, p) => (best && best.score >= p.score ? best : p), null)
  const quality = (p: RowProduct) => (p === top ? 3 : hasCleanPhoto(p.imageUrl) ? 2 : p.imageUrl ? 1 : 0)
  const shown = products
    .map((p, i) => ({ p, i }))
    .sort((a, b) => quality(b.p) - quality(a.p) || a.i - b.i)
    .slice(0, room)
    .sort((a, b) => b.p.score - a.p.score || a.i - b.i)
    .map(({ p }) => p)
  return { shown, more: products.length - shown.length }
}

/** Le plus haut score d'une liste : le seul qu'on a le droit d'annoncer. */
export const topScore = (products: readonly { score: number }[]): number => Math.max(...products.map((p) => p.score))

/** Les premières lignes d'une liste ouverte, dans son ordre : le plus haut score, celui du titre, y est toujours. */
export function firstLines<T extends { score: number }>(products: readonly T[], count: number): T[] {
  const shown = products.slice(0, count)
  const top = products.find((p) => p.score === topScore(products))
  return !top || shown.some((p) => p.score === top.score) ? shown : [...shown.slice(0, count - 1), top]
}
