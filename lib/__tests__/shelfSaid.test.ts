/**
 * Le rayon lu à un seul endroit (`lib/catalog/shelfSaid.ts`) : aucun score ne bouge, et un
 * solaire mal rangé reçoit un solaire.
 */
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}))
jest.mock('@/lib/supabase/client', () => {
  const SKIN = 'Aqua, Glycerin, Panthenol, Niacinamide, Betaine, Squalane'
  const SUN = 'Aqua, Octocrylene, Homosalate, Glycerin, Panthenol, Titanium Dioxide'
  const row = (ean: string, brand: string, name: string, list: string) => ({ ean, brand, name, image_url: `https://exemple.test/photos/products/${ean}.jpg`, score: 18, score_label: 'Excellent', score_tone: 'vert', count_total: 6, ingredients_text: list, count_orange: 0, count_rouge: 0 })
  const shelves: Record<string, unknown[]> = {
    'produit-solaire/creme-solaire': [row('3282770000023', 'Avène', 'Crème solaire visage SPF 50', SUN)],
    'soin-du-corps-et-visage/creme-hydratante/creme-visage': [row('3282770000030', 'Avène', 'Crème visage hydratante', SKIN)],
    'soin-du-corps-et-visage/soin-anti-age/creme-anti-age-visage-jour': [row('3282770000047', 'Nuxe', 'Crème anti-âge', SKIN)],
    'coiffure/soin-capillaire/apres-shampooing': [row('3282770000054', 'Klorane', 'Après-shampooing doux', SKIN)],
  }
  const filed: Record<string, string> = { '3000000000017': 'coiffure/soin-capillaire/apres-shampooing' }
  const calls: string[] = []
  const rows = (table: string) => {
    let eans: readonly string[] = []
    const q: Record<string, unknown> = {}
    for (const k of ['select', 'eq', 'like', 'gte', 'lt', 'not', 'order']) q[k] = () => q
    q.in = (col: string, v: readonly string[]) => (col === 'ean' && (eans = v), q)
    q.limit = () => q
    q.then = (ok: (r: unknown) => unknown) => {
      const hit = table === 'catalog' ? eans.find((e) => filed[e]) : undefined
      if (table === 'catalog' && eans.length) calls.push(eans[0])
      return Promise.resolve({ data: hit ? [{ category: filed[hit] }] : [], error: null }).then(ok)
    }
    return q
  }
  return {
    calls,
    db: () => ({ from: rows }),
    supabase: {
      from: rows,
      rpc: async (fn: string, p: { p_tokens?: string[]; p_category?: string; p_offset?: number }) => {
        if (p.p_tokens) return { data: p.p_tokens.map((t, i) => ({ input_token: t, position_idx: i, slug: t, name: t.toUpperCase(), translation_fr: null, color_rating: 'Vert', tags: [], all_functions: [], match_kind: 'exact' })), error: null }
        return { data: p.p_offset ? [] : (shelves[p.p_category ?? ''] ?? []), error: null }
      },
    },
  }
})

import { aisleSaid, isShelf, kindsFor, shelfSaid } from '@/lib/catalog/shelfSaid'
import { KINDS, MORE_KINDS } from '@/lib/catalog/kinds'
import { nextShelves } from '@/lib/catalog/nextShelf'
import SHELVES from '@/lib/catalog/shelves.json'
import { withSaid } from '@/lib/analysis/sayShelf'
import { routineProduct } from '@/lib/offer/routineSwaps'
import { compatFor, findBetter } from '@/lib/onboarding/alternative'
import { readFromItems } from '@/lib/onboarding/productLookup'
import { parseAnalyseResponse } from '@/lib/analysis/types'

const { calls } = jest.requireMock('@/lib/supabase/client') as { calls: string[] }
const SUN = 'produit-solaire/creme-solaire'
const AFTER = 'coiffure/soin-capillaire/apres-shampooing'
const INVENTED = 'coiffure/soins-capillaires/apres-shampooing'
const read = (p: Partial<Parameters<typeof shelfSaid>[0]>) => shelfSaid({ json: null, precise: null, name: '', ...p })

describe('le rayon, de la source la plus sûre à la moins sûre', () => {
  it('le catalogue, puis ce que l analyse a gardé et qui existe', () => {
    expect(read({ catalog: SUN, json: { catalogCategory: AFTER }, precise: AFTER })).toEqual({ category: SUN, shelf: null, guessed: false })
    expect(read({ catalog: 'sante/parapharmacie', precise: AFTER })).toEqual({ category: 'sante/parapharmacie', shelf: AFTER, guessed: false })
    expect(read({ catalog: 'gel', json: { catalogCategory: AFTER } })).toEqual({ category: AFTER, shelf: null, guessed: true })
    expect(read({ precise: SUN })).toEqual({ category: SUN, shelf: SUN, guessed: true })
  })
  it('un rayon inventé se traduit avec ses propres mots, et n est jamais rendu tel quel', () => {
    expect(isShelf(INVENTED)).toBe(false)
    expect(read({ precise: INVENTED, name: 'Elseve' })).toEqual({ category: AFTER, shelf: null, guessed: true })
    expect(read({ precise: 'soin-visage/protection/creme-solaire-visage', name: 'Fluide' }).category).toMatch(/^produit-solaire\/creme-solaire/)
    expect(read({ precise: 'divers/objet/bidule' }).category).toBeNull()
  })
  it('puis le type, puis son nom', () => {
    expect(read({ json: { productType: 'Crème corps' } }).category).toBe('soin-du-corps-et-visage/creme-hydratante/hydratant-corps')
    expect(read({ json: { category: 'creme_visage' }, name: 'Hydra' }).category).toBe('soin-du-corps-et-visage/creme-hydratante/creme-visage')
    expect(read({ json: { category: 'autre' }, name: 'Shampooing doux' }).category).toBeNull()
    expect(aisleSaid({ category: null }, 'Shampooing doux')).toBe('coiffure/shampooing')
  })
  it('sa réponse à « C est quoi ? » passe avant tout : on ne la demande que quand le reste a échoué', () => {
    const json = withSaid({ score: 12, category: 'creme_visage' }, AFTER)
    expect(json.score).toBe(12)
    expect(read({ json, precise: SUN })).toEqual({ category: AFTER, shelf: AFTER, guessed: false })
    expect(read({ json, catalog: SUN })).toMatchObject({ category: AFTER })
  })
  it('chaque réponse et chaque rayon voisin existe vraiment', () => {
    expect(SHELVES).toHaveLength(347)
    for (const k of [...KINDS, ...MORE_KINDS]) expect([k.say, isShelf(k.shelf)]).toEqual([k.say, true])
    for (const category of SHELVES) for (const n of nextShelves({ name: null, category })) expect([category, n.shelf, n.shelf.split('/').length >= 2]).toEqual([category, n.shelf, true])
  })
  it('les hésitations de l IA d abord, douze réponses, jamais deux fois la même', () => {
    const kinds = kindsFor({ choix: [{ dire: 'un après-shampooing', rayon: AFTER }, { dire: 'Un shampooing', rayon: KINDS[4].shelf }, { dire: 'Faux', rayon: INVENTED }, 'rien'] })
    expect(kinds.map((k) => k.say).slice(0, 3)).toEqual(['Un après-shampooing', 'Un shampooing', KINDS[0].say])
    expect(kinds).toHaveLength(12)
    expect(new Set(kinds.map((k) => k.say)).size).toBe(12)
    expect(kindsFor(null)).toEqual(KINDS)
  })
})

const item = (position: number, name: string, tags: string[] = []) => ({ position, input: name, slug: name.toLowerCase(), name, colorRating: 'Vert', tags, matchKind: 'exact' })
const analysis = (more: object = {}, json: object = {}) => ({
  id: 'a1', name: null, product_label: 'Fluide anti-âge Sfp50', brand: 'Essai', score: 8, ean: null, category_precise: null, created_at: null,
  result_json: { score: 8, counts: { total: 3, matched: 3, vert: 3, jaune: 0, orange: 0, rouge: 0, unknown: 0 }, items: [item(1, 'AQUA'), item(2, 'GLYCERIN'), item(3, 'ALCOHOL DENAT', ['alcool'])], ...json },
  ...more,
})
const PREFS = { data_consent: { granted: true }, skin: { skinTypeFace: 'seche', skinTypeBody: 'grasse', concerns: ['secheresse'] }, restrictions: { families: ['alcool'], ingredients: [] } }

describe('« Tes remplacements »', () => {
  it('aucun score ne bouge, quel que soit le rayon lu', () => {
    const shelves = [null, SUN, AFTER, INVENTED, 'soin-du-corps-et-visage/creme-hydratante/hydratant-corps']
    for (const prefs of [PREFS, null])
      for (const precise of shelves)
        for (const json of [{}, { category: 'creme_corps' }, { catalogCategory: AFTER }, { productType: 'Shampooing' }]) {
          const a = analysis({ category_precise: precise }, json)
          const now = routineProduct(prefs, a)!
          const ingredients = readFromItems(parseAnalyseResponse(a.result_json)!.items)
          // Le même produit, avec le rayon qu'on lui donnait avant.
          const before = compatFor({ ...now.draft }, { ...now.product, category: precise }, ingredients)!
          expect(now.score).toBe(before.score)
          expect(now.product.sheet!.categoryPrecise).toBe(precise)
          // Et sa réponse à « C'est quoi ? » ne le change pas non plus.
          expect(routineProduct(prefs, { ...a, result_json: withSaid(a.result_json, SUN) })!.score).toBe(now.score)
        }
  })
  it('un solaire mal rangé reçoit un solaire, jamais une crème', async () => {
    for (const category_precise of ['soin-du-corps-et-visage/soin-anti-age/creme-anti-age-visage-jour', 'soin-du-visage/anti-age/creme-jour']) {
      const { draft } = routineProduct(null, analysis({ category_precise }))!
      const found = await findBetter(draft, 40)
      expect([category_precise, found.list.map((p) => p.name)]).toEqual([category_precise, ['Crème solaire visage SPF 50']])
    }
  })
  it('avec un code-barres, le catalogue est relu avant de croire l analyse', async () => {
    const { draft, product } = routineProduct(null, analysis({ product_label: 'Elseve', ean: '3000000000017', category_precise: 'soin-du-corps-et-visage/creme-hydratante/creme-visage' }))!
    expect(product).toMatchObject({ guessed: true })
    const found = await findBetter(draft, 40)
    expect(calls).toContain('3000000000017')
    expect(found.list.map((p) => p.name)).toEqual(['Après-shampooing doux'])
  })
})
