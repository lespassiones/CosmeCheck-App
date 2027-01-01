/** Les remplaçants encore fermés : vraies photos, vrais scores, vrai nombre. */
import { firstLines, rowTiles, topScore, type RowProduct } from '@/lib/offer/betterRow'

const clean = 'https://incibeauty.com/photos/products/large/a.jpg'
const hand = 'https://incibeauty.com/photos/a/b.jpg'
const p = (ean: string, score: number, imageUrl: string | null = hand): RowProduct => ({ ean, score, imageUrl })

describe('rowTiles', () => {
  it('cinq ou moins : tous, du mieux noté au moins bien', () => {
    const { shown, more } = rowTiles([p('1', 88), p('2', 96), p('3', 90)])
    expect(shown.map((x) => x.score)).toEqual([96, 90, 88])
    expect(more).toBe(0)
    expect(rowTiles([1, 2, 3, 4, 5].map((n) => p(String(n), 80 + n))).shown).toHaveLength(5)
  })

  it('plus de cinq : quatre et le reste compté, jamais un de trop', () => {
    const { shown, more } = rowTiles(Array.from({ length: 10 }, (_, i) => p(String(i), 99 - i)))
    expect(shown).toHaveLength(4)
    expect(more).toBe(6)
  })

  it('une photo nette passe devant, l’ordre des scores reste', () => {
    const list = [p('a', 99), p('b', 98, null), p('c', 90, clean), p('d', 97), p('e', 85, clean), p('f', 80, clean)]
    const { shown, more } = rowTiles(list)
    expect(shown.map((x) => x.ean)).toEqual(['a', 'c', 'e', 'f'])
    expect(more).toBe(2)
  })

  it('le plus haut score est toujours dans la rangée, même sans photo nette : c’est lui qu’on annonce', () => {
    const list = [p('a', 90, clean), p('b', 92, clean), p('c', 100, null), p('d', 87, clean), p('e', 86, clean), p('f', 85, clean)]
    const { shown } = rowTiles(list)
    expect(shown.map((x) => x.score)).toEqual([100, 92, 90, 87])
    expect(topScore(list)).toBe(100)
  })

  it('aucun autre : rien', () => {
    expect(rowTiles([])).toEqual({ shown: [], more: 0 })
  })
})

describe('les premières lignes d’une liste ouverte', () => {
  const list = [{ score: 90 }, { score: 87 }, { score: 92 }, { score: 100 }, { score: 88 }]

  it('« Jusqu’à 100 % » : celui à 100 % est sous le titre', () => {
    expect(firstLines(list, 3).map((p) => p.score)).toEqual([90, 87, 100])
  })

  it('il y est déjà, ou la liste est courte : rien ne bouge', () => {
    expect(firstLines(list.slice(0, 3), 3)).toEqual(list.slice(0, 3))
    expect(firstLines(list.slice(0, 2), 3)).toEqual(list.slice(0, 2))
    expect(firstLines([], 3)).toEqual([])
  })
})
