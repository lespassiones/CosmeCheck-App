/** Le titre de la carte du haut tient sur une ligne, sur tous les téléphones. */
import { fitOneLine } from '@/lib/offer/oneLine'

/** Largeurs mesurées avec la police de l'appli, à 20 points. */
const ALL_TO_REPLACE = 344
const SHORT = 212

describe('un titre sur une ligne', () => {
  it('en entier quand il tient', () => {
    expect(fitOneLine(363, ALL_TO_REPLACE, SHORT)).toEqual({ which: 'long', size: 20 })
  })
  it('en entier, un peu plus petit, plutôt que de perdre des mots', () => {
    expect(fitOneLine(312, ALL_TO_REPLACE, SHORT)).toEqual({ which: 'long', size: 18 })
  })
  it('trop étroit : la forme courte, en grand', () => {
    expect(fitOneLine(272, ALL_TO_REPLACE, SHORT)).toEqual({ which: 'short', size: 20 })
  })
  it('gros caractères : la forme courte, jamais deux lignes', () => {
    const { which, size } = fitOneLine(272, ALL_TO_REPLACE * 1.6, SHORT * 1.6)
    expect(which).toBe('short')
    expect((SHORT * 1.6 * size) / 20).toBeLessThanOrEqual(272)
  })
})
