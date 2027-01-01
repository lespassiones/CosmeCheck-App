/**
 * Score de compatibilité de l'onboarding (sans compte, sans IA) :
 * même moteur additif que l'app, ce qui ne va pas POUR la personne
 * (12/12/2026) et les bons points, tous vérifiés dans la liste du produit.
 */
import { buildOnboardingCompat as raconter, type CompatInput } from '@/lib/onboarding/compat'
import { RESTRICTION_OPTIONS } from '@/lib/onboarding/content'
import type { MatchedIngredient } from '@/lib/onboarding/verdict'

import { scorePour } from '../../supabase/functions/personal-insights/score'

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

/** Le vrai calcul, pour une crème de visage et la peau de l'essai. */
type Essai = Omit<CompatInput, 'calcul'> & { score: number; scoreLabel?: string | null }
const buildOnboardingCompat = ({ score, scoreLabel: _, ...input }: Essai) => {
  const skinTypeFace = input.skin && input.skin !== 'inconnu' ? input.skin : undefined
  const skin = input.personalized ? { skinTypeFace, concerns: input.sensitive ? ['sensibilite' as const] : undefined } : {}
  return raconter({
    ...input,
    calcul: scorePour({
      produit: { note: score, catalogCategory: 'soin-du-corps-et-visage/creme-hydratante/creme-visage' },
      items: input.matches.map((x, i) => ({
        position: i + 1,
        input: x.input_token,
        slug: x.slug ?? null,
        name: x.name,
        colorRating: x.color_rating as 'Vert' | null,
        tags: x.tags ?? null,
      })),
      personne: {
        skin,
        rempli: skin,
        restrictions: input.personalized
          ? {
              families: input.restrictions.flatMap((k) => RESTRICTION_OPTIONS.find((o) => o.key === k)?.families ?? []),
              ingredients: [...(input.avoidIngredients ?? [])],
            }
          : { families: [], ingredients: [] },
        mots: input.personalized ? (input.avoidWords ?? []) : [],
        deduites: [],
      },
    }),
  })
}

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
    // 80 + 4 (actifs) - 8 (parfum évité). L'alcool se dit, sans retirer de points à une peau grasse : comme le serveur.
    expect(c.score).toBe(76)
    expect(c.badPoints).toEqual([
      'Contient du parfum, que tu veux éviter',
      'Alcool dénaturé (Alcohol denat.) : peut relancer la brillance de ta peau grasse',
    ])
    expect(c.goodPoints.join(' ')).not.toMatch(/parfum|surveille/i)
    expect(c.goodPoints[0]).toBe('Glycérine, pour hydrater ta peau grasse')
  })

  it('plafond couleurs : un ingrédient rouge limite le score à 59, et il est nommé', () => {
    const c = buildOnboardingCompat({ ...base, score: 19, matches: [...clean, m('METHYLPARABEN', 'Rouge', ['paraben'])] })!
    expect(c.score).toBe(59)
    expect(c.badPoints).toEqual(['1 ingrédient noté rouge : parabène (Methylparaben)'])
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
      'Alcool dénaturé (Alcohol denat.) : peut assécher encore plus ta peau sèche',
      '2 ingrédients notés rouge : Methylisothiazolinone, antioxydant de synthèse (BHT)',
    ])
    // 60 + 2 (glycérine) - 5 (alcool, peau sèche) - 8 (parfum) - 8 (allergène de parfum) : comme le serveur.
    expect(c.score).toBe(41)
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
      'Contient ce que tu veux éviter : Methylisothiazolinone',
      'Contient du parfum, que tu veux éviter',
      // Il retire des points : il se dit.
      'Sulfate lavant (Sodium Laureth Sulfate) : à éviter pour ta peau sensible',
    ])
  })

  it('sans « Parfum » dans la liste, on nomme l’ingrédient que personne ne reconnaît', () => {
    const c = buildOnboardingCompat({
      ...base,
      score: 16,
      matches: list(...clean, m('LINALOOL', 'Jaune', ['allergene-parfumant'])),
      skin: 'normale',
    })!
    expect(c.badPoints[0]).toBe('Contient un allergène de parfum (Linalool), que tu veux éviter')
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
      'Corps gras (Isopropyl Myristate) : peut boucher les pores de ta peau grasse',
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
      '1 ingrédient noté rouge : antioxydant de synthèse (BHT)',
      '3 ingrédients notés orange : silicone (Cyclopentasiloxane), PEG-40 Hydrogenated Castor Oil…',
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

describe('buildOnboardingCompat : le nom français d’abord, celui de l’emballage après (01/01/2027)', () => {
  const named = (name: string, color: string, fr: string, more: Partial<MatchedIngredient> = {}): MatchedIngredient => ({
    ...m(name, color),
    translation_fr: fr,
    ...more,
  })

  it('« PEG-40 Hydrogenated Castor Oil » se comprend', () => {
    const c = buildOnboardingCompat({
      ...base,
      score: 15,
      skin: 'normale',
      restrictions: [],
      matches: list(m('AQUA', 'Vert'), named('PEG-40 HYDROGENATED CASTOR OIL', 'Orange', 'Huile de ricin hydrogénée et éthoxylée')),
    })!
    expect(c.badPoints).toEqual([
      '1 ingrédient noté orange : huile de ricin hydrogénée et éthoxylée (PEG-40 Hydrogenated Castor Oil)',
    ])
  })

  it('trois parabènes : un seul nom, avec deux d’entre eux', () => {
    const c = buildOnboardingCompat({
      ...base,
      score: 12,
      skin: 'normale',
      restrictions: [],
      matches: list(
        m('AQUA', 'Vert'),
        m('METHYLPARABEN', 'Rouge', ['paraben']),
        m('PROPYLPARABEN', 'Rouge', ['paraben']),
        m('BUTYLPARABEN', 'Rouge', ['paraben']),
      ),
    })!
    expect(c.badPoints).toEqual(['3 ingrédients notés rouge : parabène (Methylparaben, Propylparaben)…'])
  })

  it('un conservateur très allergisant ne se dit pas deux fois « conservateur »', () => {
    const c = buildOnboardingCompat({
      ...base,
      score: 12,
      skin: 'sensible',
      restrictions: [],
      matches: list(
        m('AQUA', 'Vert'),
        named('METHYLISOTHIAZOLINONE', 'Jaune', 'Methylisothiazolinone', { tags: ['conservateur'] }),
      ),
    })!
    expect(c.badPoints).toEqual(['Conservateur très allergisant (Methylisothiazolinone), et ta peau réagit vite'])
  })
})

describe('buildOnboardingCompat : le verdict ne s’oublie pas (01/01/2027)', () => {
  // La douche huile précieuse de Cottage, 19 ingrédients, sulfate en 2e place.
  const shower = list(
    m('AQUA', 'Vert'),
    m('SODIUM LAURETH SULFATE', 'Jaune', ['sulfate'], 'sodium-laureth-sulfate'),
    m('GLYCERIN', 'Vert'),
    m('PARFUM', 'Jaune', ['parfum-synthese']),
    m('PEG-40 HYDROGENATED CASTOR OIL', 'Orange'),
  )
  const wash = { kind: 'sulfate' as const, slug: 'sodium-laureth-sulfate', position: 2 }
  const input: Essai = { ...base, score: 11, skin: 'seche', sensitive: true, matches: shower, ingredientCount: 19 }

  it('il lave avec un sulfate : dit en premier pour une peau sèche, sans changer la note', () => {
    const said = buildOnboardingCompat({ ...input, wash })!
    const silent = buildOnboardingCompat(input)!
    expect(said.badPoints[0]).toBe('Un sulfate : il lave fort pour ta peau sèche')
    expect(said.badPoints[1]).toBe('Contient du parfum, que tu veux éviter')
    expect(said.score).toBe(silent.score)
    expect(said.badPoints.length).toBeLessThanOrEqual(3)
  })

  it('un vrai savon, et une peau sensible', () => {
    const c = buildOnboardingCompat({
      ...input,
      skin: 'normale',
      wash: { kind: 'savon', slug: 'sodium-palmate', position: 1 },
    })!
    expect(c.badPoints[0]).toBe('Un vrai savon : il lave fort pour ta peau sensible')
  })

  it('rien de plus si sa peau n’a pas de raison d’en souffrir, ou sans son accord', () => {
    for (const k of [{ skin: 'grasse' as const, sensitive: false }, { skin: 'normale' as const, sensitive: false }, { personalized: false }]) {
      const c = buildOnboardingCompat({ ...input, ...k, wash })!
      expect(c.badPoints.join(' ')).not.toContain('il lave fort')
    }
  })

  it('elle évite déjà les sulfates : une seule ligne en parle', () => {
    const c = buildOnboardingCompat({ ...input, restrictions: ['sulfates'], wash })!
    expect(c.badPoints.filter((l) => /sulfate/i.test(l))).toEqual([
      'Contient des sulfates (Sodium Laureth Sulfate), que tu veux éviter',
    ])
  })

  it('« Rien de ce que je surveille » ne suit jamais « il lave avec un sulfate »', () => {
    const c = buildOnboardingCompat({
      ...input,
      skin: 'grasse',
      sensitive: false,
      restrictions: [],
      matches: list(m('AQUA', 'Vert'), m('SODIUM LAURETH SULFATE', 'Jaune', ['sulfate'], 'sodium-laureth-sulfate')),
      wash,
    })!
    expect(c.goodPoints.join(' ')).not.toContain('Rien de ce que je surveille')
  })
})
