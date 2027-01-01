/**
 * Score de compatibilité de l'onboarding (sans compte, sans IA) :
 * même moteur additif que l'app, ce qui ne va pas POUR la personne
 * (12/12/2026) et les bons points, tous vérifiés dans la liste du produit.
 */
import { buildOnboardingCompat } from '@/lib/onboarding/compat'
import type { MatchedIngredient } from '@/lib/onboarding/verdict'

const m = (name: string, color: string, tags: string[] = [], slug?: string): MatchedIngredient => ({
  input_token: name.toLowerCase(),
  position_idx: 0,
  slug: slug ?? name.toLowerCase().replace(/\W+/g, '-'),
  name,
  color_rating: color,
  tags,
  match_kind: 'exact',
})

/** Positions dans l'ordre de la liste, comme `cosme_check_match_inci_batch`. */
const list = (...items: MatchedIngredient[]): MatchedIngredient[] => items.map((x, i) => ({ ...x, position_idx: i }))

const clean = [m('AQUA', 'Vert'), m('GLYCERIN', 'Vert'), m('NIACINAMIDE', 'Vert'), m('PHENOXYETHANOL', 'Jaune')]

const base = {
  productName: 'Gel hydratant',
  scoreLabel: 'Très bien',
  ingredientCount: 4,
  skin: 'grasse' as const,
  restrictions: ['parfum' as const],
  personalized: true,
}

describe('buildOnboardingCompat', () => {
  it('formule propre et adaptée : base qualité + 2 points par actif utile, bons points personnels', () => {
    const c = buildOnboardingCompat({ ...base, score: 16, matches: clean, goals: ['hydrater_profondeur'] })
    expect(c).not.toBeNull()
    // 16/20 = 80, + Glycérine + Niacinamide (2 × 2).
    expect(c!.score).toBe(84)
    expect(c!.tone).toBe('vert')
    expect(c!.personal).toBe(true)
    expect(c!.badPoints).toEqual([])
    expect(c!.goodPoints).toEqual([
      'Glycérine, pour ton objectif « une peau bien hydratée »',
      'Niacinamide, pour resserrer les pores de ta peau grasse',
      "Sans parfum, comme tu l'as demandé",
    ])
  })

  it('ce qu’elle évite et ce qui gêne sa peau font baisser le score, sont cités à surveiller, jamais en bon point', () => {
    const matches = [...clean, m('PARFUM', 'Jaune', ['parfum-synthese']), m('ALCOHOL DENAT.', 'Jaune', ['alcool'])]
    const c = buildOnboardingCompat({ ...base, score: 16, matches, ingredientCount: 6 })!
    // 80 + 4 (actifs) - 5 (alcool pour peau grasse) - 8 (parfum évité).
    expect(c.score).toBe(71)
    expect(c.badPoints).toEqual([
      'Contient du parfum, que tu veux éviter',
      'Alcohol denat. : peut relancer la brillance de ta peau grasse',
    ])
    expect(c.goodPoints.join(' ')).not.toMatch(/parfum|surveille/i)
    expect(c.goodPoints[0]).toBe('Glycérine, pour hydrater ta peau grasse')
  })

  it('plafond couleurs : un ingrédient rouge limite le score à 59, et il est nommé', () => {
    const c = buildOnboardingCompat({ ...base, score: 19, matches: [...clean, m('METHYLPARABEN', 'Rouge', ['paraben'])] })!
    expect(c.score).toBe(59)
    expect(c.badPoints).toEqual(['1 ingrédient noté rouge : Methylparaben'])
    expect(c.goodPoints).not.toContain('Aucun ingrédient noté rouge')
    expect(c.goodPoints.join(' ')).not.toMatch(/orange ou rouge/)
  })

  it('sans consentement : score de la formule seule, aucun point personnel', () => {
    const c = buildOnboardingCompat({ ...base, score: 16, matches: clean, personalized: false })!
    expect(c.score).toBe(80)
    expect(c.personal).toBe(false)
    expect(c.badPoints).toEqual([])
    expect(c.goodPoints.join(' ')).not.toMatch(/ta peau|tu le veux|objectif/)
    expect(c.goodPoints[0]).toBe('Glycérine, pour hydrater la peau')
  })

  it('liste illisible : rien d’inventé, ni bon ni mauvais point', () => {
    const c = buildOnboardingCompat({ ...base, score: 14, matches: [], personalized: false, restrictions: [] })!
    expect(c.score).toBe(70)
    expect(c.goodPoints).toEqual([])
    expect(c.badPoints).toEqual([])
  })

  it('pas de note catalogue : pas de score', () => {
    expect(buildOnboardingCompat({ ...base, score: null, matches: clean })).toBeNull()
  })

  it('jamais plus de 3 bons points', () => {
    const c = buildOnboardingCompat({ ...base, score: 18, matches: clean, restrictions: ['parfum', 'sulfates'] })!
    expect(c.goodPoints.length).toBeLessThanOrEqual(3)
  })
})

describe('buildOnboardingCompat : ce qui ne va pas pour elle (12/12/2026)', () => {
  // Lait corps courant : alcool, parfum, deux conservateurs notés rouge.
  const bodyLotion = list(
    m('AQUA', 'Vert'),
    m('GLYCERIN', 'Vert'),
    m('ALCOHOL DENAT.', 'Jaune', ['alcool']),
    m('CETEARYL ALCOHOL', 'Vert'),
    m('PARFUM', 'Jaune', ['parfum-synthese']),
    m('LINALOOL', 'Orange', ['allergene-parfumant']),
    m('METHYLISOTHIAZOLINONE', 'Rouge', [], 'methylisothiazolinone'),
    m('BHT', 'Rouge'),
  )

  it('peau sèche qui évite le parfum : du plus personnel au plus général, 3 au plus', () => {
    const c = buildOnboardingCompat({
      ...base,
      productName: 'Lait corps',
      score: 12,
      matches: bodyLotion,
      ingredientCount: 8,
      skin: 'seche',
      goals: ['hydrater_profondeur'],
    })!
    expect(c.badPoints).toEqual([
      'Contient du parfum, que tu veux éviter',
      'Alcohol denat. : peut assécher encore plus ta peau sèche',
      '2 ingrédients notés rouge : Methylisothiazolinone, BHT',
    ])
    // 60 + 2 (glycérine) - 5 (alcool, peau sèche) - 8 (parfum évité) ; plafond rouge 59 sans effet.
    expect(c.score).toBe(49)
    expect(c.label).toBe('Peu adapté')
    // 5 lignes en tout au plus : le bon point reste, honnête.
    expect(c.goodPoints).toEqual(['Glycérine, pour ton objectif « une peau bien hydratée »'])
  })

  it('peau sensible : l’ingrédient qu’elle a nommé passe en premier, rien n’est répété sous une autre forme', () => {
    const showerGel = list(
      m('AQUA', 'Vert'),
      m('SODIUM LAURETH SULFATE', 'Jaune', ['sulfate']),
      m('PARFUM', 'Jaune', ['parfum-synthese']),
      m('METHYLISOTHIAZOLINONE', 'Rouge', [], 'methylisothiazolinone'),
      m('LIMONENE', 'Orange', ['allergene-parfumant']),
    )
    const c = buildOnboardingCompat({
      ...base,
      productName: 'Gel douche',
      score: 11,
      matches: showerGel,
      ingredientCount: 5,
      skin: 'sensible',
      avoidIngredients: [{ slug: 'methylisothiazolinone', name: 'METHYLISOTHIAZOLINONE' }],
    })!
    // Parfum et Methylisothiazolinone sont aussi surveillés pour une peau
    // sensible, et notés rouge / orange : déjà cités, ils ne reviennent pas.
    expect(c.badPoints).toEqual([
      'Contient Methylisothiazolinone, que tu veux éviter',
      'Contient du parfum, que tu veux éviter',
    ])
  })

  it('sans « Parfum » dans la liste, on nomme l’ingrédient que personne ne reconnaît', () => {
    const c = buildOnboardingCompat({
      ...base,
      score: 16,
      matches: list(...clean, m('LINALOOL', 'Jaune', ['allergene-parfumant'])),
      skin: 'normale',
    })!
    expect(c.badPoints[0]).toBe('Contient du parfum (Linalool), que tu veux éviter')
  })

  it('plusieurs familles évitées : une seule ligne', () => {
    const c = buildOnboardingCompat({
      ...base,
      score: 15,
      matches: list(m('AQUA', 'Vert'), m('SODIUM LAURYL SULFATE', 'Jaune', ['sulfate']), m('PARFUM', 'Jaune', ['parfum-synthese'])),
      restrictions: ['parfum', 'sulfates'],
      skin: 'normale',
    })!
    expect(c.badPoints[0]).toBe('Contient du parfum et des sulfates, que tu veux éviter')
  })

  it('peau grasse qui évite les silicones', () => {
    const c = buildOnboardingCompat({
      ...base,
      score: 15,
      matches: list(
        m('AQUA', 'Vert'),
        m('ISOPROPYL MYRISTATE', 'Jaune'),
        m('DIMETHICONE', 'Jaune', ['silicone']),
        m('NIACINAMIDE', 'Vert'),
      ),
      restrictions: ['silicones'],
    })!
    expect(c.badPoints).toEqual([
      'Contient des silicones (Dimethicone), que tu veux éviter',
      'Isopropyl Myristate : peut boucher les pores de ta peau grasse',
    ])
  })

  it('peau sèche et sensible : le parfum est surveillé avec sa vraie raison', () => {
    const c = buildOnboardingCompat({
      ...base,
      score: 15,
      matches: list(m('AQUA', 'Vert'), m('PARFUM', 'Jaune', ['parfum-synthese'])),
      skin: 'seche',
      sensitive: true,
      restrictions: [],
    })!
    expect(c.badPoints).toEqual(["Parfum : cause fréquente d'allergie, et ta peau réagit vite"])
  })

  it('sans consentement : seulement des faits sur le produit (rouge, puis orange)', () => {
    const cream = list(
      m('AQUA', 'Vert'),
      m('GLYCERIN', 'Vert'),
      m('CYCLOPENTASILOXANE', 'Orange', ['silicone']),
      m('BHT', 'Rouge'),
      m('PEG-40 HYDROGENATED CASTOR OIL', 'Orange'),
      m('PARFUM', 'Jaune', ['parfum-synthese']),
      m('DISODIUM EDTA', 'Orange'),
    )
    const c = buildOnboardingCompat({ ...base, score: 13, matches: cream, ingredientCount: 7, personalized: false })!
    expect(c.personal).toBe(false)
    expect(c.badPoints).toEqual([
      '1 ingrédient noté rouge : BHT',
      '3 ingrédients notés orange : Cyclopentasiloxane, PEG-40 Hydrogenated Castor Oil…',
    ])
    expect(c.badPoints.join(' ')).not.toMatch(/tu veux|ta peau|tes joues/)
  })

  it('3 points à surveiller au plus, 5 lignes en tout, sans tiret long ni demi-tiret', () => {
    const cases = [
      { skin: 'seche' as const, restrictions: ['parfum' as const] },
      { skin: 'sensible' as const, restrictions: ['parfum' as const, 'alcool' as const] },
      { skin: 'mixte' as const, restrictions: [] },
      { skin: 'inconnu' as const, restrictions: [] },
    ]
    for (const k of cases) {
      for (const personalized of [true, false]) {
        const c = buildOnboardingCompat({ ...base, ...k, personalized, score: 12, matches: bodyLotion, ingredientCount: 8 })!
        expect(c.badPoints.length).toBeLessThanOrEqual(3)
        expect(c.badPoints.length + c.goodPoints.length).toBeLessThanOrEqual(5)
        for (const line of [...c.badPoints, ...c.goodPoints]) expect(line).not.toMatch(/[\u2013\u2014]/)
      }
    }
  })
})
