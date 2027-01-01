import { readInciList, withoutRepeatedWater } from '@/lib/inci/list'

const names = (text: string) => readInciList(text).map((t) => t.normalized)

describe("l'eau écrite en plusieurs langues", () => {
  it('ne compte qu’une fois, et les places suivent le flacon', () => {
    const cerave = readInciList('AQUA, WATER, GLYCERIN, CETEARYL ALCOHOL, PEG-40 STEARATE')
    expect(cerave.map((t) => t.normalized)).toEqual(['AQUA', 'GLYCERIN', 'CETEARYL ALCOHOL', 'PEG-40 STEARATE'])
    expect(cerave.map((t) => t.position)).toEqual([0, 1, 2, 3])
  })

  it('accepte les barres et trois langues', () => {
    expect(names('Aqua / Water / Eau, Glycerin')).toEqual(['AQUA', 'GLYCERIN'])
    expect(names('Aqua/Water, Glycerin')).toEqual(['AQUA', 'GLYCERIN'])
  })

  it("laisse l'eau à sa place quand elle n'ouvre pas la liste", () => {
    expect(names('PARAFFINUM LIQUIDUM, AQUA, EAU, GLYCERIN')).toEqual(['PARAFFINUM LIQUIDUM', 'AQUA', 'GLYCERIN'])
  })

  it("ne touche pas à une eau de plante ni à une liste déjà juste", () => {
    expect(names('AQUA, ROSA DAMASCENA FLOWER WATER, GLYCERIN')).toEqual(['AQUA', 'ROSA DAMASCENA FLOWER WATER', 'GLYCERIN'])
    expect(names('AQUA, GLYCERIN')).toEqual(['AQUA', 'GLYCERIN'])
    expect(names('')).toEqual([])
  })

  it('marche sur une liste déjà lue', () => {
    const list = [{ name: 'Aqua' }, { name: 'Water' }, { name: 'Glycerin' }]
    expect(withoutRepeatedWater(list, (i) => i.name)).toEqual([{ name: 'Aqua' }, { name: 'Glycerin' }])
  })
})
