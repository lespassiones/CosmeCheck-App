/** Ce qu'un lecteur d'écran dit d'une coche ou d'une colonne. Rien de tout ça ne s'affiche. Pur. */
import type { GoalMine, GoalTile } from '@/lib/goals/contract'
import { GOALS } from '@/lib/goals/words'
import type { Level } from '@/lib/goals/proof'
import { scoreText } from '@/lib/offer/words'

export const saidLevel = (level: Level | undefined): string =>
  level === 2 ? 'deux coches' : level === 1 ? 'une coche' : 'rien de connu'
export const saidYes = (yes: boolean): string => (yes ? 'oui' : 'non')

/** Fermé : sa sorte et son %, jamais son nom. */
export const saidTile = (t: GoalTile): string =>
  [t.kind, t.closed ? null : t.brand, t.closed ? null : t.name, scoreText(t.score, true)].filter(Boolean).join(', ')
export const saidMine = (m: GoalMine): string =>
  [GOALS.mine, m.brand, m.name, scoreText(m.score, true)].filter(Boolean).join(', ')
