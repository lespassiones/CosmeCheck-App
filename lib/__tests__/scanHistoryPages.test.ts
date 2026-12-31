/**
 * Lecture des scans de l'historique : codes, paquets de journées entières, fiches.
 */
import { ANALYSIS_LIST_ROOT_KEYS } from '@/lib/analysis/invalidateLists'
import { canonicalCode, catalogForms } from '@/lib/history/codes'
import type { OffsetAt } from '@/lib/history/days'
import {
  addEvents,
  attachProducts,
  chunk,
  CODES_PER_REQUEST,
  EVENTS_PER_REQUEST,
  loadScanPage,
  planScanPage,
  SCAN_HISTORY_ROOT_KEY,
  scanFrontier,
  type CatalogLightRow,
  type ScanCursor,
  type ScanEventRow,
  type ScannedCode,
  type ScanPage,
} from '@/lib/history/scanPages'
import { shouldDehydrateQuery, shouldPersistQueryKey } from '@/lib/storage/queryPersist'

const paris: OffsetAt = () => 60
const HOUR = 60 * 60 * 1000
/** Midi à Paris, le 31 décembre 2026. */
const NOON = Date.parse('2026-12-31T11:00:00Z')

const ean = (n: number) => String(3_600_000_000_000 + n)
const event = (code: string | null, at: number): ScanEventRow => ({
  ean: code,
  created_at: new Date(at).toISOString(),
})
const scanned = (code: string, at: number): ScannedCode => ({ code, raw: code, at })
const row = (code: string, over: Partial<CatalogLightRow> = {}): CatalogLightRow => ({
  ean: code,
  brand: 'Marque',
  name: `Produit ${code.slice(-4)}`,
  image_url: null,
  score: 15,
  count_orange: 0,
  count_rouge: 0,
  ...over,
})

describe('codes', () => {
  it('ramène un code court à 13 chiffres, comme le catalogue', () => {
    expect(canonicalCode('30159839')).toBe('0000030159839')
    expect(canonicalCode('604593582471')).toBe('0604593582471')
    expect(canonicalCode(' 3760100681192 ')).toBe('3760100681192')
  })

  it("rend null pour ce qui n'est pas un code-barres", () => {
    expect(canonicalCode(null)).toBeNull()
    expect(canonicalCode('')).toBeNull()
    expect(canonicalCode('1234567')).toBeNull()
    expect(canonicalCode('lien-abc')).toBeNull()
  })

  it('cherche toutes les écritures, le code lu en premier', () => {
    expect(catalogForms('30159839')).toEqual(['30159839', '0000030159839'])
    expect(catalogForms('604593582471')).toEqual(['604593582471', '0604593582471'])
    expect(catalogForms('0000030159839')).toEqual(['0000030159839', '30159839'])
    expect(catalogForms('0604593582471')).toEqual(['0604593582471', '604593582471'])
    expect(catalogForms('3760100681192')).toEqual(['3760100681192'])
    expect(catalogForms('lien-abc')).toEqual(['lien-abc'])
    expect(catalogForms('  ')).toEqual([])
  })
})

describe('addEvents', () => {
  it('garde une ligne par produit, à sa dernière date, codes courts compris', () => {
    const known = addEvents(
      [],
      [event('30159839', NOON), event(ean(1), NOON - HOUR), event('0000030159839', NOON - 2 * HOUR)],
    )
    expect(known).toEqual([
      { code: '0000030159839', raw: '30159839', at: NOON },
      { code: ean(1), raw: ean(1), at: NOON - HOUR },
    ])
  })

  it('un scan plus ancien ne change rien, un plus récent remplace', () => {
    const known = [scanned(ean(1), NOON)]
    expect(addEvents(known, [event(ean(1), NOON - HOUR)])).toEqual(known)
    expect(addEvents(known, [event(ean(1), NOON + HOUR)])[0].at).toBe(NOON + HOUR)
  })

  it('ignore les lignes sans code ou sans date', () => {
    expect(
      addEvents([], [event(null, NOON), { ean: ean(1), created_at: 'hier' }, event('abc', NOON)]),
    ).toEqual([])
  })
})

describe('planScanPage', () => {
  const DAY = 24 * HOUR
  /** `n` codes par journée, de la plus récente à la plus ancienne. */
  const days = (...sizes: number[]): ScannedCode[] => {
    let id = 0
    return sizes.flatMap((size, d) =>
      Array.from({ length: size }, (_, i) => scanned(ean(id++), NOON - d * DAY - i * 1000)),
    )
  }

  it('prend des journées entières sans dépasser le maximum', () => {
    const waiting = days(30, 40, 20)
    const plan = planScanPage({ waiting, before: null }, paris, 80)
    expect(plan.take).toHaveLength(70)
    expect(plan.rest).toHaveLength(20)
    expect([...plan.take, ...plan.rest]).toEqual(waiting)
  })

  it('va jusqu’au maximum tout rond', () => {
    expect(planScanPage({ waiting: days(40, 40, 1), before: null }, paris, 80).take).toHaveLength(80)
  })

  it('prend toujours au moins une journée, même plus grosse que le maximum', () => {
    const plan = planScanPage({ waiting: days(218, 5), before: null }, paris, 80)
    expect(plan.take).toHaveLength(218)
    expect(plan.rest).toHaveLength(5)
  })

  it('laisse attendre la journée peut-être coupée', () => {
    const waiting = days(10, 12)
    // Le dernier scan lu est dans la deuxième journée : d'autres existent peut-être avant.
    const before = new Date(NOON - DAY - 20_000).toISOString()
    const plan = planScanPage({ waiting, before }, paris, 80)
    expect(plan.take).toHaveLength(10)
    expect(plan.rest).toHaveLength(12)
  })

  it('une journée est complète si le dernier scan lu est plus ancien, même d’un autre produit', () => {
    // Deux jours connus, mais le lot s'arrête trois jours plus tôt.
    const plan = planScanPage(
      { waiting: days(3, 4), before: new Date(NOON - 3 * DAY).toISOString() },
      paris,
      80,
    )
    expect(plan.take).toHaveLength(7)
  })

  it('ne prend rien quand il n’y a rien', () => {
    expect(planScanPage({ waiting: [], before: null }, paris, 80)).toEqual({ take: [], rest: [] })
  })
})

describe('attachProducts', () => {
  it('choisit la fiche dans le même ordre que le scan : le code lu, puis sur 13 chiffres', () => {
    // Relevé réel du 31/12/2026 : ce code a deux fiches, avec deux notes.
    const rows = [
      row('0000030159839', { brand: 'CeraVe', score: 12.17, count_orange: 3 }),
      row('30159839', { brand: 'cera ve', score: 7.8, count_orange: 3, count_rouge: 2 }),
    ]
    const [short] = attachProducts([{ code: '0000030159839', raw: '30159839', at: NOON }], rows)
    expect(short.product).toMatchObject({ ean: '30159839', score: 7.8 })
    const [long] = attachProducts([{ code: '0000030159839', raw: '0000030159839', at: NOON }], rows)
    expect(long.product).toMatchObject({ ean: '0000030159839', score: 12.17 })
  })

  it('un code inconnu, enregistré comme une fiche vide à son nom, reste sans fiche', () => {
    const stub = row('8794100183412', { name: '8794100183412', brand: null, score: null })
    const [line] = attachProducts([scanned('8794100183412', NOON)], [stub])
    expect(line.product).toBeNull()
  })

  it('saute une fiche vide quand l’autre écriture en a une vraie', () => {
    const rows = [row('30159839', { name: '30159839', score: null }), row('0000030159839')]
    const [line] = attachProducts([{ code: '0000030159839', raw: '30159839', at: NOON }], rows)
    expect(line.product?.ean).toBe('0000030159839')
  })

  it('plafonne la note comme partout ailleurs, et garde l’absence de note', () => {
    const rows = [
      row(ean(1), { score: 17.47, count_rouge: 2 }),
      row(ean(2), { score: 16, count_rouge: 1 }),
      row(ean(3), { score: null, count_orange: null, count_rouge: null }),
    ]
    const lines = attachProducts([1, 2, 3].map((n) => scanned(ean(n), NOON)), rows)
    expect(lines.map((l) => l.product?.score)).toEqual([8.9, 12.9, null])
  })

  it('nettoie les noms venus du web', () => {
    const [line] = attachProducts(
      [scanned(ean(1), NOON)],
      [row(ean(1), { brand: ' L&#x27;Oréal ', name: ' Eau &amp; Rose ' })],
    )
    expect(line.product).toMatchObject({ brand: "L'Oréal", name: 'Eau & Rose' })
  })
})

describe('loadScanPage', () => {
  /** Une base en mémoire, qui note ce qu'on lui demande. */
  function fakeBase(events: ScanEventRow[], known: (code: string) => boolean = () => true) {
    const sorted = [...events].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    const eventReads: (string | null)[] = []
    const catalogReads: number[] = []
    return {
      eventReads,
      catalogReads,
      offsetAt: paris,
      readEvents: async (before: string | null) => {
        eventReads.push(before)
        return sorted
          .filter((e) => before === null || Date.parse(e.created_at) < Date.parse(before))
          .slice(0, EVENTS_PER_REQUEST)
      },
      readCatalog: async (codes: ScannedCode[]) => {
        catalogReads.push(codes.length)
        return codes.filter((c) => known(c.code)).map((c) => row(c.code))
      },
    }
  }
  async function readAll(base: ReturnType<typeof fakeBase>): Promise<ScanPage[]> {
    const pages: ScanPage[] = []
    let cursor: ScanCursor | null = null
    do {
      const page: ScanPage = await loadScanPage(cursor, base)
      pages.push(page)
      cursor = page.next
    } while (cursor !== null)
    return pages
  }

  it('aucun scan : une lecture, aucune fiche demandée, tout est lu', async () => {
    const base = fakeBase([])
    expect(await loadScanPage(null, base)).toEqual({ lines: [], next: null })
    expect(base.eventReads).toEqual([null])
    expect(base.catalogReads).toEqual([])
  })

  it('peu de scans : une seule lecture de chaque côté', async () => {
    const base = fakeBase([event(ean(1), NOON), event(ean(2), NOON - HOUR)], (c) => c !== ean(2))
    const page = await loadScanPage(null, base)
    expect(page.next).toBeNull()
    expect(page.lines.map((l) => [l.code, l.product !== null])).toEqual([
      [ean(1), true],
      [ean(2), false],
    ])
    expect(base.eventReads).toHaveLength(1)
    expect(base.catalogReads).toEqual([2])
  })

  it('au-delà d’un paquet : la suite arrive sans relire les scans', async () => {
    // 60 produits le 31, 50 le 30, 40 le 29.
    const events = [60, 50, 40].flatMap((size, d) =>
      Array.from({ length: size }, (_, i) =>
        event(ean(d * 100 + i), NOON - d * 24 * HOUR - i * 1000),
      ),
    )
    const base = fakeBase(events)
    const pages = await readAll(base)
    expect(pages.map((p) => p.lines.length)).toEqual([60, 90])
    expect(base.eventReads).toHaveLength(1)
    expect(scanFrontier(pages[0].next)).toBe(NOON - 24 * HOUR)
  })

  it('journée coupée par la pagination : elle attend le lot suivant, puis arrive entière', async () => {
    // 990 scans le 31 de 30 produits, puis 40 produits le 30 : le premier lot de
    // 1 000 s'arrête au dixième produit du 30.
    const recent = Array.from({ length: 990 }, (_, i) => event(ean(i % 30), NOON - i * 1000))
    const older = Array.from({ length: 40 }, (_, i) =>
      event(ean(100 + i), NOON - 24 * HOUR - i * 1000),
    )
    const base = fakeBase([...recent, ...older])

    const first = await loadScanPage(null, base)
    expect(first.lines).toHaveLength(30)
    expect(first.next?.waiting).toHaveLength(10)
    expect(first.next?.before).not.toBeNull()

    const second = await loadScanPage(first.next, base)
    expect(second.lines).toHaveLength(40)
    expect(second.next).toBeNull()
    expect(base.eventReads).toHaveLength(2)
  })

  it('une journée de plus de 1 000 scans est lue jusqu’au bout avant de s’afficher', async () => {
    const day = Array.from({ length: 1500 }, (_, i) => event(ean(i % 700), NOON - i * 10_000))
    const base = fakeBase(day)
    const page = await loadScanPage(null, base)
    expect(page.lines).toHaveLength(700)
    expect(page.next).toBeNull()
    expect(base.eventReads).toHaveLength(2)
  })

  it('lit tout, une seule fois chaque journée, quel que soit le volume', async () => {
    // 2 600 scans sur 65 jours, 40 produits différents par jour.
    const events = Array.from({ length: 2600 }, (_, i) =>
      event(ean(i), NOON - Math.floor(i / 40) * 24 * HOUR - (i % 40) * 1000),
    )
    const base = fakeBase(events)
    const pages = await readAll(base)
    const codes = pages.flatMap((p) => p.lines.map((l) => l.code))
    expect(codes).toHaveLength(2600)
    expect(new Set(codes).size).toBe(2600)
    expect(base.eventReads).toHaveLength(3)
    // Toujours des journées entières de 40.
    expect(pages.every((p) => p.lines.length % 40 === 0)).toBe(true)
    // Le premier paquet reste petit, pour s'afficher vite.
    expect(pages[0].lines).toHaveLength(CODES_PER_REQUEST)
  })

  it('une erreur de lecture remonte (l’écran garde alors les analyses)', async () => {
    const base = fakeBase([event(ean(1), NOON)])
    await expect(
      loadScanPage(null, { ...base, readEvents: () => Promise.reject(new Error('hors ligne')) }),
    ).rejects.toThrow('hors ligne')
    await expect(
      loadScanPage(null, { ...base, readCatalog: () => Promise.reject(new Error('hors ligne')) }),
    ).rejects.toThrow('hors ligne')
  })
})

describe('scanFrontier', () => {
  it('rien ne manque quand tout est lu', () => {
    expect(scanFrontier(null)).toBeNull()
  })
  it('suit le premier code en attente, sinon le dernier scan lu', () => {
    const before = new Date(NOON - 5 * HOUR).toISOString()
    expect(scanFrontier({ waiting: [scanned(ean(1), NOON - HOUR)], before })).toBe(NOON - HOUR)
    expect(scanFrontier({ waiting: [], before })).toBe(NOON - 5 * HOUR)
  })
})

describe('chunk', () => {
  it('découpe sans rien perdre', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(chunk([], 2)).toEqual([])
  })
})

describe('clé de requête', () => {
  it('est rafraîchie avec les listes d’analyses', () => {
    expect(ANALYSIS_LIST_ROOT_KEYS).toContain(SCAN_HISTORY_ROOT_KEY)
  })

  it("est gardée sur l'appareil, sauf quand tout a été déroulé", () => {
    expect(shouldPersistQueryKey([SCAN_HISTORY_ROOT_KEY, 'u1'])).toBe(true)
    const query = (pages: number) =>
      ({
        queryKey: [SCAN_HISTORY_ROOT_KEY, 'u1'],
        state: { status: 'success', data: { pages: Array.from({ length: pages }), pageParams: [] } },
      }) as never
    expect(shouldDehydrateQuery(query(1))).toBe(true)
    expect(shouldDehydrateQuery(query(3))).toBe(true)
    expect(shouldDehydrateQuery(query(4))).toBe(false)
  })

  it('les analyses sont gardées aussi, tant que la liste reste légère', () => {
    const query = (count: number) =>
      ({
        queryKey: ['history', 'u1'],
        state: { status: 'success', data: Array.from({ length: count }) },
      }) as never
    expect(shouldDehydrateQuery(query(0))).toBe(true)
    expect(shouldDehydrateQuery(query(500))).toBe(true)
    expect(shouldDehydrateQuery(query(501))).toBe(false)
  })
})
