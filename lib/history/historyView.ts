/**
 * Ce que l'écran Historique montre : les lignes, la phrase de tête, et quoi dire
 * quand des scans manquent encore. Pur : l'écran ne fait que dessiner.
 *
 * RÈGLE : rien de faux, jamais. Une journée dont tous les scans ne sont pas lus
 * n'est pas affichée avec un compte ; un tri par note ou une recherche attend
 * d'avoir tout lu avant d'annoncer un nombre.
 */
import type { OffsetAt } from '@/lib/history/days'
import { filterHistory } from '@/lib/history/filterHistory'
import {
  dayRows,
  entryRows,
  groupByDay,
  lastBigDay,
  sortByRating,
  summarizeDays,
  summarizeHistory,
  summarySentence,
  type BigDay,
  type HistoryRow,
  type MergedHistory,
} from '@/lib/history/timeline'

export type HistorySort = 'date' | 'note'

/** « Comparer » et « Favoris » ne montrent que des analyses. */
export type HistoryScope = 'tout' | 'analyses' | 'favoris'

/** Où en est la lecture des scans (`hooks/useScanHistory`). */
export interface ScanReading {
  /** `loading` : rien encore ; `error` : rien n'a pu être lu ; `ready` : au moins un paquet. */
  status: 'loading' | 'error' | 'ready'
  /** Instant à partir duquel des scans manquent peut-être. `null` : tout est lu. */
  frontier: number | null
  /** La suite n'a pas pu être lue. */
  moreFailed: boolean
  /** Une lecture est en cours. */
  isFetching: boolean
}

export interface HistoryNotice {
  /** `info` : un compte ; `busy` : ça charge ; `failed` : à relancer. */
  kind: 'info' | 'busy' | 'failed'
  text: string
  /** Période du compte (« Depuis hier »), tant que tout n'est pas lu. */
  since?: string | null
}

export interface HistoryView<A> {
  rows: HistoryRow<A>[]
  /** Au-dessus de la liste. */
  head: HistoryNotice | null
  /** Sous la dernière ligne, quand des journées plus anciennes restent à lire. */
  foot: HistoryNotice | null
  /** Cette vue n'est juste qu'une fois TOUS les scans lus. */
  needsAllScans: boolean
  /** Sa dernière journée, quand elle a beaucoup scanné (rangé par jour seulement). */
  bigDay: BigDay | null
}

const BUSY: HistoryNotice = { kind: 'busy', text: 'On retrouve tes scans…' }
const FAILED: HistoryNotice = { kind: 'failed', text: "Tes scans n'ont pas pu être chargés." }

const info = (text: string | null): HistoryNotice | null => (text ? { kind: 'info', text } : null)
const resultsLabel = (n: number) => (n > 0 ? `${n} résultat${n > 1 ? 's' : ''}` : null)

export function historyView<A>(
  merged: MergedHistory<A>,
  {
    scope,
    sort,
    search,
    scans,
    now,
    offsetAt,
  }: {
    scope: HistoryScope
    sort: HistorySort
    search: string
    scans: ScanReading
    now: number
    offsetAt: OffsetAt
  },
): HistoryView<A> {
  const searching = search.trim().length > 0

  if (scope !== 'tout') {
    const analyses = merged.entries.filter((e) => e.kind === 'analysis')
    const found = filterHistory(analyses, search, scope === 'favoris')
    return {
      rows: entryRows(found),
      head: searching ? info(resultsLabel(found.length)) : null,
      foot: null,
      needsAllScans: false,
      bigDay: null,
    }
  }

  const allRead = scans.status === 'ready' && scans.frontier === null
  const unread = (scans.status === 'error' || scans.moreFailed) && !scans.isFetching ? FAILED : BUSY

  // Tri par note, recherche : une seule liste, sans les jours.
  if (searching || sort === 'note') {
    const found = filterHistory(merged.entries, search, false)
    const count = searching ? resultsLabel(found.length) : summarySentence(summarizeHistory(found))
    return {
      rows: entryRows(sort === 'note' ? sortByRating(found) : found),
      head: allRead ? info(count) : unread,
      foot: null,
      needsAllScans: true,
      bigDay: null,
    }
  }

  const clock = { frontier: scans.frontier, now, offsetAt }
  const days = groupByDay(merged, clock)
  // Scans absents ou coupés en route : toutes les analyses restent visibles, sans
  // compte. Sinon les journées incomplètes attendent leur paquet, et la liste ne
  // grandit que par le bas.
  const showAll = scans.status !== 'ready' || scans.moreFailed
  const summary = summarizeDays(days, clock)
  return {
    rows: dayRows(showAll ? days : days.filter((d) => d.count !== null)),
    head:
      scans.status !== 'ready'
        ? unread
        : summary && { kind: 'info', text: summary.sentence, since: summary.since },
    foot: scans.status === 'ready' && !allRead ? unread : null,
    needsAllScans: false,
    bigDay: lastBigDay(days),
  }
}
