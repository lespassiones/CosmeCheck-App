/**
 * La largeur des cartes d'un carrousel qui va d'un bord à l'autre de l'écran : des cartes
 * entières, et toujours un bout de la suivante à droite, sur tous les téléphones. Grandes
 * polices : moins de cartes, plus larges, pour que les noms se lisent.
 *
 * Pur, essayé dans `lib/__tests__/carousel.test.ts`.
 */
/** Sous cette largeur, un nom de produit ne se lit plus. */
const CARD_MIN = 140
/** Ce qui dépasse de la carte suivante. */
const PEEK = 36

export function carouselCard(p: { screen: number; fontScale: number; count: number; /** Marge de la page. */ edge: number; gap: number }): number {
  const least = CARD_MIN * Math.max(1, p.fontScale)
  const room = p.screen - p.edge - PEEK
  const whole = Math.max(1, Math.floor(room / (least + p.gap)))
  // Tout tient : rien ne dépasse, elles se partagent la largeur de la page.
  if (p.count <= whole) return Math.floor((p.screen - 2 * p.edge - (p.count - 1) * p.gap) / p.count)
  return Math.floor((room - whole * p.gap) / whole)
}
