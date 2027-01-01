/**
 * La promesse et la pépite, sur 30 vrais produits du catalogue : la famille, la
 * réponse cochée d'avance, ce que dit la liste et la phrase qui surprend.
 */
import { readFileSync } from 'fs'
import { join } from 'path'

import { asksPromise, productFamily, productPart, yours } from '@/lib/onboarding/product'
import { citedPlace, readProduct } from '@/lib/onboarding/promiseVerdict'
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
    reponse: { key: string; level: string; title: string; detail: string } | null
    phrase: { kind: string; mood: string; text: string } | null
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

  it('garde sa place à un ingrédient non reconnu : « 3e sur 4 » reste vrai', () => {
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
    expect(answerPromise('hydrate', 'soin', list)?.detail).toContain('3e sur 4')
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

  it.each([
    ['Glycérine : 2e sur 21. Un ingrédient connu pour ça.', 2],
    ["Son 4e ingrédient sur 21 est de l'alcool, celui qui assèche.", 4],
    ['Son 1er ingrédient sur 9 est de la vaseline, tirée du pétrole.', 1],
    ["Son nom ne le dit pas : il y a de la niacinamide dedans, 5e sur 23.", 5],
    ['11 ingrédients seulement. La moitié des produits de notre base en ont 25 ou plus.', null],
  ])('retrouve la place citée : %s', (text, place) => {
    expect(citedPlace(text)).toBe(place)
  })
})
