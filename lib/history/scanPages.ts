/**
 * Lecture des scans de l'historique, par paquets de JOURNÉES ENTIÈRES.
 *
 * Deux sources : `scan_events` dit quel code a été scanné et quand (requête
 * légère, 1 000 lignes au plus) ; `catalog` donne la fiche (80 codes au plus par
 * requête, au fil du défilement).
 *
 * POURQUOI des journées entières : l'écran écrit « 12 produits » en face de
 * chaque journée. Un paquet coupé au milieu d'une journée annoncerait un compte
 * faux, qui grossirait en descendant.
 *
 * Tout est pur : les deux lectures sont passées en paramètre (cf.
 * `hooks/useScanHistory.ts`).
 */
import { applyColorCap } from '@/lib/analysis/scoreCap'
import { decodeHtml } from '@/lib/decodeHtml'
import { canonicalCode, catalogForms } from '@/lib/history/codes'
import { dayIndex, type OffsetAt } from '@/lib/history/days'

/** Racine de la clé de requête : `[SCAN_HISTORY_ROOT_KEY, userId]`. */
export const SCAN_HISTORY_ROOT_KEY = 'scan-history'

/** Scans lus par requête. Un lot plein veut dire qu'il en reste de plus anciens. */
export const EVENTS_PER_REQUEST = 1000

/** Codes par requête au catalogue. */
export const CODES_PER_REQUEST = 80

/** Codes par paquet : le premier s'affiche vite, les suivants vont plus loin d'un coup. */
const FIRST_PAGE_CODES = CODES_PER_REQUEST
const NEXT_PAGE_CODES = CODES_PER_REQUEST * 3

/** Ligne de `scan_events`. */
export interface ScanEventRow {
  ean: string | null
  created_at: string
}

/** Colonnes légères de `catalog` (jamais la composition : lue à l'ouverture). */
export interface CatalogLightRow {
  ean: string
  brand: string | null
  name: string | null
  image_url: string | null
  score: number | null
  count_orange: number | null
  count_rouge: number | null
}

/** Un code scanné, à sa dernière date. */
export interface ScannedCode {
  /** Sur 13 chiffres : reconnaît le produit. */
  code: string
  /** Tel que la caméra l'a lu la dernière fois. */
  raw: string
  /** Dernier scan (ms). */
  at: number
}

/** Fiche d'un produit scanné, juste de quoi dessiner sa ligne. */
export interface ScannedProductInfo {
  /** Code sous lequel la fiche est rangée : c'est lui qui l'ouvre. */
  ean: string
  brand: string | null
  name: string
  imageUrl: string | null
  /** Note affichée, plafond couleur compris. `null` : pas encore noté. */
  score: number | null
}

/** Un code scanné et sa fiche. `null` : pas encore dans notre base. */
export interface ScannedLine extends ScannedCode {
  product: ScannedProductInfo | null
}

/** Où en est la lecture. */
export interface ScanCursor {
  /** Codes connus dont la fiche n'est pas encore lue, du plus récent au plus ancien. */
  waiting: ScannedCode[]
  /** Date du plus ancien scan lu, telle que la base l'écrit. `null` : aucun autre avant. */
  before: string | null
}

export interface ScanPage {
  lines: ScannedLine[]
  /** `null` : tout est lu. */
  next: ScanCursor | null
}

export interface ScanReaders {
  /** Scans du plus récent au plus ancien, strictement avant `before`. */
  readEvents: (before: string | null) => Promise<ScanEventRow[]>
  /** Fiches lisibles de ces codes (aucune ligne pour un code sans composition). */
  readCatalog: (codes: ScannedCode[]) => Promise<CatalogLightRow[]>
  offsetAt: OffsetAt
}

/** Ajoute des scans à ceux déjà connus : une ligne par produit, à sa dernière date. */
export function addEvents(known: ScannedCode[], events: ScanEventRow[]): ScannedCode[] {
  const byCode = new Map(known.map((c) => [c.code, c]))
  for (const event of events) {
    const code = canonicalCode(event.ean)
    const at = Date.parse(event.created_at)
    if (!code || Number.isNaN(at)) continue
    const previous = byCode.get(code)
    if (!previous || at > previous.at) byCode.set(code, { code, raw: (event.ean as string).trim(), at })
  }
  return [...byCode.values()].sort((a, b) => b.at - a.at)
}

/**
 * Choisit les codes du prochain paquet : des journées entières tant qu'on reste
 * sous `maxCodes`, et toujours au moins une, même plus grosse.
 *
 * Tant qu'il reste des scans plus anciens à lire, la journée du dernier scan lu
 * est peut-être COUPÉE : elle attend le lot suivant.
 */
export function planScanPage(
  cursor: ScanCursor,
  offsetAt: OffsetAt,
  maxCodes: number,
): { take: ScannedCode[]; rest: ScannedCode[] } {
  const { waiting, before } = cursor
  const cutDay = before === null ? Number.NEGATIVE_INFINITY : dayIndex(Date.parse(before), offsetAt)
  let taken = 0
  while (taken < waiting.length) {
    const day = dayIndex(waiting[taken].at, offsetAt)
    if (day <= cutDay) break
    let end = taken + 1
    while (end < waiting.length && dayIndex(waiting[end].at, offsetAt) === day) end += 1
    if (taken > 0 && end > maxCodes) break
    taken = end
  }
  return { take: waiting.slice(0, taken), rest: waiting.slice(taken) }
}

/**
 * Une fiche au nom d'un produit. Un code inconnu est enregistré par le serveur
 * comme une fiche vide dont le nom EST le code : elle ne compte pas.
 */
function isReadable(row: CatalogLightRow | undefined): row is CatalogLightRow {
  const name = row?.name?.trim()
  return Boolean(name) && canonicalCode(name) === null
}

/** Pose sur chaque code sa fiche, dans le même ordre d'écriture que le scan. */
export function attachProducts(codes: ScannedCode[], rows: CatalogLightRow[]): ScannedLine[] {
  const byEan = new Map(rows.map((r) => [r.ean, r]))
  return codes.map((scanned) => {
    const row = catalogForms(scanned.raw)
      .map((form) => byEan.get(form))
      .find(isReadable)
    if (!row) return { ...scanned, product: null }
    return {
      ...scanned,
      product: {
        ean: row.ean,
        brand: decodeHtml(row.brand?.trim()) || null,
        name: decodeHtml(row.name?.trim()),
        imageUrl: row.image_url,
        score:
          row.score == null ? null : applyColorCap(row.score, row.count_orange ?? 0, row.count_rouge ?? 0),
      },
    }
  })
}

/** Lit un paquet. `cursor` null = le premier. */
export async function loadScanPage(cursor: ScanCursor | null, readers: ScanReaders): Promise<ScanPage> {
  const maxCodes = cursor === null ? FIRST_PAGE_CODES : NEXT_PAGE_CODES
  let state: ScanCursor = cursor ?? { waiting: [], before: null }
  let mayHaveEvents = cursor === null || cursor.before !== null
  let plan = planScanPage(state, readers.offsetAt, maxCodes)

  // Pas une seule journée entière sous la main : on lit des scans plus anciens.
  // Presque toujours un seul tour ; plusieurs si une journée dépasse 1 000 scans.
  while (plan.take.length === 0 && mayHaveEvents) {
    const events = await readers.readEvents(state.before)
    const full = events.length >= EVENTS_PER_REQUEST
    state = {
      waiting: addEvents(state.waiting, events),
      before: full ? events[events.length - 1].created_at : null,
    }
    mayHaveEvents = full
    plan = planScanPage(state, readers.offsetAt, maxCodes)
  }

  const rows = plan.take.length > 0 ? await readers.readCatalog(plan.take) : []
  const done = plan.rest.length === 0 && state.before === null
  return {
    lines: attachProducts(plan.take, rows),
    next: done ? null : { waiting: plan.rest, before: state.before },
  }
}

/**
 * Instant à partir duquel il manque peut-être des scans. Toute journée plus
 * récente que celle-là est complète. `null` : rien ne manque.
 */
export function scanFrontier(next: ScanCursor | null): number | null {
  if (next === null) return null
  if (next.waiting.length > 0) return next.waiting[0].at
  return next.before === null ? null : Date.parse(next.before)
}

/** Découpe en paquets d'au plus `size`. */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}
