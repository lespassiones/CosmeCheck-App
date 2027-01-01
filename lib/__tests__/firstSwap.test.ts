/** « Voir par quoi les remplacer » : le moins bon qui a vraiment un remplaçant. */
import type { CheckedProduct } from '@/lib/offer/bilan'
import { findFirstSwap, type HasSwap } from '@/lib/offer/firstSwap'

const product = (score: number): CheckedProduct => ({
  key: `p${score}`, brand: null, name: `p${score}`, imageUrl: null, score, analysisId: `a${score}`,
})
/** Ce que dit la recherche pour chaque score ; on garde l'ordre des demandes. */
const run = async (scores: number[], answers: Record<number, HasSwap>) => {
  const asked: number[] = []
  const swap = await findFirstSwap(scores.map(product), async (p) => {
    asked.push(p.score)
    return answers[p.score] ?? 'no'
  })
  return { swap, asked }
}

describe('le premier vrai remplaçant', () => {
  it('le moins bon n en a pas : le suivant qui en a un', async () => {
    const { swap, asked } = await run([39, 0, 60], { 39: 'yes', 60: 'yes' })
    expect(swap).toEqual({ kind: 'found', analysisId: 'a39' })
    expect(asked).toEqual([0, 39])
  })
  it('à garder : jamais cherché', async () => {
    expect((await run([70, 84, 69], { 69: 'yes' })).asked).toEqual([69])
  })
  it('tous cherchés, rien nulle part : on ne promet plus rien', async () => {
    expect((await run([0, 39], {})).swap).toEqual({ kind: 'none' })
  })
  it('réseau coupé, ou trop de produits : on ne sait pas', async () => {
    expect((await run([0, 39], { 0: 'unread' })).swap).toEqual({ kind: 'unknown' })
    const many = await run([0, 5, 10, 20, 30, 40], {})
    expect(many.swap).toEqual({ kind: 'unknown' })
    expect(many.asked).toEqual([0, 5, 10, 20])
    expect((await run([84], {})).swap).toEqual({ kind: 'unknown' })
  })
})
