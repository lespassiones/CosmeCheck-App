/**
 * Lit toutes les analyses de la personne pour l'historique.
 *
 * « Sans limite, pour toujours » : les 50 dernières arrivent en entier ; les plus
 * anciennes sans leur `result_json` ni leur composition (lourds), par lots de
 * 1 000. La RLS restreint déjà tout à l'utilisateur connecté.
 */
import { buildAnalysisItem, type AnalysisRow, type HistoryItem } from '@/lib/history/analysisItem'
import { readCatalogRows } from '@/lib/history/catalogRows'
import type { CatalogLightRow } from '@/lib/history/scanPages'
import { db } from '@/lib/supabase/client'

const LIGHT_COLUMNS = 'id,name,product_label,brand,ean,product_type,score,category,favori,created_at'
const FULL_COLUMNS = `${LIGHT_COLUMNS},input_text,result_json`

/** Analyses lues en entier (anneau, recherche par ingrédient). */
export const FULL_ANALYSES = 50
const LIGHT_PER_REQUEST = 1000

/** Analyses, de la plus récente à la plus ancienne. Lève une erreur si la base ne répond pas. */
async function readAnalyses(
  userId: string,
  columns: string,
  limit: number,
  before: string | null,
): Promise<AnalysisRow[]> {
  let query = db()
    .from('analyses')
    .select(columns)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (before !== null) query = query.lt('created_at', before)
  const { data, error } = await query
  if (error) throw error
  return (data as unknown as AnalysisRow[] | null) ?? []
}

/** Dernière analyse de promesse de chaque analyse. Table muette = aucune (on n'échoue pas). */
async function readLatestCoherences(userId: string): Promise<Map<string, string>> {
  const { data, error } = await db()
    .from('coherence_analyses')
    .select('id,analysis_id,created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(200)
  const latest = new Map<string, string>()
  if (error) return latest
  // Première occurrence gagne (tri décroissant) : la plus récente.
  for (const c of (data as { id: string; analysis_id: string }[] | null) ?? []) {
    if (!latest.has(c.analysis_id)) latest.set(c.analysis_id, c.id)
  }
  return latest
}

export async function loadAnalyses(userId: string): Promise<HistoryItem[]> {
  const [rows, coherences] = await Promise.all([
    readAnalyses(userId, FULL_COLUMNS, FULL_ANALYSES, null),
    readLatestCoherences(userId),
  ])
  let full = rows.length === FULL_ANALYSES
  while (full) {
    const older = await readAnalyses(
      userId,
      LIGHT_COLUMNS,
      LIGHT_PER_REQUEST,
      rows[rows.length - 1].created_at,
    )
    rows.push(...older)
    full = older.length === LIGHT_PER_REQUEST
  }

  // Photos et notes EN LOT (le code-barres fait foi) : jamais un appel par carte.
  // Sans réponse, la liste s'affiche quand même, avec les notes des analyses.
  const eans = rows.map((r) => r.ean).filter((e): e is string => Boolean(e?.trim()))
  const catalogRows = await readCatalogRows(eans).catch((): CatalogLightRow[] => [])
  const catalog = new Map(catalogRows.map((r) => [r.ean, r]))
  return rows.map((r) => buildAnalysisItem(r, coherences.get(r.id) ?? null, catalog))
}

/** Composition d'une analyse ancienne, lue seulement au moment de s'en servir. */
export async function readAnalysisInci(analysisId: string): Promise<string> {
  const { data, error } = await db()
    .from('analyses')
    .select('input_text')
    .eq('id', analysisId)
    .maybeSingle()
  if (error) throw error
  return (data as { input_text: string | null } | null)?.input_text ?? ''
}
