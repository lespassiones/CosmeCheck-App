/**
 * Ses derniers produits, pour l'accueil : scannés ou analysés, UNE ligne par produit,
 * le plus récent d'abord. Les règles de l'historique (`timeline`, `analysisItem`), sans
 * le lire en entier : l'accueil s'ouvre tous les jours.
 */
import { bandOf } from '@/lib/analysis/band'
import { buildAnalysisItem, type AnalysisRow, type HistoryItem } from '@/lib/history/analysisItem'
import { readCatalogRows } from '@/lib/history/catalogRows'
import { addEvents, attachProducts, type CatalogLightRow, type ScanEventRow } from '@/lib/history/scanPages'
import { mergeHistory, type HistoryEntry } from '@/lib/history/timeline'
import { db } from '@/lib/supabase/client'

export type RecentProduct = HistoryEntry<HistoryItem>

/** Lignes montrées sur l'accueil. */
export const RECENT_SHOWN = 3
/** Produits gardés : certains sont déjà dans la carte du haut. */
export const RECENT_KEPT = 6
/** Lignes lues : le même produit y est souvent deux ou trois fois. */
const ANALYSES_READ = 15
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
    .slice(0, RECENT_KEPT)
}

/** Son produit vu d'ici : le code-barres, ou l'analyse quand il n'y en a pas. */
export const productKey = (p: RecentProduct): string => p.code ?? p.key

/** Pur. Ceux que la carte du haut ne montre pas déjà : jamais deux fois le même produit à l'écran. */
export function besideTop(recent: readonly RecentProduct[], top: readonly { key: string }[]): RecentProduct[] {
  const shown = new Set(top.map((p) => p.key))
  return recent.filter((p) => !shown.has(productKey(p))).slice(0, RECENT_SHOWN)
}

/** Leur bande : on lit la liste d'ingrédients de ces lignes-là seulement, elle est lourde. Sans réponse, pas de bande. */
async function withBands(shown: RecentProduct[]): Promise<RecentProduct[]> {
  const ids = shown.flatMap((p) => (p.kind === 'analysis' ? [p.item.id] : []))
  if (ids.length === 0) return shown
  const { data } = await db().from('analyses').select('id, items:result_json->items').in('id', ids)
  const rows = (data ?? []) as unknown as { id: string; items: unknown }[]
  const bands = new Map(rows.map((r) => [r.id, bandOf(Array.isArray(r.items) ? r.items : null)]))
  return shown.map((p) => (p.kind === 'analysis' ? { ...p, item: { ...p.item, band: bands.get(p.item.id) ?? null } } : p))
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
  return withBands(recentProducts(rows, events, sheets, readable))
}
