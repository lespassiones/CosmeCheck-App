/** « Pourquoi 39 % ? » : chaque phrase sort du calcul, en mots simples, une seule fois. */
import type { CompatBreakdown } from '@/lib/analysis/personalBlocks'
import { whyScore, type WhyFacts } from '@/lib/analysis/whyScore'

const NB = '\u00a0'
const FAMILIES = [
  { slug: 'parfum-synthese', tagSlug: 'parfum-synthese', name: 'Parfum (synthèse)' },
  { slug: 'allergene-parfumant', tagSlug: 'allergene-parfumant', name: 'Allergènes parfumants' },
  { slug: 'allergene-reglemente', tagSlug: 'allergene-reglemente', name: 'Allergènes réglementés' },
  { slug: 'conservateur', tagSlug: 'conservateur', name: 'Conservateurs' },
  { slug: 'silicone', tagSlug: 'silicone', name: 'Silicones' },
  { slug: 'alcool', tagSlug: 'alcool', name: 'Alcool' },
]
const GEL = [
  { position: 1, name: 'AQUA', tags: [], colorRating: 'Vert' },
  { position: 2, name: 'SODIUM LAURETH SULFATE', tags: ['sulfate'], colorRating: 'Orange' },
  { position: 3, name: 'GLYCERIN', tags: [], colorRating: 'Vert' },
  { position: 4, name: 'PARFUM', tags: ['parfum-synthese'], colorRating: 'Jaune' },
  { position: 5, name: 'LINALOOL', tags: ['allergene-parfumant'], colorRating: 'Jaune' },
  { position: 6, name: 'LIMONENE', tags: ['allergene-parfumant'], colorRating: 'Jaune' },
]
const down = (label: string, points = -5) => ({ label, points })
const why = (score: number, breakdown: CompatBreakdown, more: Partial<WhyFacts> = {}) =>
  whyScore({ score, note: null, relevance: 'personal', breakdown, hair: false, body: false, items: GEL, families: FAMILIES, ...more })
const said = (w: ReturnType<typeof why>) => w.reasons.map((r) => `${r.good ? 'vert' : 'rouge'} : ${r.text}`)

describe('le gel douche à 39 % de Brian', () => {
  const calc: CompatBreakdown = {
    base: 58,
    lines: [
      { label: '1 actif utile à ton profil : Glycérine', points: 2 },
      down('Sulfate lavant (Sodium Laureth Sulfate) : à éviter pour ta peau sèche'),
      down('Allergènes parfumants : ta restriction', -8),
      down('Parfum (synthèse) : ta restriction', -8),
    ],
  }
  it('ce qui le défavorise d abord, en mots simples', () => {
    const w = why(39, calc, { body: true, note: 11.51 })
    expect(w.title).toBe(`Pourquoi 39${NB}%${NB}?`)
    expect(said(w)).toEqual([
      'rouge : Contient du parfum, que tu évites',
      'rouge : Contient des allergènes du parfum',
      'rouge : Lave trop fort pour la peau sèche de ton corps',
      'rouge : Composition moyenne au départ',
      'vert : Contient de la glycérine, qui hydrate',
    ])
    expect(w.note).toBeNull()
  })
  it('les noms exacts restent à part', () => {
    const w = why(39, calc)
    expect(w.reasons.map((r) => r.names)).toEqual([['Parfum'], ['Linalool', 'Limonene'], ['Sodium Laureth Sulfate'], [], ['Glycerin']])
    expect(said(w)[2]).toBe('rouge : Lave trop fort pour ta peau sèche')
  })
})

describe('un bon score', () => {
  it('ce qui le favorise d abord, un bienfait différent à chaque ligne', () => {
    const w = why(88, {
      base: 84,
      lines: [{ label: "6 actifs utiles à ton profil : Glycérine, Huile d'argan, Beurre de karité, Aloe vera…", points: 12 }, down('Alcool : ta restriction', -8)],
    })
    expect(said(w)).toEqual([
      'vert : Bonne composition au départ',
      'vert : Contient de la glycérine, qui hydrate',
      "vert : Contient de l'huile d'argan, qui nourrit",
      `vert : 4${NB}autres ingrédients utiles pour ta peau`,
      "rouge : Contient de l'alcool asséchant, que tu évites",
    ])
  })
  it('les mots des étoiles de la fiche, pas ceux d une vieille note', () => {
    expect(said(why(90, { base: 84, lines: [] }, { note: 17.4 }))[0]).toBe('vert : Très bonne composition au départ')
  })
  it('rien pour elle, rien contre elle', () => {
    expect(why(84, { base: 84, lines: [] }).note).toBe("Rien dedans n'aide ni ne gêne ta peau.")
    expect(why(84, { base: 84, lines: [] }, { hair: true }).note).toContain('tes cheveux')
  })
})

describe('les autres raisons', () => {
  it('mal noté au départ : la vraie cause passe devant, et on dit ce qui a compté', () => {
    const w = why(0, { base: 15, lines: [down('Parfum (synthèse) : ta restriction', -8)] }, { relevance: 'product_only' })
    expect(said(w)).toEqual(['rouge : Composition mal notée au départ', 'rouge : Contient du parfum, que tu évites'])
    expect(w.note).toBe('Pour ce produit, on regarde sa composition et ce que tu évites.')
  })
  it('ses boutons : pores bouchés, trop gras, sans citer de nom latin', () => {
    const w = why(70, {
      base: 84,
      lines: [
        down('Cocos Nucifera Oil : à éviter pour ta peau grasse et tes imperfections'),
        down('Isopropyl Myristate : à éviter pour ta peau grasse et tes imperfections'),
        down('Beurre de karité : à éviter pour tes boutons'),
        down("Huile d'amande douce : à éviter pour tes boutons"),
      ],
    })
    expect(said(w).slice(1)).toEqual(['rouge : Peut boucher tes pores', 'rouge : Trop gras pour tes boutons'])
    expect(w.reasons[1].names).toEqual(['Cocos Nucifera Oil', 'Isopropyl Myristate'])
  })
  it('cinq allergènes de parfum : une seule ligne', () => {
    const w = why(60, {
      base: 84,
      lines: ['Limonene', 'Linalool', 'Geraniol', 'Coumarin', 'Hexyl Cinnamal'].map((n) => down(`${n} : à éviter pour ta peau sensible`)),
    })
    expect(said(w)).toEqual(['rouge : Contient des allergènes du parfum, à éviter pour ta peau sensible', 'vert : Bonne composition au départ'])
    expect(w.reasons[0].names).toHaveLength(5)
  })
  it('son profil le demande, sans qu elle l ait coché : jamais « que tu évites »', () => {
    const w = why(60, { base: 84, lines: [down('Conservateurs : sensibilité de ton profil', -8), down('Silicones : sensibilité de ton profil', -8)] }, { hair: true })
    expect(said(w).slice(0, 2)).toEqual([
      'rouge : Contient des conservateurs, à éviter pour tes cheveux',
      'rouge : Contient des silicones, à éviter pour tes cheveux',
    ])
  })
  it('un ingrédient qu elle a choisi par son nom garde son nom', () => {
    const w = why(60, { base: 84, lines: [down('COCOS NUCIFERA OIL : ta restriction', -8), down('Coco : ta restriction', -8)] })
    expect(said(w).slice(0, 2)).toEqual(['rouge : Contient ce que tu évites : Cocos Nucifera Oil', 'rouge : Contient de la coco, que tu évites'])
  })
  it('une allergie écrite passe devant tout', () => {
    const w = why(50, { base: 84, lines: [down('Parfum (synthèse) : ta restriction', -8), down('LANOLIN : à éviter pour ton allergie (lanoline)'), down('TREE NUT OIL : à éviter pour ton allergie (noix)')] })
    expect(said(w).slice(0, 2)).toEqual(['rouge : Contient de la lanoline, et tu y es allergique', 'rouge : Contient ce qui te donne une allergie : noix'])
  })
  it('un ingrédient mal noté se dit, sauf si une autre ligne le nomme déjà', () => {
    const cap = down('Plafond : 1 ingrédient orange', -12)
    expect(said(why(69, { base: 84, lines: [cap] }))[0]).toBe('rouge : Contient un ingrédient noté orange')
    const both = why(64, { base: 84, lines: [cap, down('Sulfate lavant (Sodium Laureth Sulfate) : à éviter pour ta peau sèche')] })
    expect(said(both)).toEqual(['rouge : Lave trop fort pour ta peau sèche', 'vert : Bonne composition au départ'])
  })
  it('un nom inconnu est compté, jamais traduit au hasard', () => {
    const w = why(60, { base: 84, lines: [down('Diazolidinyl Urea : à éviter pour ta peau sensible'), down('Chose : à éviter pour ta peau sensible'), { label: '1 actif utile à ton profil : Bidule', points: 2 }] })
    expect(said(w)).toEqual([
      `rouge : 2${NB}ingrédients à éviter pour ta peau sensible`,
      'vert : Bonne composition au départ',
      'vert : Un ingrédient utile pour ta peau',
    ])
    expect(w.reasons[0].names).toEqual(['Diazolidinyl Urea', 'Chose'])
  })
  it('un shampooing ne parle ni de pores ni de peau', () => {
    const w = why(80, { base: 84, lines: [{ label: '3 actifs utiles à ton profil : Céramides, Niacinamide, Kératine', points: 6 }] }, { hair: true })
    expect(said(w)).toEqual([
      'vert : Bonne composition au départ',
      'vert : Contient des céramides, qui renforcent les cheveux',
      'vert : Contient de la kératine, qui renforce les cheveux',
      'vert : Un autre ingrédient utile pour tes cheveux',
    ])
  })
  it('un rôle ou une huile sans traduction toute prête : une phrase quand même, jamais un nom mal écrit', () => {
    const useful = (name: string, hair = false) => why(80, { base: 84, lines: [{ label: `1 actif utile à ton profil : ${name}`, points: 2 }] }, { hair }).reasons[1]
    expect(useful("Agent d'entretien de la peau").text).toBe('Prend soin de ta peau')
    expect(useful('Conditionneur capillaire', true).text).toBe('Prend soin de tes cheveux')
    expect(useful('Agents nettoyants doux').text).toBe('Lave en douceur')
    expect(useful('Agent nettoyant', true).text).toBe('Nettoie tes cheveux')
    expect(useful('Huile de sésame').text).toBe("Contient de l'huile de sésame, qui nourrit")
    expect(useful('Eau florale de bleuet')).toMatchObject({ text: 'Un ingrédient utile pour ta peau', names: ['Eau florale de bleuet'] })
  })
  it('jamais plus de six points contre lui', () => {
    const names = ['Silicones', 'Conservateurs', 'Alcool', 'EDTA', 'CMR', 'Gluten', 'Glycol', 'Fluor']
    const w = why(5, { base: 84, lines: names.map((n) => down(`${n} : ta restriction`, -8)) })
    const reds = w.reasons.filter((r) => !r.good)
    expect(reds).toHaveLength(6)
    expect(reds[5].text).toBe(`3${NB}autres points contre lui`)
  })
})
