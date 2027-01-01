/** « Tes remplacements » : quelle rangée est nette, jamais deux fois le même, et l'offert unique. */
import type { ReplacementAccess } from '@/lib/offer/replacementAccess'
import { inOrder, swapRows, toOffer, type SwapAsk, type SwapSearch } from '@/lib/offer/swapList'
import { SWAPS } from '@/lib/offer/words'
import type { BetterProduct } from '@/lib/onboarding/alternative'

jest.mock('@/lib/supabase/client', () => ({ db: jest.fn(), supabase: {} }))

const plain = (t: string) => t.replace(/\u00a0/g, ' ')
const alt = (name: string, score: number, more: Partial<BetterProduct> = {}): BetterProduct => ({
  ean: `ean-${name}`, brand: 'Avène', name, imageUrl: null, score, label: '', tone: 'vert', goodPoints: [], promise: null, sure: true, ...more,
})
const read = (...list: BetterProduct[]): SwapSearch => ({ kind: 'read', list, noShelf: false })
const ask = (code: string, score: number, search: SwapSearch, access: ReplacementAccess | null = 'free', given: string | null = null): SwapAsk => ({
  code, score, search, access, given,
})
const picks = (asks: SwapAsk[]) => swapRows(asks).map((r) => [r.ask.code, r.best?.name ?? null, r.state])
const offered = (asks: SwapAsk[]) => {
  const o = toOffer(swapRows(asks))
  return o === 'wait' || o === null ? o : o.ask.code
}

describe('le remplaçant d un produit', () => {
  it('celui qui aide le plus de ses soucis, puis le meilleur score', () => {
    const list = read(alt('a', 99), alt('b', 80, { helps: ['acne'] }), alt('c', 85, { helps: ['acne'] }))
    expect(picks([ask('p', 40, list)])).toEqual([['p', 'c', 'closed']])
  })
  it('à égalité, le même format que le sien', () => {
    const list = read(alt('stick', 90, { instead: 'un déodorant en stick' }), alt('spray', 90))
    expect(picks([ask('1', 40, list)])[0][1]).toBe('spray')
  })
  it('au moins 70, mieux que le sien, et une marque qu on peut montrer seule', () => {
    expect(picks([ask('p', 40, read(alt('a', 69), alt('b', 95, { sure: false })))])).toEqual([['p', null, 'none']])
  })
  it('jamais un de ses produits à remplacer', () => {
    expect(picks([ask('ean-b', 20, read()), ask('p', 40, read(alt('b', 90), alt('c', 80)))])[1]).toEqual(['p', 'c', 'closed'])
  })
})

describe('jamais deux fois le même', () => {
  it('depuis sa routine : jamais un produit qu elle utilise déjà', () => {
    const [row] = swapRows([ask('p', 40, read(alt('b', 90), alt('c', 80)))], new Set(['ean-b']))
    expect(row.best?.name).toBe('c')
  })
  it('le même produit deux fois dans sa routine : un seul offert, pas deux', () => {
    const twice = ask('p', 40, read(alt('a', 95), alt('b', 90)), 'one', 'ean-a')
    expect(picks([twice, twice])).toEqual([['p', 'a', 'open'], ['p', null, 'same']])
  })
  it('le deuxième prend son suivant', () => {
    const same = read(alt('a', 95), alt('b', 90))
    expect(picks([ask('p', 10, same), ask('q', 20, same)]).map((p) => p[1])).toEqual(['a', 'b'])
  })
  it('le premier laisse sa place quand l autre n a que celui-là', () => {
    expect(picks([ask('p', 10, read(alt('a', 95), alt('b', 90))), ask('q', 20, read(alt('a', 95)))]).map((p) => p[1])).toEqual(['b', 'a'])
  })
  it('le même en deux formats compte pour un, et on le dit', () => {
    expect(picks([ask('p', 10, read(alt('Crème', 95))), ask('q', 20, read(alt('crème', 95, { ean: 'autre' })))])).toEqual([
      ['p', 'Crème', 'closed'],
      ['q', null, 'same'],
    ])
  })
  it('celui qu elle a déjà vu ne bouge pas', () => {
    const same = read(alt('a', 95), alt('b', 90))
    expect(picks([ask('p', 10, same, 'none'), ask('q', 20, same, 'one', 'ean-a')])).toEqual([
      ['p', 'b', 'closed'],
      ['q', 'a', 'open'],
    ])
  })
})

describe('la rangée offerte', () => {
  it('le plus gros gain, à égalité le meilleur score', () => {
    expect(offered([ask('p', 10, read(alt('a', 75))), ask('q', 30, read(alt('b', 99)))])).toBe('q')
    expect(offered([ask('p', 10, read(alt('a', 75))), ask('q', 30, read(alt('b', 95)))])).toBe('q')
  })
  it('une recherche en cours peut encore gagner plus : on attend ; sinon non', () => {
    const waiting: SwapSearch = { kind: 'loading' }
    expect(offered([ask('p', 30, read(alt('a', 90))), ask('q', 35, waiting)])).toBe('wait')
    expect(offered([ask('p', 10, read(alt('a', 90))), ask('q', 35, waiting)])).toBe('p')
  })
  it('un accès pas encore lu : on attend', () => {
    expect(offered([ask('p', 10, read(alt('a', 90))), ask('q', 35, read(), null)])).toBe('wait')
  })
  it('déjà utilisée sur un produit de la liste : rien de plus, et il passe premier', () => {
    const asks = [ask('p', 10, read(alt('a', 99)), 'none'), ask('q', 60, read(alt('b', 75)), 'one', 'ean-b')]
    expect(offered(asks)).toBeNull()
    expect(inOrder(swapRows(asks)).map((r) => [r.ask.code, r.state])).toEqual([['q', 'open'], ['p', 'closed']])
  })
  it('utilisée ailleurs : tout est flouté', () => {
    const asks = [ask('p', 10, read(alt('a', 99)), 'none'), ask('q', 60, read(alt('b', 75)), 'none')]
    expect(offered(asks)).toBeNull()
    expect(swapRows(asks).every((r) => r.state === 'closed')).toBe(true)
  })
  it('Premium : tout est net, rien n est pris', () => {
    const asks = [ask('p', 10, read(alt('a', 99)), 'all'), ask('q', 60, read(alt('b', 75)), 'all')]
    expect(offered(asks)).toBeNull()
    expect(swapRows(asks).every((r) => r.state === 'open')).toBe(true)
  })
  it('rien trouvé nulle part : elle la garde', () => {
    expect(offered([ask('p', 10, read()), ask('q', 20, { kind: 'unread' })])).toBeNull()
  })
})

it('sans remplaçant : en bas, avec la vraie raison', () => {
  const rows = inOrder(
    swapRows([
      ask('p', 5, read()),
      ask('q', 10, { kind: 'read', list: [], noShelf: true }),
      ask('r', 15, { kind: 'unread' }),
      ask('s', 20, read(alt('a', 90))),
    ]),
  )
  expect(rows.map((r) => [r.ask.code, r.state])).toEqual([['s', 'closed'], ['p', 'none'], ['q', 'shelf'], ['r', 'unread']])
})

describe('les mots', () => {
  it('le vrai nombre, singulier compris', () => {
    expect([3, 1, 0, null].map((n) => [plain(SWAPS.title(n).title.text), plain(SWAPS.title(n).short.text)])).toEqual([
      ['3 produits à remplacer', '3 à remplacer'],
      ['1 produit à remplacer', '1 à remplacer'],
      ['Rien à remplacer', 'Rien à remplacer'],
      ['Produits à remplacer', 'À remplacer'],
    ])
    expect(plain(SWAPS.open(2, true))).toBe('Voir mes 2 autres')
    expect(SWAPS.open(1, true)).toBe('Voir mon autre remplaçant')
    expect(SWAPS.open(1, false)).toBe('Voir par quoi le remplacer')
  })
  it('ce qu il coche, et rien de plus', () => {
    const f = { avoided: null, helps: null, skin: null, score: 92, mine: 40, personal: true }
    expect(SWAPS.why({ ...f, avoided: ['parfum'], helps: 'tes boutons' })).toBe('Sans parfum, bon pour tes boutons')
    expect(SWAPS.why({ ...f, avoided: [] })).toBe('Sans ce que tu évites')
    expect(SWAPS.why({ ...f, helps: 'tes rides' })).toBe('Bon pour tes rides')
    expect(SWAPS.why({ ...f, skin: 'ta peau mixte' })).toBe('Vérifié pour ta peau mixte')
    expect(plain(SWAPS.why(f))).toBe('92 % au lieu de 40 %')
    expect(plain(SWAPS.why({ ...f, mine: null }))).toBe('92 % pour toi')
  })
})
