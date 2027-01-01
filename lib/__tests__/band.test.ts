import { bandLabel, bandOf, bandPaths, type BandTone } from '@/lib/analysis/band'

describe('la bande d un produit', () => {
  it('suit l ordre de l étiquette, même si la base rend la liste mélangée', () => {
    expect(
      bandOf([
        { position: 3, colorRating: 'Rouge' },
        { position: 1, colorRating: 'Vert' },
        { position: 2, colorRating: 'Jaune' },
      ]),
    ).toEqual(['vert', 'jaune', 'rouge'])
  })

  it('un ingrédient pas reconnu garde sa place, sans couleur', () => {
    expect(bandOf([{ position: 1, colorRating: null }, { position: 2, colorRating: 'Orange' }])).toEqual([null, 'orange'])
    expect(bandOf([{ position: 1, colorRating: 'Violet' }, { position: 2, colorRating: 'Vert' }])).toEqual([null, 'vert'])
  })

  it('pas de liste lue, pas de bande', () => {
    expect(bandOf(null)).toBeNull()
    expect(bandOf([])).toBeNull()
    expect(bandOf([{ position: 1, colorRating: null }])).toBeNull()
  })

  it('sans position, garde l ordre reçu', () => {
    expect(bandOf([{ colorRating: 'Rouge' }, { colorRating: 'Vert' }])).toEqual(['rouge', 'vert'])
  })

  it('un tracé par couleur, un trait par ingrédient', () => {
    const band: BandTone[] = ['vert', 'vert', 'rouge', null]
    const { width, paths } = bandPaths(band)
    expect(paths.map((p) => p.tone)).toEqual(['vert', 'rouge', null])
    expect(paths.map((p) => p.d.split('M').length - 1)).toEqual([2, 1, 1])
    expect(width).toBeCloseTo(37.6)
  })

  it('une longue liste tient dans cinq formes', () => {
    const band = Array.from({ length: 60 }, (_, i): BandTone => (['vert', 'jaune', 'orange', 'rouge', null] as const)[i % 5])
    expect(bandPaths(band).paths).toHaveLength(5)
  })

  it('se dit en mots', () => {
    expect(bandLabel(['vert', 'vert', 'jaune', 'rouge', null])).toBe('5 ingrédients : 2 verts, 1 jaune, 1 rouge')
    expect(bandLabel(['orange'])).toBe('1 ingrédient : 1 orange')
  })
})
