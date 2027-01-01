/** « Voir mon score » : la fiche ne défile que si le bloc n'est pas entier à l'écran. */
import { scrollToShow } from '@/lib/navigation/showBlock'

describe('montrer un bloc en entier', () => {
  it('déjà entier : rien ne bouge', () => {
    expect(scrollToShow({ view: 800, start: 300, height: 240 })).toBe(0)
  })
  it('coupé en bas : juste ce qu il faut', () => {
    expect(scrollToShow({ view: 500, start: 300, height: 240 })).toBe(52)
  })
  it('plus haut que l écran : son début', () => {
    expect(scrollToShow({ view: 300, start: 300, height: 400 })).toBe(288)
  })
  it('pas encore mesuré : rien', () => {
    expect(scrollToShow({ view: 0, start: 300, height: 240 })).toBe(0)
    expect(scrollToShow({ view: 500, start: 0, height: 0 })).toBe(0)
  })
})
