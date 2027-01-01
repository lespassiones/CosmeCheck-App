import { bandOf } from '@/lib/analysis/band'
import { shadeCount } from '@/lib/analysis/colorWords'
import { colorCounts, contentsOf, inTraces, mainIngredients } from '@/lib/analysis/composition'
import type { AnalyseItem, AnalyseResponse, Observation } from '@/lib/analysis/types'
import { COMPOSITION } from '@/lib/offer/words'

const NB = String.fromCharCode(0xa0)
const item = (position: number, name: string, color: string | null, more: Partial<AnalyseItem> = {}): AnalyseItem =>
  ({ position, name, input: name, slug: name.toLowerCase(), colorRating: color, ...more }) as AnalyseItem
const seen = (tag: string, label: string, names: string[]): Observation => ({
  tag,
  label,
  status: 'present',
  count: names.length,
  items: names.map((name) => ({ name, slug: null })),
})
const absent = (tag: string, label: string): Observation => ({ tag, label, status: 'absent', count: 0, items: [] })
const read = (items: AnalyseItem[], observations: unknown): Pick<AnalyseResponse, 'items' | 'observations'> => ({
  items,
  observations: observations as Observation[],
})

describe('ce qu il y a le plus', () => {
  const list = [item(1, 'AQUA', 'Vert'), item(2, 'SODIUM LAURETH SULFATE', 'Orange'), item(3, 'GLYCERIN', 'Vert')]

  it('dit l eau, et nomme les mal notés', () => {
    expect(mainIngredients(list)).toEqual({ total: 3, bad: ['SODIUM LAURETH SULFATE'], red: false, clean: false, water: true })
    expect(mainIngredients([item(1, 'Aqua / Water', 'Vert')]).water).toBe(true)
    expect(mainIngredients([item(1, 'AQUAXYL', 'Vert')]).water).toBe(false)
  })

  it('ne regarde que les cinq premiers, dans l ordre de l étiquette', () => {
    const six = [item(6, 'PARFUM', 'Rouge'), ...[5, 4, 3, 2, 1].map((n) => item(n, `I${n}`, 'Vert'))]
    expect(mainIngredients(six)).toMatchObject({ total: 5, bad: [], clean: true, red: false })
  })

  it('un ingrédient pas reconnu n est ni bon ni mauvais', () => {
    expect(mainIngredients([item(1, 'X', null)])).toMatchObject({ bad: [], clean: false })
  })

  it('compte ceux qui sont en toute petite quantité', () => {
    const late = { thresholdContext: 'after_fragrance' }
    expect(inTraces([...list, item(4, 'LINALOOL', 'Jaune', late), item(5, 'CITRIC ACID', 'Vert', late)])).toEqual({ traces: 1, total: 2 })
  })

  it('la bande, les nombres et la liste ont la même couleur', () => {
    const close = [item(1, 'A', null, { dbColorRating: 'Rouge' }), item(2, 'B', null)]
    expect(bandOf(close)).toEqual(['rouge', null])
    expect(colorCounts(close)).toEqual({ vert: 0, jaune: 0, orange: 0, rouge: 1, unknown: 1 })
  })
})

describe('ce qu on y trouve', () => {
  it('les allergènes de parfum : une seule ligne, sans doublon', () => {
    const items = [item(1, 'AQUA', 'Vert'), item(2, 'PHENOXYETHANOL', 'Orange'), item(3, 'LIMONENE', 'Jaune'), item(4, 'LINALOOL', 'Jaune')]
    const { found, without } = contentsOf(
      read(items, [
        seen('allergene-parfumant', 'Allergènes parfum', ['LIMONENE']),
        seen('allergene-reglemente', 'Allergènes réglementés', ['PHENOXYETHANOL', 'LIMONENE']),
        seen('eu-fragrance-allergens', 'Allergènes parfumants UE', ['Limonene', 'Linalool']),
      ]),
    )
    expect(found.map((f) => [f.label, f.ingredients.map((i) => i.name)])).toEqual([
      ['Autres allergènes réglementés', ['PHENOXYETHANOL']],
      ['Allergènes de parfum', ['LIMONENE', 'LINALOOL']],
    ])
    expect(found[1].ingredients[0]).toEqual({ name: 'LIMONENE', slug: 'limonene', color: 'jaune' })
    expect(without).toEqual([])
  })

  it('trouve un allergène même quand la famille le dit absent', () => {
    const { found, without } = contentsOf(read([item(1, 'GERANIOL', 'Jaune')], [absent('allergene-parfumant', 'Allergènes parfum')]))
    expect(found.map((f) => f.key)).toEqual(['allergene-parfumant'])
    expect(without).toEqual([])
  })

  it('jamais un nom de code à l écran', () => {
    const { found } = contentsOf(
      read(
        [item(1, 'X', 'Jaune')],
        [seen('huile-esterifiee', 'huile-esterifiee', ['X']), seen('peg-ppg', 'peg-ppg', ['X']), seen('truc-neuf', 'truc-neuf', ['X'])],
      ),
    )
    expect(found.map((f) => f.label)).toEqual(['Huiles estérifiées', 'Composés PEG/PPG', 'Truc neuf'])
  })

  it('le moins bien noté d abord', () => {
    const items = [item(1, 'A', 'Vert'), item(2, 'B', 'Rouge'), item(3, 'C', 'Jaune')]
    const { found } = contentsOf(read(items, [seen('silicone', 'Silicones', ['A']), seen('conservateur', 'Conservateurs', ['C']), seen('sulfate', 'Sulfates', ['B'])]))
    expect(found.map((f) => f.key)).toEqual(['sulfate', 'conservateur', 'silicone'])
  })

  it('ne redit pas ce que la bande dit déjà', () => {
    const said = ['water-based', 'coverage', 'top-list-warning', 'after-fragrance'].map((tag) => seen(tag, tag, ['A']))
    expect(contentsOf(read([item(1, 'A', 'Vert')], said))).toEqual({ found: [], without: ['allergènes de parfum'] })
  })

  it('ce qui n y est pas, du plus connu au moins connu', () => {
    const { without } = contentsOf(
      read([item(1, 'A', 'Vert')], [absent('ogm', 'OGM'), absent('sulfate', 'Sulfates'), absent('paraben', 'Parabens'), absent('nouveau', 'Nouveau')]),
    )
    expect(without).toEqual(['parabens', 'sulfates', 'allergènes de parfum', 'OGM', 'nouveau'])
  })

  it('tient avec une vieille analyse', () => {
    const items = [item(1, 'AQUA', 'Vert'), item(2, 'DIMETHICONE', 'Orange')]
    expect(contentsOf(read(items, undefined)).found).toEqual([])
    expect(contentsOf(read(items, [{ tag: 'silicone', label: 'Silicones', status: 'bizarre', count: 2, items: 'oups' }])).found).toEqual([
      { key: 'silicone', label: 'Silicones', ingredients: [], count: 2 },
    ])
    expect(contentsOf(read(items, [{ tag: 'silicone', label: 'Silicones', status: 'present', count: 1, items: ['Dimethicone'] }])).found[0].ingredients).toEqual([
      { name: 'Dimethicone', slug: 'dimethicone', color: 'orange' },
    ])
  })
})

describe('les mots de l analyse complète', () => {
  it('sans mot technique, et avec le bon nombre', () => {
    expect(COMPOSITION.title(26)).toBe(`Ses 26${NB}ingrédients`)
    expect(COMPOSITION.order(true)).toBe(`Au début, ce qu'il y a le plus${NB}: ici, de l'eau.`)
    const one = COMPOSITION.mainBad(['Parfum'], 5)
    expect(one.strong + one.after).toBe(`1 de ses 5${NB}premiers est noté orange ou rouge${NB}: Parfum.`)
    const two = COMPOSITION.mainBad(['Parfum', 'Talc'], 5)
    expect(two.strong + two.after).toBe(`2 de ses 5${NB}premiers sont notés orange ou rouge${NB}: Parfum, Talc.`)
  })

  it('nuance seulement quand il y a de quoi', () => {
    expect(COMPOSITION.traces(0, 4)).toBeNull()
    expect(COMPOSITION.traces(1, 1)).toBe(`Le moins bien noté est en toute petite quantité${NB}: moins de 1${NB}%.`)
    expect(COMPOSITION.traces(1, 4)).toBe(`Un des moins bien notés est en toute petite quantité${NB}: moins de 1${NB}%.`)
    expect(COMPOSITION.traces(3, 3)).toBe(`Les 3${NB}moins bien notés sont en toute petite quantité${NB}: moins de 1${NB}%.`)
    expect(COMPOSITION.traces(3, 7)).toBe(`3${NB}des moins bien notés sont en toute petite quantité${NB}: moins de 1${NB}%.`)
  })

  it('« sans », en français', () => {
    expect(COMPOSITION.without(['parabens'])).toBe('Sans parabens')
    expect(COMPOSITION.without(['parabens', 'silicones'])).toBe('Sans parabens ni silicones')
    expect(COMPOSITION.without(['parabens', 'silicones', 'sulfates'])).toBe('Sans parabens, silicones ni sulfates')
    expect(COMPOSITION.moreWithout(1)).toBe('et 1 autre famille')
  })

  it('les couleurs ont leur mot', () => {
    expect([shadeCount('rouge', 1), shadeCount('rouge', 2), shadeCount('unknown', 2)]).toEqual(['controversé', 'controversés', 'non reconnus'])
  })
})
