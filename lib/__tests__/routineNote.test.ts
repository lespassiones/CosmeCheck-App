/** La note de la routine : un nombre, un mot, un trait par produit, une phrase. */
import { NOTE_FULL, noteColor, noteSize, noteText, routineNote } from '@/lib/routine/note'

describe('la note de sa routine', () => {
  it('parle comme une fiche : même mot et même couleur pour la même note', () => {
    expect(routineNote(17.2, [80], true)).toMatchObject({ word: 'Très bien', tone: 'vert' })
    expect(routineNote(13, [80], true)).toMatchObject({ word: 'Bien', tone: 'vert' })
    expect(routineNote(10.4, [80], true)).toMatchObject({ word: 'Moyen', tone: 'jaune' })
    expect(routineNote(6, [80], true)).toMatchObject({ word: 'Faible', tone: 'orange' })
  })

  it('un trait par produit, du meilleur au moins bon', () => {
    expect(routineNote(11, [54, 91, 12, 38], true)?.strokes).toEqual(['vert', 'jaune', 'orange', 'rouge'])
  })

  it('compte comme le bilan : à 70 ou plus, il lui va', () => {
    const line = (scores: number[]) => routineNote(12, scores, true)?.line
    expect(line([90, 70, 69])).toBe('2 de tes 3 produits te vont.')
    expect(line([90, 20, 69])).toBe('1 de tes 3 produits te va.')
    expect(line([90, 70])).toBe('Tes 2 produits te vont.')
    expect(line([20, 30])).toBe('Aucun de tes 2 produits ne te va vraiment.')
    expect(line([90])).toBe('Ton produit te va.')
    expect(line([20])).toBe("Ton produit n'est pas le mieux pour toi.")
  })

  it('sans accord santé, on parle de la note, jamais d elle', () => {
    const line = (scores: number[]) => routineNote(12, scores, false)?.line
    const all = [[90, 70, 69], [90, 20, 69], [90, 70], [20, 30], [90], [20]].map(line)
    expect(all).toEqual([
      '2 de tes 3 produits sont bien notés.',
      '1 de tes 3 produits est bien noté.',
      'Tes 2 produits sont bien notés.',
      "Aucun de tes 2 produits n'est bien noté.",
      'Ton produit est bien noté.',
      'Ton produit peut être mieux noté.',
    ])
    expect(all.join(' ')).not.toMatch(/te va|te vont|pour toi/)
  })

  it('aucun produit noté : rien à montrer', () => {
    expect(routineNote(20, [], true)).toBeNull()
  })

  it('une virgule, comme on l écrit', () => {
    expect(noteText(10.44)).toBe('10,4')
    expect(noteText(20)).toBe('20,0')
  })
})

describe('la note court vers le 20', () => {
  it('grandit avec la note et rejoint le 20', () => {
    const sizes = Array.from({ length: 21 }, (_, n) => noteSize(n))
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b))
    expect(noteSize(20)).toBe(NOTE_FULL)
    expect(noteSize(19)).toBeLessThan(NOTE_FULL)
    expect(noteSize(-1)).toBe(noteSize(0))
  })

  it('va du rouge au vert, sans saut ni couleur cassée', () => {
    expect(noteColor(0)).toBe('#B91C1C')
    expect(noteColor(20)).toBe('#15803D')
    expect(noteColor(25)).toBe(noteColor(20))
    for (let n = 0; n <= 20; n += 0.5) expect(noteColor(n)).toMatch(/^#[0-9A-F]{6}$/)
  })
})
