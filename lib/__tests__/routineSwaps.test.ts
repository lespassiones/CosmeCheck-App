/** Par quoi remplacer sa routine : le nombre annoncé est celui des remplaçants trouvés. */
import type { BetterSearch } from '@/lib/onboarding/alternative'
import { findRoutineSwaps, type RoutineAnalysis } from '@/lib/offer/routineSwaps'

const mockFind = jest.fn<Promise<BetterSearch>, [unknown, number]>()
jest.mock('@/lib/supabase/client', () => ({ db: jest.fn(), supabase: {} }))
jest.mock('@/lib/onboarding/alternative', () => ({
  ...jest.requireActual('@/lib/onboarding/alternative'),
  findBetter: (draft: unknown, mine: number) => mockFind(draft, mine),
}))

const PREFS = { data_consent: { granted: true }, skin: { skinTypeFace: 'seche' } }
const product = (id: string, compat: number | null): RoutineAnalysis => ({
  id,
  name: `Produit ${id}`,
  product_label: null,
  brand: null,
  score: 12,
  ean: null,
  category_precise: null,
  created_at: '2026-12-01T10:00:00.000Z',
  result_json: {
    score: 12,
    counts: { vert: 2, jaune: 0, orange: 0, rouge: 0, total: 2, matched: 2 },
    items: [{ position: 1, input: 'AQUA', name: 'AQUA', slug: 'aqua', colorRating: 'Vert', tags: [] }],
    ...(compat === null ? {} : { personalBlocks: { skin: null }, compatibility: { score: compat, label: '', tone: 'vert' } }),
  },
})
const found = (score: number): BetterSearch => ({
  looked: 40,
  higher: true,
  list: [{ ean: '1', brand: 'Avène', name: 'Mieux', imageUrl: null, score, label: '', tone: 'vert', goodPoints: [], promise: null }],
})

beforeEach(() => mockFind.mockReset())

it('à 70 ou plus, on ne cherche pas ; sous 70, son vrai score part', async () => {
  mockFind.mockResolvedValue(found(90))
  const r = await findRoutineSwaps(PREFS, [product('a', 84), product('b', 12), product('c', 70)])
  expect(mockFind.mock.calls.map(([, mine]) => mine)).toEqual([12])
  expect(r).toMatchObject({ low: 1, unread: 0, swaps: [{ title: 'Produit b', score: 12, best: { score: 90 } }] })
})

it('rien trouvé n est pas compté, et un rayon illisible se dit', async () => {
  mockFind.mockResolvedValueOnce({ looked: 30, higher: false, list: [] }).mockResolvedValueOnce({ looked: 0, higher: false, list: [] })
  expect(await findRoutineSwaps(PREFS, [product('a', 20), product('b', 30)])).toEqual({ swaps: [], low: 2, unread: 1 })
})

it('un produit à la fois', async () => {
  let running = 0
  let most = 0
  mockFind.mockImplementation(async () => {
    most = Math.max(most, ++running)
    await new Promise((r) => setTimeout(r, 1))
    running--
    return found(88)
  })
  const { swaps } = await findRoutineSwaps(PREFS, [product('a', 10), product('b', 20), product('c', 30)])
  expect([most, swaps.length]).toEqual([1, 3])
})

it('une analyse abîmée est passée', async () => {
  expect(await findRoutineSwaps(PREFS, [{ ...product('a', 10), result_json: null }])).toEqual({ swaps: [], low: 0, unread: 0 })
})
