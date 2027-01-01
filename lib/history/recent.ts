/**
 * Ses derniers produits, pour l'accueil : scannés ou analysés, UNE ligne par produit,
 * le plus récent d'abord. Les règles de l'historique (`timeline`, `analysisItem`), sans
 * le lire en entier : l'accueil s'ouvre tous les jours.
 */
import { buildAnalysisItem, type AnalysisRow, type HistoryItem } from '@/lib/history/analysisItem'
import { readCatalogRows } from '@/lib/history/catalogRows'
import { addEvents, attachProducts, type CatalogLightRow, type ScanEventRow } from '@/lib/history/scanPages'
import { mergeHistory, type HistoryEntry } from '@/lib/history/timeline'
import { db } from '@/lib/supabase/client'

export type RecentProduct = HistoryEntry<HistoryItem>

/** Lignes montrées sur l'accueil. */
export const RECENT_SHOWN = 3
/** Lignes lues : le même produit y est souvent deux ou trois fois. */
const ANALYSES_READ = 10
const SCANS_READ = 30

const ANALYSIS_COLUMNS = 'id,name,product_label,brand,ean,product_type,score,category,favori,created_at'

/** Pur. `sheets` : les fiches du catalogue, photo et note ; `readable` : celles qui s'ouvrent. */
export function recentProducts(
  analyses: readonly AnalysisRow[],
  scans: readonly ScanEventRow[],
  sheets: readonly CatalogLightRow[],
  readable: readonly CatalogLightRow[] = sheets,
): RecentProduct[] {
  const byEan = new Map(sheets.map((row) => [row.ean, row]))
  const { entries } = mergeHistory(
    analyses.map((row) => buildAnalysisItem(row, null, byEan)),
    attachProducts(addEvents([], [...scans]), [...readable]),
  )
  const seen = new Set<string>()
  return entries
    .filter((entry) => {
      const product = entry.code ?? entry.key
      if (seen.has(product)) return false
      seen.add(product)
      return true
    })
    .slice(0, RECENT_SHOWN)
}

export async function readRecentProducts(userId: string): Promise<RecentProduct[]> {
  const [analyses, scans] = await Promise.all([
    db()
      .from('analyses')
      .select(ANALYSIS_COLUMNS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(ANALYSES_READ),
    db()
      .from('scan_events')
      .select('ean, created_at')
      .eq('user_id', userId)
      .eq('kind', 'barcode')
      .order('created_at', { ascending: false })
      .limit(SCANS_READ),
  ])
  if (analyses.error) throw analyses.error
  const rows = (analyses.data ?? []) as unknown as AnalysisRow[]
  // Sans les scans plutôt que sans ses produits.
  const events = (scans.data ?? []) as unknown as ScanEventRow[]
  const codes = (list: readonly { ean: string | null }[]) => list.map((r) => r.ean).filter((e): e is string => Boolean(e?.trim()))
  const [sheets, readable] = await Promise.all([
    readCatalogRows(codes(rows)).catch((): CatalogLightRow[] => []),
    readCatalogRows(codes(events), { readableOnly: true }).catch((): CatalogLightRow[] => []),
  ])
  return recentProducts(rows, events, sheets, readable)
}
