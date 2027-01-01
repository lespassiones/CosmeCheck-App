/**
 * Les alternatives d'une fiche : où elles vont, et ce qu'on cherche. Chaque état de la
 * fiche a les siennes : c'est ce qui manquait dans la 1.0.11.
 */
jest.mock('@/lib/supabase/client', () => ({ db: jest.fn(), supabase: {} }))

import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { alternativesPlan, fewStars, helpedConcern, opensTight } from '@/lib/offer/sheetAlternatives'

type Sheet = Parameters<typeof alternativesPlan>[0]
const plan = (f: Partial<Sheet>) => alternativesPlan({ status: 'ready', checked: null, mine: null, note: 12, open: false, ...f })

describe('3 étoiles ou moins : sous 13 sur 20', () => {
  it('12,9 en a trois, 13 en a quatre', () => {
    expect([0, 4.9, 8.9, 9, 12.9].map(fewStars)).toEqual([true, true, true, true, true])
    expect([13, 16.9, 17, 20].map(fewStars)).toEqual([false, false, false, false])
  })
  it('sans note, on ne sait pas : ce n’est pas un mauvais produit', () => expect(fewStars(null)).toBe(false))
})

describe('vérifié : sa note à elle décide, pas les étoiles', () => {
  it('sous 70 : en haut, et mieux pour elle', () => {
    for (const note of [4, 12, 18, null]) {
      expect(plan({ checked: GOOD_FOR_YOU - 1, note })).toEqual({ place: 'top', aim: 'better' })
    }
  })
  it('70 ou plus : en bas, d’autres qui lui vont', () => {
    for (const note of [4, 12, 18, null]) {
      expect(plan({ checked: GOOD_FOR_YOU, note })).toEqual({ place: 'bottom', aim: 'also' })
    }
  })
  it('sa réponse gardée se lit tout de suite, même si la fiche se charge encore', () => {
    expect(plan({ status: 'loading', checked: 40 })).toEqual({ place: 'top', aim: 'better' })
  })
})

describe('pas vérifié en gratuit : la note du produit, sans dire « pour toi »', () => {
  it.each(['ask', 'consent', 'profileIncomplete', 'error'] as const)('%s : en haut sous 4 étoiles, en bas au-dessus', (status) => {
    expect(plan({ status, note: 12.9, mine: 30 })).toEqual({ place: 'top', aim: 'rated' })
    expect(plan({ status, note: 13, mine: 30 })).toEqual({ place: 'bottom', aim: 'rated' })
    expect(plan({ status, note: null })).toEqual({ place: 'bottom', aim: 'rated' })
  })
  it('plus de réponse gratuite : son calcul sert déjà à l’écran, il sert ici aussi', () => {
    expect(plan({ status: 'locked', mine: 30, note: 18 })).toEqual({ place: 'top', aim: 'better' })
    // À 70 ou plus sans réponse de Perle, on ne dit pas « il te va ».
    expect(plan({ status: 'locked', mine: 90, note: 12 })).toEqual({ place: 'bottom', aim: 'rated' })
    expect(plan({ status: 'locked', mine: null, note: 12 })).toEqual({ place: 'top', aim: 'rated' })
  })
  it('sa réponse arrive : on ne devance pas son score', () => expect(plan({ status: 'loading', mine: 30 })).toBeNull())
})

describe('Premium, ou analyse d’avant : le calcul sert sans attendre', () => {
  it('sous 70, mieux pour elle ; sinon les mieux notés, en bas', () => {
    expect(plan({ status: 'ask', open: true, mine: 30, note: 18 })).toEqual({ place: 'top', aim: 'better' })
    expect(plan({ status: 'ask', open: true, mine: 90, note: 12 })).toEqual({ place: 'bottom', aim: 'rated' })
  })
})

describe('resserrer le haut de la fiche', () => {
  it('quand les alternatives y montent, décidé à l’ouverture', () => {
    expect(opensTight(40, 18)).toBe(true)
    expect(opensTight(90, 8)).toBe(false)
    expect(opensTight(null, 12.9)).toBe(true)
    expect(opensTight(null, 13)).toBe(false)
    expect(opensTight(null, null)).toBe(false)
  })
})

describe('le souci que le plus de ces produits peuvent aider', () => {
  const list = [{ helps: ['acne' as const] }, { helps: ['acne' as const, 'rougeurs' as const] }, {}, { helps: [] }]
  it('compté, jamais arrondi', () => {
    expect(helpedConcern(list, ['rougeurs', 'acne'], null)).toEqual({ count: 2, concern: 'tes boutons' })
    expect(helpedConcern(list, ['rougeurs'], null)).toEqual({ count: 1, concern: 'tes rougeurs' })
  })
  it('aucun, ou pas le sien : rien ne se dit', () => {
    expect(helpedConcern(list, ['taches'], null)).toBeNull()
    expect(helpedConcern(list, [], null)).toBeNull()
    expect(helpedConcern([], ['acne'], null)).toBeNull()
  })
  it('« ta peau sèche » dit déjà « ta sécheresse », et rien qui se lirait à l’envers', () => {
    const dry = [{ helps: ['secheresse' as const, 'sensibilite' as const] }]
    expect(helpedConcern(dry, ['secheresse'], 'ta peau sèche')).toBeNull()
    expect(helpedConcern(dry, ['secheresse'], null)?.count).toBe(1)
    expect(helpedConcern(dry, ['sensibilite'], null)).toBeNull()
  })
})
