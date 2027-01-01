import { noOrphan, unbroken } from '@/lib/utils/unbroken'

const NB = '\u00a0'

describe('un nombre reste avec ce qu il compte', () => {
  it('« 2 à remplacer » et « 3 produits » ne se coupent pas', () => {
    expect(unbroken('3 produits vérifiés : 1 à garder, 2 à remplacer')).toBe(
      `3${NB}produits vérifiés : 1${NB}à${NB}garder, 2${NB}à${NB}remplacer`,
    )
  })

  it('la longueur ne change pas, un texte sans nombre non plus', () => {
    const text = 'Tes 12 produits à remplacer attendent toujours'
    expect(unbroken(text)).toHaveLength(text.length)
    expect(unbroken('Rien à remplacer')).toBe('Rien à remplacer')
  })
})

it('jamais un mot seul sur la dernière ligne', () => {
  expect(noOrphan('ta peau mixte et tes boutons.')).toBe('ta peau mixte et tes\u00a0boutons.')
  expect(noOrphan('boutons.')).toBe('boutons.')
})
