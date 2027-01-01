/** La photo d'une ligne : elle la remplit, sauf quand on n'y verrait plus le produit. */
import { photoFit, photoZoom } from '@/lib/catalog/photo'

const HAND = 'https://incibeauty.com/photos/8/0/5/805f.jpg'
const SHOP = 'https://incibeauty.com/photos/products/large/0/0/0/0000.jpg?1656318574'

describe('remplir la ligne, ou garder le produit entier', () => {
  it('prise à la main : elle remplit, même avant d être lue, en hauteur comme en largeur', () => {
    for (const ratio of [null, 0.75, 0.56, 0.47, 1, 1.33]) expect(photoFit(HAND, ratio)).toBe('cover')
  })
  it('photo de vitrine sur fond blanc : le produit reste entier', () => {
    for (const ratio of [null, 1, 0.37]) expect(photoFit(SHOP, ratio)).toBe('contain')
  })
  it('découpée au ras du flacon, ou très large : entière aussi', () => {
    for (const ratio of [0.27, 0.44, 1.66, 3.5]) expect(photoFit(HAND, ratio)).toBe('contain')
  })
  it('pas de photo : rien à choisir', () => {
    expect(photoFit(null, null)).toBe('cover')
  })
})

describe('remplir un cadre, sans marge blanche', () => {
  it('photo de vitrine carrée : agrandie, son blanc sort du cadre', () => {
    for (const ratio of [null, 1, 0.8, 1.25]) expect(photoZoom(SHOP, ratio)).toBe(1.25)
  })
  it('déjà coupée au ras du flacon : telle quelle', () => {
    for (const ratio of [0.37, 0.6, 1.6]) expect(photoZoom(SHOP, ratio)).toBe(1)
  })
  it('prise à la main, ou absente : telle quelle', () => {
    for (const ratio of [null, 0.75, 1]) expect(photoZoom(HAND, ratio)).toBe(1)
    expect(photoZoom(null, null)).toBe(1)
  })
})
