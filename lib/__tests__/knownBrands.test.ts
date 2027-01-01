import { KNOWN_BRANDS, brandHouse, isKnownBrand } from '@/lib/catalog/knownBrands'

describe('marques qu’on trouve en France', () => {
  it('aucun doublon, et chacune se reconnaît sans accents ni majuscules', () => {
    expect(new Set(KNOWN_BRANDS).size).toBe(KNOWN_BRANDS.length)
    for (const b of KNOWN_BRANDS) expect(isKnownBrand(b)).toBe(true)
    expect(isKnownBrand('avene')).toBe(true)
    expect(isKnownBrand('LA ROCHE-POSAY')).toBe(true)
    expect(isKnownBrand('Dermatherm')).toBe(false)
    expect(isKnownBrand(null)).toBe(false)
  })
  it('les gammes d’une maison vont ensemble, les autres restent seules', () => {
    expect(brandHouse('Laboratoire SVR')).toBe(brandHouse('SVR'))
    expect(brandHouse('BepanthenDerma')).toBe(brandHouse('Bepanthen'))
    expect(brandHouse('Garnier Ultra Doux')).toBe(brandHouse('Garnier'))
    expect(brandHouse("L'Oréal Elsève")).toBe(brandHouse("L'Oréal Paris"))
    expect(brandHouse('Uriage')).not.toBe(brandHouse('Vichy'))
  })
})
