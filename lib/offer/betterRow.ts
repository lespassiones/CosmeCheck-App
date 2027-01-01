/**
 * Les alternatives qu'on montre d'abord (01/01/2027). Pur, testé dans
 * `lib/__tests__/betterRow.test.ts`.
 *
 * Une seule sélection, fermée ou ouverte : les vignettes floutées sont EXACTEMENT les
 * produits qui s'ouvrent après l'achat, dans le même ordre. Ce sont les premiers de la
 * liste (marque connue, photo nette), avec toujours le plus haut score.
 */
export interface RowProduct {
  ean: string
  imageUrl: string | null
  /** Sur 100. */
  score: number
  /** Sa note au catalogue, sur 20. */
  note?: number | null
  /** Ce que c'est, quand ce n'est pas le même objet que le sien : se lit même flouté. */
  instead?: string
}

/** La note qui donne ses étoiles : celle de sa fiche, telle quelle. */
export const noteOf = (p: Pick<RowProduct, 'score' | 'note'>): number => p.note ?? p.score / 5

/** Trois produits et « +6 », ou les quatre : assez grands pour deviner un flacon, et le nombre est le vrai. */
export const ROW_MAX = 4

/**
 * Le flou, en part de la largeur de la case : on voit une forme et ses couleurs, on ne lit
 * aucune marque (réglé sur 24 vraies photos du catalogue). L'iPhone réduit d'abord la photo
 * pour qu'elle tienne entière dans la case : le même flou s'y voit davantage.
 */
const BLUR = { android: 0.07, ios: 0.05 }

/**
 * Le `blurRadius` d'expo-image qui donne ce flou. Android floute une image quatre fois plus
 * petite, l'iPhone floute celle qu'il a décodée : ce n'est pas le même nombre.
 */
export function blurFor(os: string, size: number, density: number): number {
  if (os !== 'android') return Math.max(1, Math.round(size * density * BLUR.ios * 2))
  return Math.min(25, Math.max(1, Math.round((size * density * BLUR.android / 4 - 0.6) / 0.4)))
}

/** Le plus haut score d'une liste : le seul qu'on a le droit d'annoncer. */
export const topScore = (products: readonly { score: number }[]): number => Math.max(...products.map((p) => p.score))

/** Un format à lire sous la photo demande de la place : trois cases au lieu de quatre. */
export function rowTiles<T extends { score: number; instead?: string }>(products: readonly T[], max = products.some((p) => p.instead) ? ROW_MAX - 1 : ROW_MAX): { shown: T[]; more: number } {
  const room = products.length <= max ? max : max - 1
  const first = products.slice(0, room)
  const top = products.find((p) => p.score === topScore(products))
  const shown = !top || first.some((p) => p.score === top.score) ? first : [...first.slice(0, room - 1), top]
  return { shown: [...shown].sort((a, b) => b.score - a.score), more: products.length - shown.length }
}
