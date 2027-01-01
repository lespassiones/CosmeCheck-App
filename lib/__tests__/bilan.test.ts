/** Le bilan : de vrais comptes, un produit une seule fois. */
import { EMPTY_BILAN, buildBilan, type CheckedProduct } from '@/lib/offer/bilan'

const p = (key: string, score: number): CheckedProduct => ({ key, brand: 'Marque', name: `Produit ${key}`, imageUrl: null, score })

describe('bilan', () => {
  it('garde dès 70, remplace en dessous', () => {
    const b = buildBilan([p('a', 84), p('b', 70), p('c', 69), p('d', 12)], 5)
    expect([b.keep, b.replace, b.total, b.left]).toEqual([2, 2, 5, 1])
  })

  it('à garder commence à 70, jamais moins (Brian, 01/01/2027)', () => {
    for (const score of [0, 39, 50, 60, 69]) {
      expect([score, buildBilan([p('a', score)], null)]).toMatchObject([score, { keep: 0, replace: 1 }])
    }
    for (const score of [70, 71, 100]) {
      expect([score, buildBilan([p('a', score)], null)]).toMatchObject([score, { keep: 1, replace: 0 }])
    }
  })

  it('un produit vérifié deux fois compte une fois, à sa dernière réponse', () => {
    const b = buildBilan([p('a', 84), p('a', 20), p('b', 30)], 8)
    expect(b.checked.map((x) => x.score)).toEqual([84, 30])
    expect(b.left).toBe(6)
  })

  it('« Plus de 10 » est un minimum', () => {
    const b = buildBilan([p('a', 84)], 12)
    expect([b.total, b.left, b.atLeast]).toEqual([11, 10, true])
  })

  it("sans réponse sur ses produits, on ne dit pas ce qu'il reste", () => {
    for (const perDay of [null, undefined, 0]) {
      const b = buildBilan([p('a', 84)], perDay)
      expect([b.total, b.left]).toEqual([null, null])
    }
    expect(buildBilan([], null)).toEqual(EMPTY_BILAN)
  })

  it('plus de produits vérifiés que dits : il ne reste rien', () => {
    expect(buildBilan([p('a', 1), p('b', 2), p('c', 3)], 2).left).toBe(0)
  })
})
