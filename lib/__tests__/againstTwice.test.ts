/**
 * Un ingrédient, une seule ligne : le code cite l'étiquette, l'IA des mots
 * simples. Avant, « AMMONIUM LAURYL SULFATE » et « agent lavant sulfaté »
 * retiraient 5 points chacun pour le même sulfate (vu le 1er janvier 2027).
 */
import {
  buildCompatLines,
  plainAgainstName,
  sameAgainst,
} from '../../supabase/functions/personal-insights/compat'

describe('sameAgainst : deux noms, un seul ingrédient', () => {
  it.each([
    ['AMMONIUM LAURYL SULFATE', 'Agent lavant sulfaté'],
    ['SODIUM LAURETH SULFATE', 'sulfates'],
    ['Sulfates', 'agent lavant sulfaté'],
    ['COCOS NUCIFERA OIL', 'huile de coco'],
    ['THEOBROMA CACAO SEED BUTTER', 'beurre de cacao'],
    ['LIMONENE', 'Limonène'],
    ['PARFUM', 'parfum'],
    ['alcool', 'alcool asséchant'],
    ['LANOLIN', 'lanoline'],
  ])('%s et « %s » : la même chose', (code, dit) => {
    expect(sameAgainst(code, dit)).toBe(true)
  })

  it.each([
    ['AMMONIUM LAURYL SULFATE', 'parfum'],
    ['PARFUM', 'agent lavant sulfaté'],
    ['COCOS NUCIFERA OIL', 'agents lavants doux'],
    ['LINALOOL', 'alcool'],
    ['', 'parfum'],
    ['PARFUM', ''],
  ])('%s et « %s » : deux choses', (code, dit) => {
    expect(sameAgainst(code, dit)).toBe(false)
  })
})

describe('plainAgainstName : le nom qu’on comprend, celui du flacon entre parenthèses', () => {
  it('un sulfate', () => {
    expect(plainAgainstName('AMMONIUM LAURYL SULFATE')).toBe('Sulfate lavant (Ammonium Lauryl Sulfate)')
    expect(plainAgainstName('sodium laureth sulfate')).toBe('Sulfate lavant (Sodium Laureth Sulfate)')
  })
  it('le reste ne change pas', () => {
    expect(plainAgainstName('alcool')).toBe('alcool')
    expect(plainAgainstName('PARFUM')).toBe('PARFUM')
    expect(plainAgainstName('MAGNESIUM SULFATE')).toBe('MAGNESIUM SULFATE')
  })
  it('la ligne du détail se lit', () => {
    const [ligne] = buildCompatLines({
      contributors: [],
      against: [{ name: plainAgainstName('AMMONIUM LAURYL SULFATE'), need: 'ta peau sensible' }],
    })
    expect(ligne).toEqual({
      label: 'Sulfate lavant (Ammonium Lauryl Sulfate) : à éviter pour ta peau sensible',
      points: -5,
    })
  })
})
