/** Les alternatives floutées : de vrais produits, leur vrai score, leur vrai nombre, et les mêmes après l'achat. */
import { STARS_BY_TONE } from '@/lib/analysis/qualityStars'
import { verdictToneFromScore } from '@/lib/essentiel/engine'
import { ROW_MAX, blurFor, noteOf, rowTiles, topScore, type RowProduct } from '@/lib/offer/betterRow'

const p = (ean: string, score: number): RowProduct => ({ ean, score, imageUrl: 'https://exemple.test/a.jpg' })

describe('rowTiles', () => {
  it('quatre ou moins : tous, du mieux noté au moins bien', () => {
    const { shown, more } = rowTiles([p('1', 88), p('2', 96), p('3', 90)])
    expect(shown.map((x) => x.score)).toEqual([96, 90, 88])
    expect(more).toBe(0)
    expect(rowTiles([1, 2, 3, 4].map((n) => p(String(n), 80 + n))).shown).toHaveLength(ROW_MAX)
  })

  it('plus de quatre : trois et le reste compté, jamais un de trop', () => {
    const { shown, more } = rowTiles(Array.from({ length: 10 }, (_, i) => p(String(i), 99 - i)))
    expect(shown).toHaveLength(3)
    expect(more).toBe(7)
  })

  it('les premiers de la liste (marque connue d’abord), et toujours le plus haut score', () => {
    const list = [p('a', 90), p('b', 92), p('c', 87), p('d', 86), p('e', 100)]
    const { shown, more } = rowTiles(list)
    expect(shown.map((x) => x.ean)).toEqual(['e', 'b', 'a'])
    expect(more).toBe(2)
    expect(topScore(list)).toBe(100)
  })

  it('le plus haut score y est déjà : rien ne bouge', () => {
    expect(rowTiles([p('a', 90), p('b', 100), p('c', 87), p('d', 86), p('e', 100)]).shown.map((x) => x.ean)).toEqual(['b', 'a', 'c'])
  })

  it('aucun autre : rien', () => {
    expect(rowTiles([])).toEqual({ shown: [], more: 0 })
  })
})

describe('ses étoiles : celles de sa fiche', () => {
  const stars = (p: { score: number; note?: number | null }) => STARS_BY_TONE[verdictToneFromScore(noteOf(p))]

  it('comptées sur sa note exacte : 16,76 en fait 4, pas les 5 de « 17 sur 20 »', () => {
    expect(stars({ score: 84, note: 16.76 })).toBe(4)
    expect(stars({ score: 85, note: 16.99 })).toBe(4)
    expect(stars({ score: 85, note: 17 })).toBe(5)
    expect(stars({ score: 100, note: 20 })).toBe(5)
    expect(stars({ score: 70, note: 14 })).toBe(4)
    expect(stars({ score: 64, note: 12.8 })).toBe(3)
  })

  it('sans note au catalogue : son score, sans l’arrondir non plus', () => {
    expect(stars({ score: 84 })).toBe(4)
    expect(stars({ score: 85, note: null })).toBe(5)
  })
})

describe('le flou', () => {
  it('suit la largeur de la case : aussi fort sur un petit téléphone que sur un grand', () => {
    expect(blurFor('android', 76, 2)).toBeLessThan(blurFor('android', 76, 3))
    expect(blurFor('ios', 76, 2)).toBeLessThan(blurFor('ios', 76, 3))
  })
  it('n’est jamais nul, et reste dans ce qu’Android sait faire (25 au plus)', () => {
    for (const size of [1, 40, 76, 400]) {
      for (const density of [1, 2, 3.5]) {
        const r = blurFor('android', size, density)
        expect(r).toBeGreaterThanOrEqual(1)
        expect(r).toBeLessThanOrEqual(25)
        expect(blurFor('ios', size, density)).toBeGreaterThanOrEqual(1)
      }
    }
  })
})
