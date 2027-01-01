/**
 * Sa réponse à « C'est quoi ? », gardée dans son analyse : la fiche et « Tes remplacements » la
 * relisent (`lib/catalog/shelfSaid.ts`), et la question ne se repose plus. Aucune IA. Le score
 * ne la lit pas.
 */
import { SAID_SHELF } from '@/lib/catalog/shelfSaid'
import { cacheAnalysisRow, getCachedAnalysisRow } from '@/lib/storage/session'
import { db } from '@/lib/supabase/client'

/** L'analyse, avec sa réponse en plus. Le reste ne bouge pas. Pur. */
export const withSaid = (json: unknown, shelf: string): Record<string, unknown> => ({
  ...((json && typeof json === 'object' ? json : {}) as Record<string, unknown>),
  [SAID_SHELF]: shelf,
})

/** Ne lève jamais. Faux : pas enregistré, elle a quand même sa réponse à l'écran. */
export async function sayShelf(analysisId: string, shelf: string): Promise<boolean> {
  try {
    // Relue juste avant : une vérification a pu y écrire son score entre-temps.
    const { data, error } = await db().from('analyses').select('result_json').eq('id', analysisId).maybeSingle()
    const json = (data as { result_json?: unknown } | null)?.result_json
    if (error || !json) return false
    const { error: failed } = await db().from('analyses').update({ result_json: withSaid(json, shelf) as never }).eq('id', analysisId)
    if (failed) return false
    const row = await getCachedAnalysisRow(analysisId)
    if (row) await cacheAnalysisRow({ ...row, result_json: withSaid(row.result_json, shelf) as typeof row.result_json })
    return true
  } catch {
    return false
  }
}
