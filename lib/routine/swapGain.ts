/**
 * Ce qu'un remplacement change dans la note de sa routine, calculé par le vrai moteur : la
 * même moyenne que l'onglet, avec l'autre produit à la même fréquence.
 *
 * `null` quand elle ne monte pas d'au moins 0,1 : on ne promet pas une hausse qui ne se voit
 * pas. Pur, essayé dans `lib/__tests__/routineItemSwap.test.ts`.
 */
import { scoreOf, type Frequency, type RoutineProduct } from '@/lib/routine/engine'

const LEAST = 0.1

export function swapGain(p: {
  products: readonly Pick<RoutineProduct, 'id' | 'frequency' | 'score'>[]
  /** L'analyse du produit à remplacer, et la fréquence choisie à l'écran. */
  id: string
  frequency: Frequency
  /** La note de l'autre, sur 20. */
  note: number | null | undefined
}): { from: number; to: number } | null {
  const mine = p.products.find((x) => x.id === p.id)
  // Sans note, le moteur compterait 20 sur 20 : aucune comparaison n'est vraie.
  if (!mine || mine.score === null || typeof p.note !== 'number') return null
  const withNote = (score: number | null) =>
    scoreOf(p.products.map((x) => (x.id === p.id ? { frequency: p.frequency, score } : x)))
  const from = withNote(mine.score)
  const to = withNote(p.note)
  return to - from >= LEAST - 1e-9 ? { from, to } : null
}
