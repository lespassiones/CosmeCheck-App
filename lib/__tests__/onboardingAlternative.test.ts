/**
 * « J'ai trouvé mieux pour toi » : le choix des remplaçants, sans réseau.
 *
 * Ce qui ne doit jamais régresser : un remplaçant ne contient jamais ce que la
 * personne évite, il fait vraiment mieux que son produit, et il sert à la même chose.
 */
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}))
jest.mock('@/lib/supabase/client', () => ({ db: jest.fn(), supabase: {} }))

import { buildExclusionSet, type AlternativeProduct } from '@/lib/analysis/alternativesFilter'
import {
  GOOD_FOR_YOU,
  MIN_GAIN,
  compatFor,
  containsAvoided,
  isForSomethingElse,
  isFrenchEan,
  isShowable,
  keepBetter,
  kindOf,
  shortlist,
} from '@/lib/onboarding/alternative'
import { emptyDraft, withProduct, type OnboardingDraft, type ScannedProduct } from '@/lib/onboarding/draft'
import { productPart, skinFor } from '@/lib/onboarding/product'
import { eanForms, type IngredientRead } from '@/lib/onboarding/productLookup'
import type { MatchedIngredient } from '@/lib/onboarding/verdict'

const CREAM = 'Aqua, Glycerin, Cetearyl Alcohol, Niacinamide, Panthenol'
const product = (patch: Partial<AlternativeProduct> = {}): AlternativeProduct => ({
  ean: '3600550000010',
  brand: 'Marque A',
  name: 'Crème hydratante visage',
  imageUrl: 'https://exemple.test/a.jpg',
  score: 18,
  scoreLabel: 'Excellent',
  scoreTone: 'vert',
  countTotal: 5,
  ingredientsText: CREAM,
  countOrange: 0,
  countRouge: 0,
  ...patch,
})
const scanned: ScannedProduct = {
  ean: '3600550999999',
  brand: 'Marque Z',
  name: 'Crème hydratante',
  imageUrl: null,
  ingredientsText: 'Aqua, Parfum, Alcohol Denat.',
  score: 9,
  scoreLabel: 'Moyen',
  category: 'soin-du-visage/hydratant',
}
const draft = (patch: Partial<OnboardingDraft> = {}): OnboardingDraft => ({
  ...emptyDraft(new Date('2026-12-31T10:00:00Z')),
  consent: { granted: true, at: '2026-12-31T10:00:00Z', version: 1 },
  scanned,
  skinTest: 'mixte',
  concerns: ['acne'],
  ...patch,
})
const match = (name: string, slug: string, tags: string[] = [], color = 'Vert'): MatchedIngredient => ({
  input_token: name.toLowerCase(),
  position_idx: 0,
  name,
  slug,
  color_rating: color,
  tags,
  match_kind: 'exact',
})
/** Une composition lue : ses ingrédients, dans l'ordre. */
const lu = (items: MatchedIngredient[]): IngredientRead => ({
  ok: true,
  count: items.length,
  matches: items,
  list: items.map((m, i) => ({ position: i + 1, slug: m.slug ?? null, name: m.name ?? '', tags: m.tags ?? [], rating: m.color_rating })),
})
const good = [
  match('AQUA', 'aqua'),
  match('GLYCERIN', 'glycerin'),
  match('NIACINAMIDE', 'niacinamide'),
  match('PANTHENOL', 'panthenol'),
]
const nothingAvoided = buildExclusionSet({
  restrictions: { families: [], ingredients: [] },
  familyIngredientNames: [],
  allergiesFreeform: null,
})

describe('une fiche qu’on peut montrer', () => {
  it('une image, une marque, un vrai nom, une composition', () => {
    expect(isShowable(product())).toBe(true)
    expect(isShowable(product({ imageUrl: null }))).toBe(false)
    expect(isShowable(product({ brand: 'Inconnue' }))).toBe(false)
    expect(isShowable(product({ name: 'Nom en cours de création' }))).toBe(false)
    expect(isShowable(product({ name: 'Crème hydratante 3 ml' }))).toBe(false)
    expect(isShowable(product({ name: 'Crème hydratante 50 ml' }))).toBe(true)
    expect(isShowable(product({ ingredientsText: '' }))).toBe(false)
  })
})

describe('même usage que le sien', () => {
  it('ni bébé, ni homme, ni yeux, ni peeling, sauf si le sien en est un', () => {
    for (const other of [
      'Crème bébé douce',
      'Men Energizing cream',
      'Contour des yeux',
      'Peeling AHA 30 %',
      'Crème solaire SPF 50',
      'Coffret hydratation visage',
      'Base micellaire concentrée',
      'Lotion super éclaircissante',
      'Gel lavant tatouage',
    ])
      expect(isForSomethingElse(other, 'Crème hydratante')).toBe(true)
    expect(isForSomethingElse('Crème hydratante riche', 'Crème hydratante')).toBe(false)
    expect(isForSomethingElse('Lait bébé', 'Crème bébé')).toBe(false)
  })
  it('le genre se lit dans le nom', () => {
    expect(kindOf('Gel douche surgras')).toBe('nettoyant')
    expect(kindOf('Shampooing doux')).toBe('shampooing')
    expect(kindOf('Après-shampooing nourrissant')).toBe('apres-shampooing')
    expect(kindOf('Crème mains')).toBe('creme')
    expect(kindOf('Nivea')).toBeNull()
  })
})

describe('présélection', () => {
  it('jamais le même produit, jamais deux fois la même marque, jamais une note moyenne', () => {
    const list = shortlist({
      candidates: [
        product({ ean: scanned.ean ?? '', brand: 'Marque B' }),
        product({ ean: '3600550000028', brand: 'Marque A', name: 'Crème riche' }),
        product(),
        product({ ean: '3600550000035', brand: 'Marque C', score: 12 }),
        product({ ean: '3600550000042', brand: 'Marque D' }),
      ],
      mine: scanned,
      exclusion: nothingAvoided,
    })
    expect(list.map((p) => p.brand)).toEqual(['Marque A', 'Marque D'])
  })
  it('une marque qu’on trouve en rayon passe devant, sans changer son score', () => {
    const list = shortlist({
      candidates: [product({ ean: '8809999999999', brand: 'Loin', score: 20 }), product({ brand: 'Avène', score: 17 })],
      mine: scanned,
      exclusion: nothingAvoided,
    })
    expect(list.map((p) => [p.brand, p.score])).toEqual([['Avène', 17], ['Loin', 20]])
  })
  it('deux gammes de la même maison ne font pas deux pistes', () => {
    const list = shortlist({
      candidates: [
        product({ brand: 'Nivea' }),
        product({ ean: '3600550000035', brand: 'Nivea Naturally Good' }),
        product({ ean: '3600550000042', brand: 'SVR' }),
        product({ ean: '3600550000059', brand: 'Laboratoire SVR' }),
      ],
      mine: scanned,
      exclusion: nothingAvoided,
    })
    expect(list).toHaveLength(2)
  })
  it('le code français se reconnaît, avec ou sans zéro devant', () => {
    expect(isFrenchEan('3600550000010')).toBe(true)
    expect(isFrenchEan('4005900000010')).toBe(false)
    expect(isFrenchEan('360055000001')).toBe(false)
  })
})

describe('ce qu’elle évite', () => {
  const parfum = lu([...good, match('PARFUM', 'parfum', ['parfum-synthese'], 'Jaune')])
  it('une famille cochée ou un ingrédient nommé, lu dans la composition', () => {
    expect(containsAvoided(parfum.matches, { restrictions: ['parfum'], restrictionIngredients: [] })).toBe(true)
    expect(containsAvoided(parfum.matches, { restrictions: [], restrictionIngredients: [] })).toBe(false)
    expect(
      containsAvoided(good, { restrictions: [], restrictionIngredients: [{ slug: 'glycerin', name: 'Glycerin' }] }),
    ).toBe(true)
  })
  it('n’est jamais proposé, même très bien noté', () => {
    const read = [{ product: product({ score: 20 }), read: parfum }]
    expect(keepBetter({ draft: draft({ restrictions: ['parfum'] }), mine: 20, read })).toEqual([])
    expect(keepBetter({ draft: draft(), mine: 20, read })).toHaveLength(1)
  })
  it('deux ingrédients rouges lus dans la liste font tomber une note trop belle', () => {
    const rouges = lu([...good, match('METHYLPARABEN', 'methylparaben', [], 'Rouge'), match('BHA', 'bha', [], 'Rouge')])
    expect(keepBetter({ draft: draft(), mine: 20, read: [{ product: product({ score: 20 }), read: rouges }] })).toEqual([])
  })
  it('une composition illisible ne se propose pas : on n’affirme rien', () => {
    expect(keepBetter({ draft: draft(), mine: 20, read: [{ product: product(), read: { ...lu(good), ok: false } }] })).toEqual([])
  })
})

describe('vraiment mieux', () => {
  const read = [{ product: product(), read: lu(good) }]
  it(`au moins ${GOOD_FOR_YOU} et ${MIN_GAIN} points de plus que le sien`, () => {
    const [found] = keepBetter({ draft: draft(), mine: 40, read })
    expect(found.score).toBeGreaterThanOrEqual(GOOD_FOR_YOU)
    expect(keepBetter({ draft: draft(), mine: found.score - MIN_GAIN + 1, read })).toEqual([])
    expect(keepBetter({ draft: draft(), mine: found.score - MIN_GAIN, read })).toHaveLength(1)
  })
  it('dit en quoi il l’aide, avec sa place dans la liste, et s’il tient la même promesse', () => {
    const [found] = keepBetter({ draft: draft({ promise: 'hydrate' }), mine: 40, read })
    expect(found.goodPoints[0]).toBe('Pour tes boutons : niacinamide, 3e sur 4')
    expect(found.promise).toBe('Pour hydrater, il a de quoi : glycérine, 2e sur 4.')
    expect(found.goodPoints.length).toBeLessThanOrEqual(3)
  })
  it('sans accord santé : sa note, sans rien de personnel', () => {
    const refused = draft({ consent: { granted: false, at: 'x', version: 1 } })
    const compat = compatFor(refused, { name: 'Crème', score: 18, scoreLabel: 'Excellent', category: scanned.category }, lu(good))
    expect(compat?.personal).toBe(false)
    expect(JSON.stringify(compat)).not.toMatch(/boutons|peau mixte/)
  })
})

describe('la peau que le produit touche', () => {
  it('un gel douche regarde le corps, une crème le visage, un shampooing aucune', () => {
    const d = draft({ skinTest: 'mixte', skinSensitive: true, bodySkin: 'tres_seche' })
    expect(skinFor(d, 'visage')).toEqual({ skin: 'mixte', sensitive: true })
    expect(skinFor(d, 'corps')).toEqual({ skin: 'seche', sensitive: false })
    expect(skinFor(d, 'cheveux')).toEqual({ skin: null, sensitive: false })
    expect(skinFor(draft(), 'corps')).toEqual({ skin: 'mixte', sensitive: false })
  })
  it('se lit dans le rayon, sinon dans le nom', () => {
    expect(productPart({ name: 'Lait', category: 'soin-du-corps-et-visage/soin-du-visage' })).toBe('visage')
    expect(productPart({ name: 'Lait', category: 'hygiene-du-corps/gel-douche' })).toBe('corps')
    expect(productPart({ name: 'Crème mains', category: null })).toBe('corps')
    expect(productPart({ name: 'Shampooing doux', category: null })).toBe('cheveux')
    expect(productPart({ name: 'Crème de jour', category: null })).toBe('visage')
  })
})

describe('changer de produit', () => {
  it('efface la promesse, le score et le remplaçant du précédent', () => {
    const patch = withProduct(scanned)
    expect(patch).toMatchObject({ scanned, promise: undefined, better: undefined, compatSummary: undefined })
  })
  it('un code court se cherche aussi sur 13 chiffres, comme le catalogue les range', () => {
    expect(eanForms('123456789012')).toEqual(['123456789012', '0123456789012'])
    expect(eanForms('42269229')).toEqual(['42269229', '0000042269229'])
    expect(eanForms('3600550000010')).toEqual(['3600550000010'])
    expect(eanForms('pas un code')).toEqual([])
  })
})
