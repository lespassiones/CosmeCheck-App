/**
 * Le nom français d'abord, le nom de l'emballage en petit. Exemples relevés sur la
 * base le 01/01/2027 (`cosme_check_match_inci_batch`).
 */
import { chosenName, inciLabel, nameLine, shownName, splitSmall, type NamedIngredient } from '@/lib/inci/displayName'

const ing = (slug: string, name: string, fr: string | null, tags: string[] = [], functions: string[] = []): NamedIngredient => ({
  slug, name, fr, tags, functions,
})
const line = (i: NamedIngredient): string => nameLine(shownName(i))

describe('un ingrédient signalé', () => {
  it.each([
    [ing('peg-40-hydrogenated-castor-oil', 'PEG-40 HYDROGENATED CASTOR OIL', 'Huile de ricin hydrogénée et éthoxylée', ['ethoxyle', 'peg-ppg']), 'huile de ricin hydrogénée et éthoxylée (PEG-40 Hydrogenated Castor Oil)'],
    [ing('methylparaben', 'METHYLPARABEN', '4-Hydroxybenzoate de méthyle', ['paraben', 'conservateur']), 'parabène (Methylparaben)'],
    [ing('bht', 'BHT', 'Hydroxytoluène butylé', ['cmr']), 'antioxydant de synthèse (BHT)'],
    [ing('sodium-laureth-sulfate', 'SODIUM LAURETH SULFATE', 'Laureth sulfate de sodium (SLES)', ['sulfate']), 'sulfate lavant (Sodium Laureth Sulfate)'],
    [ing('cyclopentasiloxane', 'CYCLOPENTASILOXANE', 'Cyclopentasiloxane', ['silicone', 'cmr']), 'silicone (Cyclopentasiloxane)'],
    [ing('octocrylene', 'OCTOCRYLENE', 'Octocrylène', ['filtre-uv', 'cmr']), 'filtre solaire (Octocrylene)'],
    [ing('petrolatum', 'PETROLATUM', 'Vaseline (Gelée de pétrole)', ['huile-minerale']), 'vaseline (Petrolatum)'],
    [ing('paraffinum-liquidum', 'PARAFFINUM LIQUIDUM', 'Huile de paraffine', ['huile-minerale']), 'huile de paraffine (Paraffinum Liquidum)'],
    [ing('disodium-laureth-sulfosuccinate', 'DISODIUM LAURETH SULFOSUCCINATE', 'DLS', [], ['Agent nettoyant', 'Agent moussant']), 'agent lavant (Disodium Laureth Sulfosuccinate)'],
    [ing('peg-100-stearate', 'PEG-100 STEARATE', 'Stéarate de PEG-100', ['ethoxyle', 'peg-ppg'], ['Tensioactif']), 'émulsifiant (PEG-100 Stearate)'],
    [ing('linalool', 'LINALOOL', 'Linalol', ['allergene-parfumant']), 'allergène de parfum (Linalool)'],
    [ing('alcohol-denat-', 'ALCOHOL DENAT.', 'Alcool dénaturé', ['alcool']), 'alcool dénaturé (Alcohol denat.)'],
    [ing('ci-16035', 'CI 16035', 'Colorant rouge', ['colorant-synthese']), 'colorant rouge (CI 16035)'],
    [ing('dmdm-hydantoin', 'DMDM HYDANTOIN', 'DMDM Hydantoïne', ['conservateur', 'liberateur-formaldehyde']), 'conservateur qui libère du formol (DMDM Hydantoin)'],
    [ing('camellia-sinensis-leaf-extract', 'CAMELLIA SINENSIS LEAF EXTRACT', 'Extrait de feuilles de thé vert', ['filtre-uv']), 'extrait de feuilles de thé vert (Camellia Sinensis Leaf Extract)'],
    [ing('hydroquinone', 'HYDROQUINONE', 'Hydroquinone', ['cmr'], ['Antioxydant']), 'hydroquinone'],
    [ing('decyl-glucoside', 'DECYL GLUCOSIDE', 'Décyl glucoside'), 'dérivé sucré (Decyl Glucoside)'],
  ])('%j', (i, expected) => expect(line(i)).toBe(expected))

  it('ne répète pas un nom qui se lit déjà', () => {
    expect(line(ing('parfum', 'PARFUM', 'Parfum', ['parfum-synthese']))).toBe('parfum')
    expect(line(ing('azelaic-acid', 'AZELAIC ACID', 'Acide azélaïque'))).toBe('acide azélaïque')
    expect(line(ing('talc', 'TALC', 'Talc'))).toBe('talc')
  })
  it('sans rien de mieux, le nom de l’emballage seul : rien d’inventé', () => {
    expect(line(ing('glyoxal', 'GLYOXAL', null))).toBe('Glyoxal')
    expect(line({ name: 'XYZ 12 COMPLEX' })).toBe('Xyz 12 Complex')
  })
})

describe('un ingrédient qu’elle a choisi elle-même', () => {
  it('garde son nom à lui, pas celui de sa famille', () => {
    expect(nameLine(chosenName(ing('linalool', 'LINALOOL', 'Linalol', ['allergene-parfumant'])))).toBe('linalol')
    expect(nameLine(chosenName(ing('lavandula-oil', 'LAVANDULA ANGUSTIFOLIA OIL', 'Huile essentielle de lavande')))).toBe(
      'huile essentielle de lavande (Lavandula Angustifolia Oil)',
    )
    expect(nameLine(chosenName({ name: 'GLYOXAL', slug: 'glyoxal' }))).toBe('Glyoxal')
  })
})

it('les sigles gardent leurs majuscules', () => {
  expect(inciLabel('COCAMIDE DEA')).toBe('Cocamide DEA')
  expect(inciLabel('PEG-40 HYDROGENATED CASTOR OIL')).toBe('PEG-40 Hydrogenated Castor Oil')
})

it('la parenthèse se détache, pour l’afficher en petit', () => {
  expect(splitSmall('1 ingrédient noté orange : vaseline (Petrolatum)')).toEqual([
    { text: '1 ingrédient noté orange : vaseline ', small: false },
    { text: '(Petrolatum)', small: true },
  ])
  expect(splitSmall('Sans parfum')).toEqual([{ text: 'Sans parfum', small: false }])
})
