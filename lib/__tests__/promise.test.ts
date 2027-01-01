/**
 * La promesse et la pépite, sur 30 vrais produits du catalogue : la famille, la
 * réponse cochée d'avance, ce que dit la liste et la phrase qui surprend.
 */
import { readFileSync } from 'fs'
import { join } from 'path'

import { asksPromise, productFamily, productPart, yours } from '@/lib/onboarding/product'
import { concernLine, promiseKept, readProduct } from '@/lib/onboarding/promiseVerdict'
import {
  answerPromise,
  bannedIn,
  familyOf,
  gem,
  guessPromise,
  howSource,
  HOW_DATE,
  HOW_KNOWN,
  HOW_LIST,
  PROMISE_FOR,
  PROMISE_OPTIONS,
  PROMISE_SAYS,
  type Ing,
  type PromiseKey,
} from '@/lib/onboarding/promise'
import type { MatchedIngredient } from '@/lib/onboarding/verdict'

jest.mock('@/lib/supabase/client', () => ({ db: jest.fn(), supabase: {} }))
import { toIngredientList } from '@/lib/onboarding/productLookup'

type Row = [number, string | null, string, string | null, string[]]
interface Case {
  nom: string
  marque: string | null
  rayon: string | null
  note: number | null
  ingredients: Row[]
  attendu: {
    famille: string
    promesseDevinee: PromiseKey | null
    reponse: { key: string; level: string; title: string; detail: string; cites: { label: string; place: number; main: boolean } | null } | null
    phrase: { kind: string; mood: string; text: string; place: number | null } | null
  }
}
const CASES = JSON.parse(readFileSync(join(__dirname, 'fixtures/promiseCases.json'), 'utf8')) as Case[]
const listOf = (c: Case): Ing[] => c.ingredients.map(([position, slug, name, fr, tags]) => ({ position, slug, name, fr, tags }))

describe('30 vrais produits', () => {
  it.each(CASES.map((c) => [c.nom, c] as const))('%s', (_nom, c) => {
    const list = listOf(c)
    const family = familyOf(c.rayon, c.nom)
    expect(family).toBe(c.attendu.famille)
    const guess = family === 'autre' ? null : guessPromise(c.nom, family)
    expect(guess).toBe(c.attendu.promesseDevinee)
    const answer = guess && family !== 'autre' ? answerPromise(guess, family, list) : null
    if (c.attendu.reponse) expect(answer).toMatchObject(c.attendu.reponse)
    else expect(answer).toBeNull()
    expect(gem(c.nom, family, c.note, list)).toEqual(c.attendu.phrase)
  })
})

describe('ce qu on écrit', () => {
  const spoken: string[] = [HOW_DATE, HOW_KNOWN, HOW_LIST, ...Object.values(PROMISE_SAYS), ...Object.values(PROMISE_FOR)]
  for (const c of CASES) {
    if (c.attendu.phrase) spoken.push(c.attendu.phrase.text)
    if (c.attendu.reponse) spoken.push(c.attendu.reponse.title, c.attendu.reponse.detail)
  }

  it.each(spoken)('%s', (text) => {
    // Un seul pourcentage permis : la règle européenne du « sous 1 % ».
    expect(text.replace('Sous 1 %', '')).not.toMatch(/[—–%]/)
    // « il ne marche pas » n'est permis que nié (« ça ne veut pas dire qu'il ne marche pas »).
    expect(text.replace(/ne veut pas dire qu'il ne marche pas/, '')).not.toMatch(/ne marche pas|absent|illimit|à cause|guéri|soigne/i)
    // La quantité d'abord, la place ensuite : jamais une place toute seule, ni un mot de laboratoire.
    expect(text).not.toMatch(/\d(?:er|e) (?:sur \d|place|ingrédient|position)|\bposition\b|\bdosage\b|en trace|\bINCI\b/)
    if (/sur la liste\)/.test(text)) expect(text).toMatch(/ingrédients principaux .*sur la liste\)|il y en a (très )?peu .*sur la liste\)|c'est normal \(/i)
  })

  it('chaque promesse proposée a sa phrase, et une source officielle qui s ouvre', () => {
    for (const family of ['soin', 'lavant', 'cheveux'] as const) {
      for (const { key } of PROMISE_OPTIONS[family]) {
        if (key === 'autre') continue
        expect(PROMISE_SAYS[key]).toBeTruthy()
        expect(howSource(key, family).url).toMatch(/^https:\/\//)
      }
    }
  })
})

describe('la famille et la partie du corps', () => {
  const p = (name: string, category: string | null = null) => ({ name, category })
  it.each([
    [p('Naturally Good Crème de Jour', 'soin-du-corps-et-visage/creme-hydratante/creme-visage'), 'soin', 'visage'],
    [p('Lait Corps Nutritif', 'soin-du-corps-et-visage/creme-hydratante/hydratant-corps'), 'soin', 'corps'],
    [p('Crème universelle', 'soin-du-corps-et-visage/creme-hydratante/hydratant-visage-et-corps'), 'soin', 'visage'],
    [p('Gel de Douche', 'hygiene-du-corps/produit-de-bain/gel-douche'), 'lavant', 'corps'],
    [p('Crème Mains', 'soin-du-corps-et-visage/soin-des-mains/creme-pour-les-mains'), 'soin', 'corps'],
    [p('Ultra Doux Camomille', 'coiffure/shampooing/shampooing-classique'), 'cheveux', 'cheveux'],
    [p('Coloration', 'coiffure/coloration-capillaire/coloration-capillaire-d-oxydation'), 'autre', 'cheveux'],
    [p('Shampooing sec'), 'cheveux', 'cheveux'],
    [p('Lait pour le corps'), 'soin', 'corps'],
    [p('Huile'), 'soin', 'visage'],
    [p('Eau de parfum', 'parfum/parfum-mixte/eau-de-parfum-mixte'), 'autre', 'visage'],
  ])('%j', (product, family, part) => {
    expect(productFamily(product)).toBe(family)
    expect(productPart(product)).toBe(part)
  })

  it('dit « tes cheveux » pour un shampooing, « ta peau » sinon', () => {
    expect(yours('cheveux')).toBe('tes cheveux')
    expect(yours('corps')).toBe('ta peau')
  })

  it('ne demande pas la promesse d un parfum ni d une liste trop courte', () => {
    expect(asksPromise({ name: 'Crème', category: null, ingredientsText: 'Aqua, Glycerin, Parfum' })).toBe(true)
    expect(asksPromise({ name: 'Eau thermale', category: null, ingredientsText: 'Aqua, Nitrogen' })).toBe(false)
    expect(asksPromise({ name: 'Rouge à lèvres', category: null, ingredientsText: 'Aqua, Glycerin, Parfum' })).toBe(false)
  })
})

describe('la liste, dans l ordre de l emballage', () => {
  const row = (position_idx: number, slug: string | null, match_kind: string | null, extra: Partial<MatchedIngredient> = {}): MatchedIngredient => ({
    input_token: slug ?? 'x',
    position_idx,
    slug,
    name: slug?.toUpperCase() ?? null,
    translation_fr: null,
    color_rating: 'Vert',
    tags: [],
    match_kind,
    ...extra,
  })

  it('garde sa place à un ingrédient non reconnu : « 3e sur la liste » reste vrai', () => {
    const list = toIngredientList(
      [{ raw: 'Aqua' }, { raw: 'Truc inconnu' }, { raw: 'Glycerin' }, { raw: 'Parfum' }],
      [row(3, 'parfum', 'exact'), row(0, 'aqua', 'exact'), row(1, null, null), row(2, 'glycerin', 'exact', { translation_fr: 'Glycérine' })],
    )
    expect(list.map((i) => [i.position, i.slug, i.name])).toEqual([
      [1, 'aqua', 'AQUA'],
      [2, null, 'Truc inconnu'],
      [3, 'glycerin', 'GLYCERIN'],
      [4, 'parfum', 'PARFUM'],
    ])
    expect(answerPromise('hydrate', 'soin', list)?.detail).toContain('(3e sur la liste)')
  })

  it('ne cite jamais un ingrédient seulement deviné', () => {
    const list = toIngredientList([{ raw: 'Hydroquinonne' }], [row(0, 'hydroquinone', 'suggestion')])
    expect(list[0]).toMatchObject({ slug: null, name: 'Hydroquinonne', rating: null })
    expect(bannedIn(list)).toBeNull()
  })
})

describe('le verdict de l écran', () => {
  const list: Ing[] = ['aqua', 'glycerin', 'cetearyl-alcohol', 'alcohol-denat', 'niacinamide', 'parfum'].map((slug, i) => ({
    position: i + 1,
    slug,
    name: slug.toUpperCase(),
    fr: null,
    tags: [],
  }))
  const product = { name: 'Crème hydratante', category: null, score: 12 }

  it('rassemble la promesse, la réponse, la pépite et leurs places', () => {
    const v = readProduct({ product, promise: 'hydrate', list })
    expect(v.says).toBe("Il promet d'hydrater.")
    expect(v.answer?.level).toBe('oui')
    expect(v.answerPlace).toBe(2)
    expect(v.gem?.kind).toBe('alcool')
    expect(v.gemPlace).toBe(4)
    expect(v.banned).toBe(false)
    expect(v.measure).toEqual({ level: 'oui', gem: 'forte', guess: 'kept' })
  })

  it('« Rien de tout ça », ou pas de question : pas de bloc « devant », la pépite reste', () => {
    const none = readProduct({ product, promise: 'autre', list })
    expect([none.says, none.answer, none.source]).toEqual([null, null, null])
    expect(none.gem).not.toBeNull()
    expect(none.measure).toEqual({ level: 'aucune', gem: 'forte', guess: 'changed' })
    expect(readProduct({ product: { ...product, name: 'Baume' }, promise: undefined, list }).measure.guess).toBe('none')
  })

  it('produit interdit : aucune réponse à la promesse, la raison à la place', () => {
    const v = readProduct({ product, promise: 'eclat', list: [...list, { position: 7, slug: 'hydroquinone', name: 'HYDROQUINONE', fr: null, tags: [] }] })
    expect(v.banned).toBe(true)
    expect(v.answer).toBeNull()
    expect(v.gem?.text).toContain('interdit')
    expect(v.measure.level).toBe('aucune')
  })
})

describe('la quantité, en mots', () => {
  /** Une liste de `total` ingrédients sans rien de connu, sauf ceux qu'on y pose. */
  const listWith = (total: number, put: Record<number, string>): Ing[] =>
    Array.from({ length: total }, (_, i) => ({ position: i + 1, slug: put[i + 1] ?? `rien-${i + 1}`, name: put[i + 1] ?? 'X', fr: null, tags: [] }))
  const argan = (total: number, at: number, perfume?: number) =>
    gem("Crème à l'argan", 'soin', 10, listWith(total, { [at]: 'argania-spinosa-kernel-oil', ...(perfume ? { [perfume]: 'parfum' } : {}) }))

  it('« très peu » seulement là où c est sûr : après le parfum, ou en fin de longue liste', () => {
    expect(argan(18, 15, 14)?.text).toBe("L'argan est bien là, mais il y en a très peu (15e sur la liste).")
    expect(argan(18, 8, 7)?.text).toBe("L'argan est bien là, mais il y en a très peu (8e sur la liste).")
    expect(argan(18, 14)?.text).toBe("L'argan est bien là, mais il y en a très peu (14e sur la liste).")
  })

  it('« peu » après le dixième, tant que « très peu » n est pas sûr', () => {
    expect(argan(40, 12, 35)?.text).toBe("L'argan est bien là, mais il y en a peu (12e sur la liste).")
  })

  it('dans les cinq premiers : un des ingrédients principaux', () => {
    expect(argan(18, 3)).toEqual({
      kind: 'vedette-devant',
      mood: 'bon',
      text: "L'argan est bien là, et c'est un des ingrédients principaux (3e sur la liste).",
      place: 3,
    })
  })

  it('entre les deux, rien ne prouve la quantité : ni quantité, ni place, mais le trait se montre', () => {
    const answer = answerPromise('nourrit', 'soin', listWith(24, { 7: 'argania-spinosa-kernel-oil' }))
    expect(answer).toMatchObject({ level: 'oui', detail: "Huile d'argan : un ingrédient connu pour ça.", cites: { place: 7, main: false } })
  })

  it('un actif qui s utilise à petite dose : en trouver peu est normal', () => {
    expect(answerPromise('age', 'soin', listWith(24, { 22: 'retinol' }))).toMatchObject({
      level: 'oui',
      detail: "Rétinol : un ingrédient connu pour ça. Il y en a peu, c'est normal (22e sur la liste).",
    })
  })

  it('le remplaçant et ses soucis parlent pareil', () => {
    const main = listWith(20, { 2: 'glycerin', 4: 'niacinamide' })
    expect(promiseKept('hydrate', 'soin', main)).toBe('Pour hydrater, il a de quoi : glycérine, un des ingrédients principaux.')
    expect(concernLine(['acne'], 'soin', main)).toBe('Pour tes boutons : niacinamide, un des ingrédients principaux')
    expect(promiseKept('hydrate', 'soin', listWith(24, { 8: 'glycerin' }))).toBe('Pour hydrater, il a de quoi : glycérine.')
  })

  it('un sulfate en tête se dit en clair', () => {
    expect(answerPromise('doux', 'lavant', listWith(19, { 2: 'sodium-laureth-sulfate' }))).toMatchObject({
      title: 'Il lave avec un sulfate.',
      detail: "C'est un des ingrédients principaux (2e sur la liste). Il mousse et il lave fort. Il existe plus doux.",
    })
  })
})
