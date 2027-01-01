/** Un produit de sa routine, relu dans son analyse : son score vérifié d'abord, jamais inventé. */
import { routineProduct, type RoutineAnalysis } from '@/lib/offer/routineSwaps'

jest.mock('@/lib/supabase/client', () => ({ db: jest.fn(), supabase: {} }))

const PREFS = { data_consent: { granted: true }, skin: { skinTypeFace: 'seche' } }
const product = (compat: number | null): RoutineAnalysis => ({
  id: 'a',
  name: 'Produit a',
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

it('vérifié : le score de sa fiche', () => {
  expect(routineProduct(PREFS, product(37))).toMatchObject({ score: 37, product: { name: 'Produit a', score: 12 } })
})

it('une analyse abîmée est passée', () => {
  expect(routineProduct(PREFS, { ...product(10), result_json: null })).toBeNull()
})
