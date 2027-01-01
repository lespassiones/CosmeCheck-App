/**
 * Les quatre couleurs d'un ingrédient et leurs mots, les mêmes partout : sous la bande,
 * dans les filtres de la liste, dans l'explication de la note.
 */
import { colors } from '@/constants/colors'
import type { ColorRating } from '@/lib/analysis/types'

export type Shade = ColorRating | 'unknown'

/** Du meilleur au pire, puis ceux qu'on n'a pas reconnus. */
export const SHADES: readonly Shade[] = ['vert', 'jaune', 'orange', 'rouge', 'unknown']

/** Le nom d'un filtre. */
export const SHADE_NAMES: Record<Shade, string> = {
  vert: 'Rien à signaler',
  jaune: 'À surveiller',
  orange: 'Synthèse',
  rouge: 'Controversé',
  unknown: 'Non reconnus',
}

/** Après un nombre : « 18 rien à signaler », « 2 controversés ». */
export function shadeCount(shade: Shade, n: number): string {
  const plural = n > 1 ? 's' : ''
  switch (shade) {
    case 'vert':
      return 'rien à signaler'
    case 'jaune':
      return 'à surveiller'
    case 'orange':
      return 'de synthèse'
    case 'rouge':
      return `controversé${plural}`
    case 'unknown':
      return `non reconnu${plural}`
  }
}

/** Le trait d'un ingrédient, à la même couleur que dans la bande. */
export const traitColor = (shade: Shade | null): string =>
  shade === null || shade === 'unknown' ? colors.halfDonut.empty : colors.halfDonut[shade]
