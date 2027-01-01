/**
 * L'historique vu par la personne : fusion, journées, tri, comptes, phrase.
 */
import { filterHistory } from '@/lib/history/filterHistory'
import { dayIndex, type OffsetAt } from '@/lib/history/days'
import type { ScannedLine } from '@/lib/history/scanPages'
import {
  dayRows,
  entryRows,
  groupByDay,
  isPoorlyRated,
  lastBigDay,
  mergeHistory,
  sortByRating,
  summarizeDays,
  summarizeHistory,
  summarySentence,
  unknownLabel,
  type DatedAnalysis,
} from '@/lib/history/timeline'

const paris: OffsetAt = () => 60
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
/** 31 décembre 2026, 18 h à Paris. */
const NOW = Date.parse('2026-12-31T17:00:00Z')

const ean = (n: number) => String(3_600_000_000_000 + n)

function analysis(id: string, over: Partial<DatedAnalysis> = {}): DatedAnalysis {
  return { id, code: null, at: NOW, score: 15, searchTokens: [id], favori: false, ...over }
}

function scan(code: string, at: number, score: number | null = 15): ScannedLine {
  return {
    code,
    raw: code,
    at,
    product: { ean: code, brand: 'Nivea', name: `Crème ${code.slice(-2)}`, imageUrl: null, score },
  }
}
const unknownScan = (code: string, at: number): ScannedLine => ({ code, raw: code, at, product: null })

const view = { frontier: null, now: NOW, offsetAt: paris }

describe('mergeHistory', () => {
  it('un produit scanné et analysé n’apparaît qu’une fois : l’analyse, à la date la plus récente', () => {
    const later = mergeHistory([analysis('a', { code: ean(1), at: NOW - 3 * DAY })], [scan(ean(1), NOW - HOUR)])
    expect(later.entries).toHaveLength(1)
    expect(later.entries[0]).toMatchObject({ kind: 'analysis', key: 'a', at: NOW - HOUR })

    const earlier = mergeHistory([analysis('a', { code: ean(1), at: NOW })], [scan(ean(1), NOW - HOUR)])
    expect(earlier.entries).toHaveLength(1)
    expect(earlier.entries[0].at).toBe(NOW)
  })

  it('deux analyses du même produit restent deux lignes ; le scan ne rajeunit que la plus récente', () => {
    const { entries } = mergeHistory(
      [
        analysis('ancienne', { code: ean(1), at: NOW - 10 * DAY }),
        analysis('recente', { code: ean(1), at: NOW - 5 * DAY }),
      ],
      [scan(ean(1), NOW)],
    )
    expect(entries.map((e) => [e.key, e.at])).toEqual([
      ['recente', NOW],
      ['ancienne', NOW - 10 * DAY],
    ])
  })

  it('une analyse sans code reste à sa date et ne cache aucun scan', () => {
    const { entries } = mergeHistory([analysis('collee', { at: NOW - DAY })], [scan(ean(1), NOW)])
    expect(entries.map((e) => e.key)).toEqual([`scan-${ean(1)}`, 'collee'])
  })

  it('un code sans fiche est mis à part, sauf si le produit a été analysé', () => {
    const { entries, unknown } = mergeHistory(
      [analysis('photo', { code: ean(1), at: NOW - DAY })],
      [unknownScan(ean(1), NOW), unknownScan(ean(2), NOW - HOUR), unknownScan(ean(3), NOW)],
    )
    expect(entries.map((e) => [e.key, e.at])).toEqual([['photo', NOW]])
    expect(unknown.map((u) => u.code)).toEqual([ean(3), ean(2)])
  })

  it('le même code relu dans un lot plus ancien garde sa date la plus récente', () => {
    const { entries } = mergeHistory([], [scan(ean(1), NOW), scan(ean(2), NOW - DAY), scan(ean(1), NOW - 9 * DAY)])
    expect(entries.map((e) => [e.code, e.at])).toEqual([
      [ean(1), NOW],
      [ean(2), NOW - DAY],
    ])
  })

  it('ne modifie pas ce qu’on lui donne', () => {
    const analyses = [analysis('b', { at: NOW - DAY }), analysis('a')]
    const scans = [scan(ean(1), NOW)]
    const before = JSON.stringify([analyses, scans])
    mergeHistory(analyses, scans)
    expect(JSON.stringify([analyses, scans])).toBe(before)
  })
})

describe('recherche sur la liste réunie', () => {
  const { entries } = mergeHistory(
    [analysis('a', { searchTokens: ['mixa lait corps', 'glycerin'], favori: true })],
    [scan(ean(12), NOW)],
  )
  const search = (q: string, favorites = false) => filterHistory(entries, q, favorites).map((e) => e.kind)

  it('trouve un produit scanné par sa marque, son nom, sans accent ni majuscule', () => {
    expect(search('nivea')).toEqual(['scan'])
    expect(search('CREME')).toEqual(['scan'])
    expect(search('crème 12')).toEqual(['scan'])
    expect(search('nivea crème')).toEqual(['scan'])
  })

  it('trouve toujours les analyses, par nom ou ingrédient', () => {
    expect(search('Glycérin')).toEqual(['analysis'])
    expect(search('lait')).toEqual(['analysis'])
    expect(search('rien')).toEqual([])
  })

  it('« Favoris » ne montre que des analyses', () => {
    expect(search('', true)).toEqual(['analysis'])
  })
})

describe('comptes et phrase', () => {
  it('mal noté = étoiles orange ou rouges', () => {
    expect([17, 13, 12.9, 9].map(isPoorlyRated)).toEqual([false, false, false, false])
    expect([8.9, 5, 4.9, 0].map(isPoorlyRated)).toEqual([true, true, true, true])
    expect(isPoorlyRated(null)).toBe(false)
  })

  it('compte des produits, pas des lignes', () => {
    const { entries } = mergeHistory(
      [
        analysis('a1', { code: ean(1), at: NOW, score: 3 }),
        analysis('a2', { code: ean(1), at: NOW - HOUR, score: 3 }),
        analysis('collee', { at: NOW - HOUR, score: 6 }),
      ],
      [scan(ean(2), NOW, 16), scan(ean(3), NOW, 7), scan(ean(4), NOW, null), unknownScan(ean(5), NOW)],
    )
    expect(summarizeHistory(entries)).toEqual({ products: 5, poorlyRated: 3 })
  })

  it('liste vide', () => {
    expect(summarizeHistory([])).toEqual({ products: 0, poorlyRated: 0 })
    expect(summarySentence({ products: 0, poorlyRated: 0 })).toBeNull()
    expect(groupByDay(mergeHistory([], []), view)).toEqual([])
    expect(summarizeDays([], view)).toBeNull()
  })

  it('écrit une phrase juste au singulier comme au pluriel', () => {
    expect(summarySentence({ products: 12, poorlyRated: 4 })).toBe('12 produits, 4 mal notés')
    expect(summarySentence({ products: 12, poorlyRated: 1 })).toBe('12 produits, 1 mal noté')
    expect(summarySentence({ products: 12, poorlyRated: 0 })).toBe('12 produits, aucun mal noté')
    expect(summarySentence({ products: 1, poorlyRated: 1 })).toBe('1 produit, mal noté')
    expect(summarySentence({ products: 1, poorlyRated: 0 })).toBe('1 produit')
    expect(unknownLabel(1)).toBe('1 produit pas encore dans notre base')
    expect(unknownLabel(3)).toBe('3 produits pas encore dans notre base')
  })
})

describe('groupByDay', () => {
  it('range par jour local, du plus récent au plus ancien, avec le compte exact', () => {
    const merged = mergeHistory(
      [analysis('a', { code: ean(1), at: NOW - HOUR })],
      [
        scan(ean(2), NOW - 2 * HOUR),
        // 0 h 30 à Paris le 30 : encore le 29 en temps universel.
        scan(ean(3), Date.parse('2026-12-29T23:30:00Z')),
        scan(ean(4), Date.parse('2026-12-27T10:00:00Z')),
        unknownScan(ean(5), Date.parse('2026-12-27T09:00:00Z')),
      ],
    )
    const days = groupByDay(merged, view)
    expect(days.map((d) => [d.label, d.count, d.entries.length, d.unknown.length])).toEqual([
      ["Aujourd'hui", 2, 2, 0],
      ['Hier', 1, 1, 0],
      ['Dimanche 27 décembre', 1, 1, 1],
    ])
  })

  it('le même instant change de journée avec le fuseau', () => {
    const merged = mergeHistory([], [scan(ean(1), Date.parse('2026-12-30T23:30:00Z'))])
    expect(groupByDay(merged, view)[0].label).toBe("Aujourd'hui")
    expect(groupByDay(merged, { ...view, offsetAt: () => 0 })[0].label).toBe('Hier')
  })

  it("écrit l'année quand elle change", () => {
    const merged = mergeHistory([], [scan(ean(1), Date.parse('2025-12-27T10:00:00Z'))])
    expect(groupByDay(merged, view)[0].label).toBe('Samedi 27 décembre 2025')
    const nextYear = { ...view, now: Date.parse('2027-01-01T10:00:00Z') }
    expect(groupByDay(mergeHistory([], [scan(ean(1), NOW)]), nextYear)[0].label).toBe('Hier')
  })

  it('deux analyses du même produit le même jour : deux lignes, un produit', () => {
    const merged = mergeHistory(
      [analysis('a', { code: ean(1) }), analysis('b', { code: ean(1), at: NOW - HOUR })],
      [],
    )
    const [today] = groupByDay(merged, view)
    expect(today.entries).toHaveLength(2)
    expect(today.count).toBe(1)
  })

  it('une journée où il manque peut-être des scans n’a pas de compte', () => {
    const merged = mergeHistory(
      [analysis('vieille', { at: NOW - 6 * DAY })],
      [scan(ean(1), NOW), scan(ean(2), NOW - DAY)],
    )
    const days = groupByDay(merged, { ...view, frontier: NOW - 3 * DAY })
    expect(days.map((d) => d.count)).toEqual([1, 1, null])
  })

  it('la journée de la frontière elle-même est incomplète', () => {
    const merged = mergeHistory([analysis('a', { at: NOW - DAY })], [scan(ean(1), NOW)])
    const days = groupByDay(merged, { ...view, frontier: NOW - DAY - 2 * HOUR })
    expect(days.map((d) => d.count)).toEqual([1, null])
  })

  it('aucun scan lu : les analyses restent rangées, sans compte ni phrase', () => {
    const none = { ...view, frontier: Number.POSITIVE_INFINITY }
    const days = groupByDay(mergeHistory([analysis('a'), analysis('b', { at: NOW - DAY })], []), none)
    expect(days.map((d) => [d.label, d.count])).toEqual([["Aujourd'hui", null], ['Hier', null]])
    expect(summarizeDays(days, none)).toBeNull()
  })

  it("horloge en retard : un scan « de demain » est dans la journée d'aujourd'hui", () => {
    const merged = mergeHistory([], [scan(ean(1), NOW + DAY), scan(ean(2), NOW)])
    const days = groupByDay(merged, view)
    expect(days.map((d) => [d.label, d.count])).toEqual([["Aujourd'hui", 2]])
    // Incomplète si la frontière tombe dans l'une des deux.
    expect(groupByDay(merged, { ...view, frontier: NOW })[0].count).toBeNull()
  })
})

describe('summarizeDays', () => {
  const merged = mergeHistory(
    [analysis('a', { at: NOW - 6 * DAY, score: 2 })],
    [scan(ean(1), NOW, 4), scan(ean(2), NOW - DAY, 16), scan(ean(3), NOW - DAY, 16)],
  )

  it('tout est lu : une phrase sur tout l’historique', () => {
    expect(summarizeDays(groupByDay(merged, view), view)).toEqual({
      sentence: '4 produits, 2 mal notés',
      since: null,
    })
  })

  it('tout n’est pas lu : la phrase dit depuis quand, et reste vraie', () => {
    const partial = { ...view, frontier: NOW - 3 * DAY }
    expect(summarizeDays(groupByDay(merged, partial), partial)).toEqual({
      sentence: '3 produits, 1 mal noté',
      since: 'Depuis hier',
    })
    const today = { ...view, frontier: NOW - DAY }
    expect(summarizeDays(groupByDay(merged, today), today)).toEqual({
      sentence: '1 produit, mal noté',
      since: "Aujourd'hui",
    })
  })

  it('seulement des codes sans fiche : rien à dire', () => {
    const only = mergeHistory([], [unknownScan(ean(1), NOW)])
    expect(summarizeDays(groupByDay(only, view), view)).toBeNull()
  })
})

describe('lastBigDay (« Tu as scanné 12 produits »)', () => {
  const day = (scans: ScannedLine[], analyses: DatedAnalysis[] = [], frontier: number | null = null) =>
    lastBigDay(groupByDay(mergeHistory(analyses, scans), { ...view, frontier }))
  const five = [1, 2, 3, 4, 5].map((n) => scan(ean(n), NOW - n * HOUR, [4, 9.9, 10, 18, null][n - 1]))

  it('cinq produits le même jour : ses codes, et combien ont moins de 10 sur 20', () => {
    expect(day(five)).toEqual({ codes: [1, 2, 3, 4, 5].map(ean), below: 2 })
  })

  it('un produit scanné puis ouvert ne compte qu’une fois, une liste collée ne compte pas', () => {
    const opened = [analysis('a', { code: ean(1), at: NOW, score: 4 }), analysis('collée')]
    expect(day(five.slice(0, 4), opened)).toBeNull()
    expect(day(five, opened)?.codes).toHaveLength(5)
  })

  it('une petite journée depuis, une journée pas entièrement lue, rien : pas de carte', () => {
    const yesterday = five.map((s) => ({ ...s, at: s.at - DAY }))
    expect(day([scan(ean(9), NOW), ...yesterday])).toBeNull()
    expect(day(five, [], NOW - 6 * HOUR)).toBeNull()
    expect(lastBigDay([])).toBeNull()
  })
})

describe('sortByRating', () => {
  it('la meilleure d’abord ; à égalité la plus récente ; sans note à la fin', () => {
    const { entries } = mergeHistory(
      [analysis('neuf', { score: 9, at: NOW - 2 * DAY }), analysis('sans', { score: null })],
      [
        scan(ean(1), NOW, 4),
        scan(ean(2), NOW - DAY, 18),
        scan(ean(3), NOW, 18),
        scan(ean(4), NOW - DAY, null),
        unknownScan(ean(5), NOW),
      ],
    )
    expect(sortByRating(entries).map((e) => e.key)).toEqual([
      `scan-${ean(3)}`,
      `scan-${ean(2)}`,
      'neuf',
      `scan-${ean(1)}`,
      'sans',
      `scan-${ean(4)}`,
    ])
  })
})

describe('lignes de la liste', () => {
  const merged = mergeHistory(
    [analysis('a')],
    [scan(ean(1), NOW - HOUR), unknownScan(ean(2), NOW), unknownScan(ean(3), NOW - DAY)],
  )

  it('par date : en-tête, produits, puis codes sans fiche en fin de journée', () => {
    const rows = dayRows(groupByDay(merged, view))
    expect(rows.map((r) => r.type)).toEqual(['day', 'entry', 'entry', 'unknown', 'day', 'unknown'])
    const day = dayIndex(NOW, paris)
    expect(rows[3]).toMatchObject({ day, codes: [{ code: ean(2) }] })
    // Clés uniques : une liste React en a besoin.
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length)
  })

  it('par note ou en recherche : seulement les produits', () => {
    expect(entryRows(sortByRating(merged.entries)).map((r) => r.type)).toEqual(['entry', 'entry'])
  })
})
