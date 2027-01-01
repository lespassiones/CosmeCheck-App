/** « Tes derniers produits » sur l'accueil : un par produit, le plus récent d'abord. */
import type { AnalysisRow } from '@/lib/history/analysisItem'
import { besideTop, recentProducts, RECENT_KEPT, RECENT_SHOWN } from '@/lib/history/recent'
import type { CatalogLightRow, ScanEventRow } from '@/lib/history/scanPages'

jest.mock('@/lib/supabase/client', () => ({ db: jest.fn(), supabase: {} }))

const at = (hour: number): string => `2027-01-01T${String(hour).padStart(2, '0')}:00:00.000Z`
const analysis = (id: string, ean: string | null, hour: number): AnalysisRow => ({
  id,
  name: `Produit ${id}`,
  product_label: null,
  brand: 'Marque',
  ean,
  product_type: null,
  score: 12,
  category: null,
  favori: false,
  created_at: at(hour),
})
const scan = (ean: string, hour: number): ScanEventRow => ({ ean, created_at: at(hour) })
const sheet = (ean: string, name: string): CatalogLightRow => ({
  ean,
  brand: 'Marque',
  name,
  image_url: `https://exemple.fr/${ean}.jpg`,
  score: 15,
  count_orange: 0,
  count_rouge: 0,
})

const A = '3141380054911'
const B = '3600550538120'
const C = '4005900701060'
const D = '3574661731865'
const E = '3337875545792'
const F = '3282770146004'
const G = '3600523614455'

describe('ses derniers produits', () => {
  it('scannés et analysés ensemble, le plus récent d abord', () => {
    const list = recentProducts([analysis('a', A, 8)], [scan(B, 9)], [sheet(A, 'Huile'), sheet(B, 'Lait')])
    expect(list.map((p) => [p.kind, p.code])).toEqual([
      ['scan', B],
      ['analysis', A],
    ])
  })

  it('scanné puis analysé, ou analysé deux fois : une seule ligne, celle de l analyse la plus récente', () => {
    const list = recentProducts([analysis('vieille', A, 7), analysis('neuve', A, 9)], [scan(A, 8), scan(A, 10)], [sheet(A, 'Huile')])
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ kind: 'analysis', key: 'neuve' })
  })

  it('un code sans fiche à ouvrir n est pas un produit', () => {
    const list = recentProducts([], [scan(A, 9), scan(B, 8)], [sheet(A, 'Huile'), sheet(B, 'Lait')], [sheet(B, 'Lait')])
    expect(list.map((p) => p.code)).toEqual([B])
  })

  it('on en garde quelques uns de plus que les trois montrés, et rien du tout pour un compte neuf', () => {
    const all = [A, B, C, D, E, F, G]
    const list = recentProducts([], all.map((e, i) => scan(e, 10 - i)), all.map((e) => sheet(e, 'Produit')))
    expect(list.map((p) => p.code)).toEqual(all.slice(0, RECENT_KEPT))
    expect(recentProducts([], [], [])).toEqual([])
  })

  it('jamais deux fois le même produit sur l accueil : ceux de la carte du haut laissent leur place aux suivants', () => {
    const all = [A, B, C, D, E]
    const list = recentProducts([], all.map((e, i) => scan(e, 10 - i)), all.map((e) => sheet(e, 'Produit')))
    expect(besideTop(list, [{ key: A }, { key: C }]).map((p) => p.code)).toEqual([B, D, E])
    expect(besideTop(list, [])).toHaveLength(RECENT_SHOWN)
    expect(besideTop(list, all.map((key) => ({ key })))).toEqual([])
  })

  it('une liste collée (sans code) reste une ligne à elle', () => {
    const list = recentProducts([analysis('x', null, 9), analysis('y', null, 8)], [], [])
    expect(list.map((p) => p.key)).toEqual(['x', 'y'])
  })
})
