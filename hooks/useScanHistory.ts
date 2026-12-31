/**
 * useScanHistory : tout ce que la personne a scanné, fiche ouverte ou non.
 *
 * Chaque code-barres lu est gardé par le serveur dans `scan_events` (la personne
 * lit les siens, règle `scan_events_select_own`). La liste se lit par paquets de
 * journées entières (`lib/history/scanPages`), au fil du défilement.
 *
 * FRAÎCHEUR : un scan ou une nouvelle analyse marque la requête périmée. Elle
 * n'est relue que lorsque l'Historique est affiché (`enabled`) : l'onglet reste
 * monté, et trois heures de scan en magasin rechargeraient la liste à chaque
 * code. Au retour sur l'onglet, React Query relit ce qui est périmé tout seul.
 *
 * GARDÉE SUR L'APPAREIL (cf. `lib/storage/queryPersist`) : les fiches sont légères,
 * et la liste reste lisible sans réseau, là où elle sert le plus.
 */
import { useCallback, useMemo } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'

import { readCatalogRows } from '@/lib/history/catalogRows'
import { deviceOffsetAt } from '@/lib/history/days'
import type { ScanReading } from '@/lib/history/historyView'
import {
  EVENTS_PER_REQUEST,
  loadScanPage,
  scanFrontier,
  SCAN_HISTORY_ROOT_KEY,
  type ScanCursor,
  type ScanEventRow,
  type ScannedLine,
} from '@/lib/history/scanPages'
import { db } from '@/lib/supabase/client'

async function readScanEvents(userId: string, before: string | null): Promise<ScanEventRow[]> {
  let query = db()
    .from('scan_events')
    .select('ean, created_at')
    .eq('user_id', userId)
    .eq('kind', 'barcode')
    .order('created_at', { ascending: false })
    .limit(EVENTS_PER_REQUEST)
  if (before !== null) query = query.lt('created_at', before)
  const { data, error } = await query
  if (error) throw error
  return (data as unknown as ScanEventRow[] | null) ?? []
}

export interface ScanHistory extends ScanReading {
  lines: ScannedLine[]
  /** D'autres scans peuvent être demandés maintenant (`loadMore`). */
  canLoadMore: boolean
  loadMore: () => void
  /** Relit tout ce qui est affiché. Rend `false` si la base n'a pas répondu. */
  refresh: () => Promise<boolean>
}

export function useScanHistory(userId: string | null, enabled: boolean): ScanHistory {
  const query = useInfiniteQuery({
    queryKey: [SCAN_HISTORY_ROOT_KEY, userId],
    enabled: enabled && userId !== null,
    initialPageParam: null as ScanCursor | null,
    queryFn: ({ pageParam }) => {
      const owner = userId as string
      return loadScanPage(pageParam, {
        readEvents: (before) => readScanEvents(owner, before),
        readCatalog: (codes) => readCatalogRows(codes.map((c) => c.raw), { readableOnly: true }),
        offsetAt: deviceOffsetAt,
      })
    },
    getNextPageParam: (last) => last.next,
  })

  const { data, isError, isFetching, isFetchNextPageError, fetchNextPage, refetch } = query
  const pages = data?.pages
  const lines = useMemo(() => pages?.flatMap((p) => p.lines) ?? [], [pages])
  const next = pages?.[pages.length - 1]?.next ?? null

  const loadMore = useCallback(() => {
    void fetchNextPage()
  }, [fetchNextPage])
  const refresh = useCallback(async () => !(await refetch()).isError, [refetch])

  return {
    lines,
    frontier: pages ? scanFrontier(next) : Number.POSITIVE_INFINITY,
    status: pages ? 'ready' : isError ? 'error' : 'loading',
    moreFailed: next !== null && isFetchNextPageError,
    isFetching,
    // Jamais pendant une autre lecture : `fetchNextPage` annulerait la relecture en
    // cours, et le dernier scan n'apparaîtrait pas.
    canLoadMore: next !== null && !isFetching,
    loadMore,
    refresh,
  }
}
