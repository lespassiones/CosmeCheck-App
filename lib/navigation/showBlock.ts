/**
 * De combien défiler pour montrer un bloc en entier. 0 : il l'est déjà. Plus haut que
 * l'écran : on montre son début. Pur, essayé dans `lib/__tests__/showBlock.test.ts`.
 */
const AIR = 12

export function scrollToShow(p: { view: number; start: number; height: number }): number {
  if (p.view <= 0 || p.height <= 0) return 0
  return Math.max(0, Math.min(p.start - AIR, p.start + p.height + AIR - p.view))
}
