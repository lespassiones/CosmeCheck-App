/**
 * Ce que l'Historique montre selon l'onglet, le tri, la recherche et la lecture
 * des scans : jamais un compte faux, jamais une analyse cachée par une panne.
 */
import type { OffsetAt } from '@/lib/history/days'
import { historyView, type ScanReading } from '@/lib/history/historyView'
import type { ScannedLine } from '@/lib/history/scanPages'
import { mergeHistory, type DatedAnalysis, type HistoryRow } from '@/lib/history/timeline'

const paris: OffsetAt = () => 60
const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-12-31T17:00:00Z')
const ean = (n: number) => String(3_600_000_000_000 + n)

const analysis = (id: string, daysAgo: number, over: Partial<DatedAnalysis> = {}): DatedAnalysis => ({
  id,
  code: null,
  at: NOW - daysAgo * DAY,
  score: 15,
  searchTokens: [`nivea ${id}`],
  favori: false,
  ...over,
})
const scan = (n: number, daysAgo: number, score: number | null, name = `Gel ${n}`): ScannedLine => ({
  code: ean(n),
  raw: ean(n),
  at: NOW - daysAgo * DAY,
  product: name ? { ean: ean(n), brand: 'Cadum', name, imageUrl: null, score } : null,
})

const merged = mergeHistory(
  [analysis('creme', 0, { score: 11 }), analysis('lait', 5, { favori: true })],
  [scan(1, 0, 4), scan(2, 1, 18), scan(3, 1, null, '')],
)

const ALL_READ: ScanReading = { status: 'ready', frontier: null, moreFailed: false, isFetching: false }
/** Les scans d'avant-hier et plus anciens ne sont pas encore lus. */
const PARTLY_READ: ScanReading = { ...ALL_READ, frontier: NOW - 2 * DAY }
const LOADING: ScanReading = {
  status: 'loading',
  frontier: Number.POSITIVE_INFINITY,
  moreFailed: false,
  isFetching: true,
}
const DOWN: ScanReading = { ...LOADING, status: 'error', isFetching: false }

type Options = Parameters<typeof historyView>[1]
const view = (over: Partial<Options>) =>
  historyView(merged, {
    scope: 'tout',
    sort: 'date',
    search: '',
    scans: ALL_READ,
    now: NOW,
    offsetAt: paris,
    ...over,
  })

/** « Aujourd'hui (2) », « creme », « 1 inconnu » : la liste telle qu'on la lit. */
const read = (rows: HistoryRow<DatedAnalysis>[]) =>
  rows.map((r) => {
    if (r.type === 'day') return r.count === null ? r.label : `${r.label} (${r.count})`
    if (r.type === 'unknown') return `${r.codes.length} inconnu`
    return r.entry.kind === 'analysis' ? r.entry.item.id : r.entry.product.name
  })

const BUSY = { kind: 'busy', text: 'On retrouve tes scans…' }
const FAILED = { kind: 'failed', text: "Tes scans n'ont pas pu être chargés." }

describe('par date', () => {
  it('tout est lu : des journées, leur compte et la phrase', () => {
    const v = view({})
    expect(read(v.rows)).toEqual([
      "Aujourd'hui (2)",
      'creme',
      'Gel 1',
      'Hier (1)',
      'Gel 2',
      '1 inconnu',
      'Samedi 26 décembre (1)',
      'lait',
    ])
    expect(v.head).toEqual({ kind: 'info', text: '4 produits, 1 mal noté', since: null })
    expect(v.foot).toBeNull()
  })

  it('premiers scans en route : les analyses tout de suite, sans compte ni phrase', () => {
    const waiting = historyView(mergeHistory([analysis('creme', 0), analysis('lait', 5)], []), {
      scope: 'tout',
      sort: 'date',
      search: '',
      scans: LOADING,
      now: NOW,
      offsetAt: paris,
    })
    expect(read(waiting.rows)).toEqual(["Aujourd'hui", 'creme', 'Samedi 26 décembre', 'lait'])
    expect(waiting).toMatchObject({ head: BUSY, foot: null, needsAllScans: false })
  })

  it('les scans ne répondent pas : les analyses restent, avec de quoi relancer', () => {
    const v = view({ scans: DOWN })
    expect(read(v.rows)).toContain('lait')
    expect(read(v.rows).some((r) => r.includes('('))).toBe(false)
    expect(v).toMatchObject({ head: FAILED, foot: null })
  })

  it('la suite reste à lire : seulement les journées entières, et une phrase datée', () => {
    const v = view({ scans: PARTLY_READ })
    expect(read(v.rows)).toEqual(["Aujourd'hui (2)", 'creme', 'Gel 1', 'Hier (1)', 'Gel 2', '1 inconnu'])
    expect(v).toMatchObject({
      head: { kind: 'info', text: '3 produits, 1 mal noté', since: 'Depuis hier' },
      foot: BUSY,
    })
  })

  it('la suite a échoué : les analyses plus anciennes reviennent, sans compte', () => {
    const v = view({ scans: { ...PARTLY_READ, moreFailed: true } })
    expect(read(v.rows).slice(-2)).toEqual(['Samedi 26 décembre', 'lait'])
    expect(v).toMatchObject({ head: { text: '3 produits, 1 mal noté', since: 'Depuis hier' }, foot: FAILED })
    // Pendant la relance, la liste ne bouge pas : seul le message change.
    const retry = view({ scans: { ...PARTLY_READ, moreFailed: true, isFetching: true } })
    expect(read(retry.rows)).toEqual(read(v.rows))
    expect(retry.foot).toEqual(BUSY)
  })
})

describe('par note', () => {
  it('la meilleure d’abord, sans les jours ni les codes sans fiche', () => {
    const v = view({ sort: 'note' })
    expect(read(v.rows)).toEqual(['Gel 2', 'lait', 'creme', 'Gel 1'])
    expect(v).toMatchObject({ head: { text: '4 produits, 1 mal noté' }, foot: null, needsAllScans: true })
  })

  it('n’annonce aucun compte tant que tout n’est pas lu', () => {
    expect(view({ sort: 'note', scans: PARTLY_READ }).head).toEqual(BUSY)
    expect(view({ sort: 'note', scans: LOADING }).head).toEqual(BUSY)
    expect(view({ sort: 'note', scans: DOWN }).head).toEqual(FAILED)
    expect(view({ sort: 'note', scans: { ...PARTLY_READ, moreFailed: true } }).head).toEqual(FAILED)
  })
})

describe('recherche', () => {
  it('trouve scans et analyses, avec leur nombre', () => {
    const v = view({ search: 'cadum' })
    expect(read(v.rows)).toEqual(['Gel 1', 'Gel 2'])
    expect(v).toMatchObject({ head: { kind: 'info', text: '2 résultats' }, needsAllScans: true })
    expect(view({ search: 'lait' }).head).toEqual({ kind: 'info', text: '1 résultat' })
  })

  it('garde le tri choisi', () => {
    expect(read(view({ search: 'cadum', sort: 'note' }).rows)).toEqual(['Gel 2', 'Gel 1'])
  })

  it('rien trouvé : pas de compte, sauf si des scans manquent encore', () => {
    expect(view({ search: 'zzz' })).toMatchObject({ rows: [], head: null })
    expect(view({ search: 'zzz', scans: PARTLY_READ }).head).toEqual(BUSY)
  })
})

describe('« Comparer » et « Favoris »', () => {
  it('ne montrent que des analyses, sans attendre les scans', () => {
    const compare = view({ scope: 'analyses', scans: LOADING })
    expect(read(compare.rows)).toEqual(['creme', 'lait'])
    expect(compare).toMatchObject({ head: null, foot: null, needsAllScans: false })
    expect(read(view({ scope: 'favoris' }).rows)).toEqual(['lait'])
  })

  it('cherchent aussi', () => {
    expect(view({ scope: 'favoris', search: 'lait', scans: DOWN }).head).toEqual({ kind: 'info', text: '1 résultat' })
    expect(view({ scope: 'favoris', search: 'creme' })).toMatchObject({ rows: [], head: null })
  })
})
