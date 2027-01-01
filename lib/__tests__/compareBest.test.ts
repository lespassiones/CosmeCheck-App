/** La coche verte de la comparaison : jamais contraire à la note écrite à côté. */
import { bestOf } from '@/lib/routine/compare'

describe('bestOf', () => {
  it('coche la meilleure note', () => {
    expect(bestOf(16, 9)).toEqual({ side: 0, by: 'note' })
    expect(bestOf(39, 70)).toEqual({ side: 1, by: 'note' })
    expect(bestOf(16, 9, 'A')).toEqual({ side: 0, by: 'note' })
  })
  it('ne coche rien à égalité, ou quand une note manque', () => {
    expect(bestOf(14, 14.2)).toBeNull()
    expect(bestOf(null, 14)).toBeNull()
    expect(bestOf(0, null)).toBeNull()
  })
  it('laisse Perle départager deux notes égales', () => {
    expect(bestOf(14, 14, 'B')).toEqual({ side: 1, by: 'perle' })
    expect(bestOf(null, 14, 'A')).toEqual({ side: 0, by: 'perle' })
  })
  it('ne coche rien quand Perle conseille le moins bien noté : son texte dit pourquoi', () => {
    expect(bestOf(16, 9, 'B')).toBeNull()
  })
})
