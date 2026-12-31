/**
 * Une ligne `analyses` devient une ligne de l'historique : note, photo, contenu.
 */
import { buildAnalysisItem, type AnalysisRow } from '@/lib/history/analysisItem'
import type { CatalogLightRow } from '@/lib/history/scanPages'

const base: AnalysisRow = {
  id: 'a1',
  name: 'Crème mains',
  product_label: null,
  brand: 'Nivea',
  ean: '30159839',
  product_type: null,
  score: 11,
  category: 'creme_corps',
  favori: null,
  created_at: '2026-12-27T14:03:11.123456+00:00',
}

const result = (score: number, counts: { vert: number; jaune: number; orange: number; rouge: number }) => ({
  score,
  counts: { total: 9, matched: 9, unknown: 0, ...counts },
  items: [{ position: 1, input: 'GLYCÉRINE', name: 'Glycerin', slug: 'glycerin', colorRating: 'Vert' }],
})

const catalog = (...rows: Partial<CatalogLightRow>[]) =>
  new Map(
    rows.map((r) => {
      const full: CatalogLightRow = {
        ean: '30159839',
        brand: null,
        name: null,
        image_url: null,
        score: null,
        count_orange: null,
        count_rouge: null,
        ...r,
      }
      return [full.ean, full] as const
    }),
  )

describe('buildAnalysisItem', () => {
  it('range l’analyse sous le code à 13 chiffres, à sa date', () => {
    const item = buildAnalysisItem(base, null, new Map())
    expect(item.code).toBe('0000030159839')
    expect(item.at).toBe(Date.parse('2026-12-27T14:03:11.123Z'))
    expect(buildAnalysisItem({ ...base, ean: null }, null, new Map()).code).toBeNull()
  })

  it('analyse ancienne, lue sans son contenu : étoiles à la place de l’anneau', () => {
    const item = buildAnalysisItem(base, 'promesse-1', new Map())
    expect(item.counts).toBeNull()
    expect(item.inciText).toBeNull()
    expect(item.score).toBe(11)
    expect(item).toMatchObject({ title: 'Crème mains', category: 'Crème corps', latestCoherenceId: 'promesse-1' })
  })

  it('analyse récente : anneau, composition et recherche par ingrédient', () => {
    const item = buildAnalysisItem(
      { ...base, input_text: 'Aqua, Glycerin', result_json: result(16, { vert: 6, jaune: 2, orange: 1, rouge: 0 }) },
      null,
      new Map(),
    )
    expect(item.counts).toEqual({ vert: 6, jaune: 2, orange: 1, rouge: 0 })
    expect(item.inciText).toBe('Aqua, Glycerin')
    expect(item.searchTokens).toEqual(expect.arrayContaining(['nivea creme mains', 'glycerin', 'glycerine']))
    // Composition vide en base : lue, mais vide (on ne la redemande pas).
    expect(buildAnalysisItem({ ...base, input_text: null, result_json: null }, null, new Map()).inciText).toBe('')
  })

  it('la note du catalogue gagne, avec SES compteurs pour le plafond (comme la fiche)', () => {
    const row = { ...base, result_json: result(16, { vert: 9, jaune: 0, orange: 0, rouge: 0 }) }
    expect(buildAnalysisItem(row, null, catalog({ score: 12.17, count_orange: 3, count_rouge: 0 })).score).toBe(12.17)
    expect(buildAnalysisItem(row, null, catalog({ score: 17.47, count_orange: 0, count_rouge: 2 })).score).toBe(8.9)
  })

  it("sans note au catalogue : celle de l'analyse, plafonnée par ses propres couleurs", () => {
    const row = { ...base, result_json: result(16, { vert: 5, jaune: 0, orange: 0, rouge: 1 }) }
    expect(buildAnalysisItem(row, null, new Map()).score).toBe(12.9)
    expect(buildAnalysisItem(row, null, catalog({ score: null, count_rouge: 2 })).score).toBe(12.9)
    expect(buildAnalysisItem({ ...base, score: null }, null, new Map()).score).toBeNull()
  })

  it('prend la fiche et la photo sous l’écriture qui les a', () => {
    const item = buildAnalysisItem(
      base,
      null,
      catalog(
        { ean: '30159839', score: 7.8, count_orange: 3, count_rouge: 2 },
        { ean: '0000030159839', score: 12.17, image_url: 'https://exemple.fr/p.jpg' },
      ),
    )
    expect(item.score).toBe(7.8)
    expect(item.imageUrl).toBe('https://exemple.fr/p.jpg')
  })

  it('un nom venu du web est lisible, un nom absent a un titre', () => {
    expect(buildAnalysisItem({ ...base, name: 'L&#x27;eau &amp; moi' }, null, new Map()).title).toBe("L'eau & moi")
    expect(buildAnalysisItem({ ...base, name: ' ', product_label: null }, null, new Map()).title).toBe('Analyse')
  })
})
