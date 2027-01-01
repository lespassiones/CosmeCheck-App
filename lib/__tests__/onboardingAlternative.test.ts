/**
 * « J'ai trouvé mieux pour toi » : le choix des remplaçants, sans réseau.
 *
 * Ce qui ne doit jamais régresser : un remplaçant ne contient jamais ce que la
 * personne évite, il fait vraiment mieux que son produit, et le premier, montré en
 * entier, est une marque qu'elle peut trouver. L'usage : `sameUse.test.ts`.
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
  NOTED_GAIN,
  compatFor,
  containsAvoided,
  isFrenchEan,
  isShowable,
  keepBetter as garder,
  readsInFrench,
  secondShelf,
  shelvesFor,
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
  items: items.map((m, i) => ({
    position: i + 1,
    input: m.input_token,
    slug: m.slug ?? null,
    name: m.name ?? null,
    colorRating: (m.color_rating ?? null) as 'Vert' | null,
    tags: m.tags ?? null,
  })),
  doubts: [],
  firm: true,
})
/** Des produits déjà analysés : leur fiche garde la note écrite dans l'essai. */
const keepBetter = (p: Parameters<typeof garder>[0]) =>
  garder({
    ...p,
    read: p.read.map((r) => ({
      ...r,
      read: { ...r.read, sheet: { note: r.product.score, catalogCategory: p.draft.scanned?.category } },
    })),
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
  it('ni l’image « pas de photo », ni un bidon de plusieurs litres', () => {
    expect(isShowable(product({ imageUrl: 'https://i.touslesprix.com/300/nophoto.jpg' }))).toBe(false)
    expect(isShowable(product({ name: 'Gel douche neutre 5 L' }))).toBe(false)
    expect(isShowable(product({ name: 'Gel moussant neutre - 1 L' }))).toBe(true)
  })
  it('un nom qui se lit ici', () => {
    expect(readsInFrench({ ean: '4005900000010', name: 'Crème mains réparatrice' })).toBe(true)
    expect(readsInFrench({ ean: '3600550000010', name: 'Hydra Zen' })).toBe(true)
    expect(readsInFrench({ ean: '4005900000010', name: 'Duschgel Aloe Vera' })).toBe(false)
    expect(readsInFrench({ ean: '8400000000010', name: 'Crema de Ducha' })).toBe(false)
  })
})

describe('les rayons où chercher', () => {
  const bath = 'hygiene-du-corps/produit-de-bain'
  it('un produit rangé dans la famille se cherche aussi dans son vrai rayon', () => {
    const shelves = shelvesFor({ kind: 'exact', value: bath }, { name: "Douche huile précieuse à l'huile d'argan", category: bath })
    expect(shelves).toContain(`${bath}/gel-douche`)
    expect(shelves).toContain(bath)
  })
  it('un rayon précis se lit seul', () => {
    const shampoo = 'coiffure/shampooing/shampooing-classique'
    expect(shelvesFor({ kind: 'exact', value: shampoo }, { name: 'Shampooing doux', category: shampoo })).toEqual([shampoo])
  })
  it('une fiche rangée un cran plus bas que les autres se cherche aussi avec elles, et jamais deux fois', () => {
    // « Nivea Sun » (01/01/2027) : 90 produits regardés dans le petit rayon, aucune marque connue.
    for (const [big, small, name] of [
      ['produit-solaire/creme-solaire', 'produit-solaire/creme-solaire/creme-solaire', 'sun'],
      ['hygiene-dentaire/dentifrice-adulte', 'hygiene-dentaire/dentifrice-adulte/dentifrice', 'Dentifrice menthe'],
    ] as const) {
      expect(shelvesFor({ kind: 'exact', value: small }, { name, category: small })).toEqual([small, big])
      expect(shelvesFor({ kind: 'exact', value: big }, { name, category: big })).toEqual([small, big])
    }
  })
})

describe('où regarder quand son rayon n’a rien', () => {
  const second = (name: string, category: string) => secondShelf({ name, category })
  const face = 'soin-du-corps-et-visage/creme-hydratante/creme-visage'
  it('là où son nom le range', () => {
    expect(second('Crème mains réparatrice', face)).toMatch(/mains/)
    expect(second('Dream Long Sérum Lissage de Rêve', 'coiffure/soin-capillaire/lissage-capillaire')).toMatch(/^coiffure\/soin-capillaire\/.*serum/)
    expect(second('Lotion Tonique Purifiante', 'soin-du-corps-et-visage/soin-acne-et-imperfection')).toMatch(/tonique-visage$/)
    expect(second('Shampooing nutrition', 'coiffure/shampooing/shampooing-cheveux-secs')).toMatch(/^coiffure\/shampooing\//)
  })
  it('un solaire parmi les crèmes de jour ou les huiles de bronzage : le rayon des solaires', () => {
    expect(second('Huile Solaire SPF 30', 'produit-solaire/huile-de-bronzage')).toBe('produit-solaire/creme-solaire')
    expect(second('Fluide Invisible SPF 50+', face)).toBe('produit-solaire/creme-solaire')
    // Il y est déjà.
    expect(second('Fluide Invisible SPF 50+', 'produit-solaire/creme-solaire')).toBeNull()
    expect(second('Fluide Invisible SPF 50+', 'produit-solaire/creme-solaire/creme-solaire')).toBeNull()
  })
  it('jamais d’un enfant à un adulte, ni des cheveux à la peau', () => {
    expect(second('Crème mains bébé', face)).toBeNull()
    expect(second('Crème lavante', 'soin-et-hygiene-bebe/soin-bebe')).toBeNull()
    expect(second('Crème visage', 'coiffure/soin-capillaire/serum-capillaire') ?? 'coiffure/').toMatch(/^coiffure\//)
    expect(second('Dentifrice', 'hygiene-dentaire/dentifrice-adulte')).toBeNull()
    expect(secondShelf({ name: 'Crème', category: null })).toBeNull()
  })
})

describe('présélection', () => {
  it('une douche « surgras » se lit comme une crème : son nom dit qu’elle lave', () => {
    const shower = { ...scanned, name: 'Douche Surgras au Karité', ingredientsText: 'Aqua, Glycerin, Cetearyl Alcohol, Butyrospermum Parkii Butter, Cetyl Palmitate', category: 'hygiene-du-corps/produit-de-bain/gel-douche' }
    const gel = product({ brand: 'Bepanthen', name: 'Gel Lavant Corps Doux', ingredientsText: 'Aqua, Coco-Glucoside, Cocamidopropyl Betaine, Glycerin, Panthenol' })
    expect(shortlist({ candidates: [gel], mine: shower, exclusion: nothingAvoided }).map((p) => p.brand)).toEqual(['Bepanthen'])
  })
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
  it('une marque inconnue dans une autre langue ne compte pas : elle ne la trouvera pas', () => {
    const list = shortlist({
      candidates: [
        product({ ean: '8400000000010', brand: 'Lejos', name: 'Crema facial hidratante', score: 20 }),
        product({ ean: '4005900000010', brand: 'Nivea', name: 'Gesichtscreme mit Aloe', score: 17 }),
      ],
      mine: scanned,
      exclusion: nothingAvoided,
    })
    expect(list.map((p) => p.brand)).toEqual(['Nivea'])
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
    const read = [{ product: product({ brand: 'Avène', score: 20 }), read: parfum }]
    expect(keepBetter({ draft: draft({ restrictions: ['parfum'] }), mine: 20, read })).toEqual([])
    expect(keepBetter({ draft: draft(), mine: 20, read })).toHaveLength(1)
  })
  it('deux ingrédients rouges lus dans la liste font tomber une note trop belle', () => {
    const rouges = lu([...good, match('METHYLPARABEN', 'methylparaben', [], 'Rouge'), match('BHA', 'bha', [], 'Rouge')])
    const avene = product({ brand: 'Avène', score: 20 })
    expect(keepBetter({ draft: draft(), mine: 20, read: [{ product: avene, read: rouges }] })).toEqual([])
  })
  it('une composition illisible ne se propose pas : on n’affirme rien', () => {
    const avene = product({ brand: 'Avène' })
    expect(keepBetter({ draft: draft(), mine: 20, read: [{ product: avene, read: { ...lu(good), ok: false } }] })).toEqual([])
  })
})

describe('vraiment mieux', () => {
  const read = [{ product: product({ brand: 'Avène' }), read: lu(good) }]
  it(`au moins ${GOOD_FOR_YOU} et ${MIN_GAIN} points de plus que le sien`, () => {
    const [found] = keepBetter({ draft: draft(), mine: 40, read })
    expect(found.score).toBeGreaterThanOrEqual(GOOD_FOR_YOU)
    expect(keepBetter({ draft: draft(), mine: found.score - MIN_GAIN + 1, read })).toEqual([])
    expect(keepBetter({ draft: draft(), mine: found.score - MIN_GAIN, read })).toHaveLength(1)
  })
  it('dit en quoi il l’aide, s’il y en a beaucoup, et s’il tient la même promesse', () => {
    const [found] = keepBetter({ draft: draft({ promise: 'hydrate' }), mine: 40, read })
    expect(found.goodPoints[0]).toBe('Pour tes boutons : niacinamide, un des ingrédients principaux')
    expect(found.promise).toBe('Pour hydrater, il a de quoi : glycérine, un des ingrédients principaux.')
    expect(found.goodPoints.length).toBeLessThanOrEqual(3)
  })
  it('sans accord santé : sa note, sans rien de personnel', () => {
    const refused = draft({ consent: { granted: false, at: 'x', version: 1 } })
    const compat = compatFor(refused, { name: 'Crème', score: 18, category: scanned.category }, lu(good))
    expect(compat?.personal).toBe(false)
    expect(JSON.stringify(compat)).not.toMatch(/boutons|peau mixte/)
  })
})

describe('ce qu’on cherche sur une fiche', () => {
  const read = [{ product: product({ brand: 'Avène' }), read: lu(good) }]
  const [hers] = keepBetter({ draft: draft(), mine: 0, read })

  it('`also` : le sien lui va déjà, 70 suffit, sans jamais avoir à faire mieux', () => {
    expect(keepBetter({ draft: draft(), mine: 100, read, aim: 'also' }).map((b) => b.score)).toEqual([hers.score])
    expect(keepBetter({ draft: draft(), mine: 100, read, aim: 'better' })).toEqual([])
    const weak = [{ product: product({ brand: 'Avène', score: 12 }), read: lu(good) }]
    expect(keepBetter({ draft: draft(), mine: 100, read: weak, aim: 'also' })).toEqual([])
  })
  it('`rated` : la note du produit, sans rien lire de ses réponses', () => {
    const [found] = keepBetter({ draft: draft(), mine: 40, read, aim: 'rated' })
    // 18 sur 20 : le même « 90 » pour tout le monde.
    expect(found.score).toBe(90)
    expect(keepBetter({ draft: draft({ skinTest: 'seche', concerns: ['rougeurs'] }), mine: 40, read, aim: 'rated' })[0].score).toBe(90)
    expect(JSON.stringify([found.label, found.goodPoints])).not.toMatch(/pour toi|te va|boutons|peau mixte/i)
    expect(found.helps).toEqual([])
  })
  it('`rated` : « mieux noté » veut un point sur vingt de plus', () => {
    expect(keepBetter({ draft: draft(), mine: 90 - NOTED_GAIN, read, aim: 'rated' })).toHaveLength(1)
    expect(keepBetter({ draft: draft(), mine: 90 - NOTED_GAIN + 1, read, aim: 'rated' })).toEqual([])
  })
  it('ce qu’elle évite reste écarté dans les trois cas', () => {
    const parfum = [{ product: product({ brand: 'Avène', score: 20 }), read: lu([...good, match('PARFUM', 'parfum', ['parfum-synthese'], 'Jaune')]) }]
    for (const aim of ['better', 'also', 'rated'] as const) {
      expect(keepBetter({ draft: draft({ restrictions: ['parfum'] }), mine: 20, read: parfum, aim })).toEqual([])
    }
  })
  it('ses soucis, seulement quand la liste a un ingrédient connu pour eux', () => {
    expect(hers.helps).toEqual(['acne'])
    expect(keepBetter({ draft: draft({ concerns: [] }), mine: 0, read })[0].helps).toEqual([])
    const plainCream = [{ product: product({ brand: 'Avène' }), read: lu([good[0], good[1], good[3]]) }]
    expect(keepBetter({ draft: draft(), mine: 0, read: plainCream })[0].helps).toEqual([])
  })
})

describe('le premier, montré en entier', () => {
  const read = (...products: Partial<AlternativeProduct>[]) =>
    products.map((p, i) => ({ product: product({ ean: `36005500001${10 + i}`, ...p }), read: lu(good) }))
  const first = (d: OnboardingDraft, list: ReturnType<typeof read>) => keepBetter({ draft: d, mine: 20, read: list })[0]

  it('est une marque qu’elle connaît, même si une inconnue fait mieux', () => {
    const list = read({ brand: 'Inventée', score: 20 }, { brand: 'Avène', score: 17 })
    const all = keepBetter({ draft: draft(), mine: 20, read: list })
    expect(all[0].brand).toBe('Avène')
    expect(all).toHaveLength(2)
  })
  it('sans marque connue, on se tait', () => {
    expect(keepBetter({ draft: draft(), mine: 20, read: read({ brand: 'Inventée', score: 20 }) })).toEqual([])
  })
  it('dit dans son nom qu’il sert à la même chose', () => {
    expect(first(draft(), read({ brand: 'Avène', name: 'Hydrance', score: 20 }, { brand: 'Nuxe', score: 17 })).brand).toBe('Nuxe')
    // Du bicarbonate à la place d'un dentifrice : une grande marque ne suffit pas.
    const paste = draft({ scanned: { ...scanned, name: 'Dentifrice en pastille', category: 'hygiene-dentaire/dentifrice' } })
    expect(keepBetter({ draft: paste, mine: 20, read: read({ brand: 'Avène', name: 'Bicarbonate de sodium', score: 20 }) })).toEqual([])
  })
  it('a une photo nette quand deux se valent', () => {
    const neat = 'https://incibeauty.com/photos/products/large/a.jpg'
    expect(first(draft(), read({ brand: 'Avène' }, { brand: 'Nuxe', imageUrl: neat })).brand).toBe('Nuxe')
  })
  it('ne s’adresse pas à l’autre peau', () => {
    const dry = draft({ skinTest: 'seche', concerns: ['secheresse'] })
    const list = read({ brand: 'Avène', name: 'Crème matifiante peaux grasses' }, { brand: 'Nuxe', score: 17 })
    expect(first(dry, list).brand).toBe('Nuxe')
  })
  it('n’a pas le sulfate que le verdict vient de reprocher au sien', () => {
    const sulfate = lu([match('AQUA', 'aqua'), match('SODIUM LAURETH SULFATE', 'sodium-laureth-sulfate', ['sulfate']), ...good.slice(1)])
    const list = [{ product: product({ brand: 'Avène', score: 20 }), read: sulfate }]
    expect(keepBetter({ draft: draft({ promise: 'doux' }), mine: 20, read: list })).toEqual([])
    expect(keepBetter({ draft: draft({ promise: 'hydrate' }), mine: 20, read: list })).toHaveLength(1)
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
