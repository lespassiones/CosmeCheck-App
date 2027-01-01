/**
 * L'historique vu par la personne : tout ce qu'elle a scanné ou analysé, une
 * ligne par produit, rangé par jour ou par note.
 *
 * Tout est pur (heure et fuseau en paramètres) : l'écran ne fait que dessiner.
 *
 * POUR UNE ACCROCHE (offre, accueil) : `summarizeHistory(entries)` compte les
 * produits et les mal notés, `summarySentence(...)` en fait la phrase vraie
 * « 12 produits, 4 mal notés ».
 */
import { normalizeToken } from '@/lib/analysis/alternativesFilter'
import { verdictToneFromScore, type VerdictTone } from '@/lib/essentiel/engine'
import { dayIndex, dayLabel, sinceLabel, type OffsetAt } from '@/lib/history/days'
import type { ScannedCode, ScannedLine, ScannedProductInfo } from '@/lib/history/scanPages'

/** Ce qu'il faut savoir d'une analyse pour la ranger. */
export interface DatedAnalysis {
  id: string
  /** Code-barres sur 13 chiffres. `null` : liste collée, photo d'étiquette. */
  code: string | null
  /** Date de l'analyse (ms). */
  at: number
  /** Note affichée, plafond couleur compris. `null` : pas de note. */
  score: number | null
  searchTokens: string[]
  favori: boolean
}

interface EntryBase {
  key: string
  code: string | null
  at: number
  score: number | null
  searchTokens: string[]
  favori: boolean
}

export interface AnalysisEntry<A> extends EntryBase {
  kind: 'analysis'
  item: A
}

/** Produit scanné dont la fiche n'a jamais été ouverte. */
export interface ScanEntry extends EntryBase {
  kind: 'scan'
  product: ScannedProductInfo
}

export type HistoryEntry<A> = AnalysisEntry<A> | ScanEntry

export interface MergedHistory<A> {
  /** Du plus récent au plus ancien. */
  entries: HistoryEntry<A>[]
  /** Codes sans fiche, du plus récent au plus ancien. */
  unknown: ScannedCode[]
}

/**
 * Réunit analyses et scans. Un produit scanné ET analysé n'apparaît qu'une fois :
 * l'analyse reste, à la date la plus récente des deux. Deux analyses du même
 * produit restent deux lignes ; le dernier scan ne rajeunit que la plus récente.
 */
export function mergeHistory<A extends DatedAnalysis>(
  analyses: readonly A[],
  scans: readonly ScannedLine[],
): MergedHistory<A> {
  // Un code relu dans un lot plus ancien a déjà sa ligne : la plus récente gagne.
  const lastScan = new Map<string, ScannedLine>()
  for (const scan of scans) {
    const known = lastScan.get(scan.code)
    if (!known || scan.at > known.at) lastScan.set(scan.code, scan)
  }

  const analysed = new Set<string>()
  const entries: HistoryEntry<A>[] = []
  for (const item of [...analyses].sort((a, b) => b.at - a.at)) {
    const scan = item.code !== null && !analysed.has(item.code) ? lastScan.get(item.code) : undefined
    if (item.code !== null) analysed.add(item.code)
    entries.push({
      kind: 'analysis',
      key: item.id,
      code: item.code,
      at: scan ? Math.max(item.at, scan.at) : item.at,
      score: item.score,
      searchTokens: item.searchTokens,
      favori: item.favori,
      item,
    })
  }

  const unknown: ScannedCode[] = []
  for (const { product, ...scanned } of lastScan.values()) {
    if (analysed.has(scanned.code)) continue
    if (!product) {
      unknown.push(scanned)
      continue
    }
    entries.push({
      kind: 'scan',
      key: `scan-${scanned.code}`,
      code: scanned.code,
      at: scanned.at,
      score: product.score,
      searchTokens: [normalizeToken(`${product.brand ?? ''} ${product.name}`)],
      favori: false,
      product,
    })
  }

  entries.sort((a, b) => b.at - a.at)
  unknown.sort((a, b) => b.at - a.at)
  return { entries, unknown }
}

/** Étoiles orange ou rouges (`lib/analysis/qualityStars`). */
const POOR_TONES: ReadonlySet<VerdictTone> = new Set<VerdictTone>(['warning', 'danger', 'high-risk'])

/** `score` : note affichée, plafond couleur compris. */
export function isPoorlyRated(score: number | null): boolean {
  return POOR_TONES.has(verdictToneFromScore(score))
}

export interface HistorySummary {
  products: number
  poorlyRated: number
}

/**
 * Compte des PRODUITS, pas des lignes : deux analyses du même produit comptent
 * pour un, à sa note la plus récente. Les codes sans fiche n'en font pas partie.
 * `entries` : du plus récent au plus ancien.
 */
export function summarizeHistory(
  entries: readonly { key: string; code: string | null; score: number | null }[],
): HistorySummary {
  const seen = new Set<string>()
  let poorlyRated = 0
  for (const entry of entries) {
    const product = entry.code ?? entry.key
    if (seen.has(product)) continue
    seen.add(product)
    if (isPoorlyRated(entry.score)) poorlyRated += 1
  }
  return { products: seen.size, poorlyRated }
}

export function productsLabel(count: number): string {
  return `${count} produit${count > 1 ? 's' : ''}`
}

/** « 12 produits, 4 mal notés ». `null` : rien à dire. */
export function summarySentence({ products, poorlyRated }: HistorySummary): string | null {
  if (products === 0) return null
  const count = productsLabel(products)
  if (products === 1) return poorlyRated === 1 ? `${count}, mal noté` : count
  if (poorlyRated === 0) return `${count}, aucun mal noté`
  return `${count}, ${poorlyRated} mal noté${poorlyRated > 1 ? 's' : ''}`
}

/** « 3 produits pas encore dans notre base ». */
export function unknownLabel(count: number): string {
  return `${productsLabel(count)} pas encore dans notre base`
}

export interface HistoryDay<A> {
  day: number
  label: string
  entries: HistoryEntry<A>[]
  unknown: ScannedCode[]
  /**
   * Nombre exact de produits de la journée, codes sans fiche non compris.
   * `null` tant que des scans de cette journée manquent peut-être.
   */
  count: number | null
}

/**
 * Range par jour, le plus récent d'abord.
 *
 * `frontier` : instant à partir duquel des scans manquent peut-être
 * (`scanFrontier`). `null` = rien ne manque ; `Infinity` = aucun scan n'a pu être
 * lu. Une journée atteinte par la frontière n'a pas de compte.
 */
export function groupByDay<A>(
  { entries, unknown }: MergedHistory<A>,
  { frontier, now, offsetAt }: { frontier: number | null; now: number; offsetAt: OffsetAt },
): HistoryDay<A>[] {
  const today = dayIndex(now, offsetAt)
  // Horloge du téléphone en retard : un scan « de demain » reste aujourd'hui.
  const dayOf = (at: number) => Math.min(dayIndex(at, offsetAt), today)
  const incompleteUntil =
    frontier === null
      ? Number.NEGATIVE_INFINITY
      : Number.isFinite(frontier)
        ? dayOf(frontier)
        : Number.POSITIVE_INFINITY

  const days = new Map<number, HistoryDay<A>>()
  const open = (at: number): HistoryDay<A> => {
    const day = dayOf(at)
    let group = days.get(day)
    if (!group) {
      group = { day, label: dayLabel(day, today), entries: [], unknown: [], count: null }
      days.set(day, group)
    }
    return group
  }
  for (const entry of entries) open(entry.at).entries.push(entry)
  for (const code of unknown) open(code.at).unknown.push(code)

  const sorted = [...days.values()].sort((a, b) => b.day - a.day)
  for (const group of sorted) {
    if (group.day > incompleteUntil) group.count = summarizeHistory(group.entries).products
  }
  return sorted
}

/** À partir de cinq produits scannés le même jour, on propose de dire lesquels lui vont. */
export const BIG_DAY = 5

export interface BigDay {
  /** Les produits de la journée (codes-barres), du plus récent au plus ancien. */
  codes: string[]
  /** Combien ont moins de 10 sur 20. */
  below: number
}

/**
 * Sa dernière journée, si c'était une grosse journée de courses. Seulement la plus
 * récente : la carte se pose juste au-dessus d'elle. Les listes collées n'y sont pas
 * (rien n'a été scanné), et une journée pas entièrement lue ne compte jamais.
 */
export function lastBigDay<A>(days: readonly HistoryDay<A>[]): BigDay | null {
  const last = days[0]
  if (!last || last.count === null) return null
  const scores = new Map<string, number | null>()
  for (const { code, score } of last.entries) {
    if (code !== null && !scores.has(code)) scores.set(code, score)
  }
  if (scores.size < BIG_DAY) return null
  return {
    codes: [...scores.keys()],
    below: [...scores.values()].filter((score) => score !== null && score < 10).length,
  }
}

/**
 * Phrase de tête : les produits des journées complètes. `since` dit depuis quand
 * (« Depuis hier ») tant que tout n'est pas lu : le compte reste vrai.
 */
export function summarizeDays<A>(
  days: readonly HistoryDay<A>[],
  { frontier, now, offsetAt }: { frontier: number | null; now: number; offsetAt: OffsetAt },
): { sentence: string; since: string | null } | null {
  const complete = days.filter((d) => d.count !== null)
  const sentence = summarySentence(summarizeHistory(complete.flatMap((d) => d.entries)))
  if (!sentence) return null
  const oldest = complete[complete.length - 1].day
  return { sentence, since: frontier === null ? null : sinceLabel(oldest, dayIndex(now, offsetAt)) }
}

/**
 * La meilleure note d'abord. À note égale, le plus récent ; sans note, à la fin.
 * Les codes sans fiche n'y sont pas : ils n'ont rien à comparer.
 */
export function sortByRating<A>(entries: readonly HistoryEntry<A>[]): HistoryEntry<A>[] {
  return [...entries].sort((a, b) => {
    if (a.score === null || b.score === null) {
      if (a.score === b.score) return b.at - a.at
      return a.score === null ? 1 : -1
    }
    return b.score - a.score || b.at - a.at
  })
}

/** Lignes de la liste : en-tête de journée, produits, codes sans fiche repliés. */
export type HistoryRow<A> =
  | { type: 'day'; key: string; label: string; count: number | null }
  | { type: 'entry'; key: string; entry: HistoryEntry<A> }
  | { type: 'unknown'; key: string; day: number; codes: ScannedCode[] }

export function entryRows<A>(entries: readonly HistoryEntry<A>[]): HistoryRow<A>[] {
  return entries.map((entry) => ({ type: 'entry', key: entry.key, entry }))
}

export function dayRows<A>(days: readonly HistoryDay<A>[]): HistoryRow<A>[] {
  return days.flatMap((d): HistoryRow<A>[] => [
    { type: 'day', key: `jour-${d.day}`, label: d.label, count: d.count },
    ...entryRows(d.entries),
    ...(d.unknown.length > 0
      ? [{ type: 'unknown' as const, key: `inconnus-${d.day}`, day: d.day, codes: d.unknown }]
      : []),
  ])
}
