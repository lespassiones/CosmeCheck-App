/**
 * Les produits déjà vérifiés pour elle : photo, nom et score, le plus récent
 * d'abord. Le score est celui de la fiche, gardé dans l'analyse : rien n'est
 * recalculé, aucune réponse n'est dépensée.
 *
 * On lit le score seul (`result_json->compatibility->score`), jamais tout le
 * résultat : une analyse pèse une vingtaine de Ko.
 */
import { decodeHtml } from '@/lib/decodeHtml'
import { readCatalogRows } from '@/lib/history/catalogRows'
import { canonicalCode } from '@/lib/history/codes'
import type { CheckedProduct } from '@/lib/offer/bilan'
import { db } from '@/lib/supabase/client'

/** Analyses regardées : bien plus que ce qu'une routine contient. */
const MAX_ANALYSES = 60

export interface CheckedRow {
  id: string
  ean: string | null
  name: string | null
  product_label: string | null
  brand: string | null
  compat_score: unknown
}

export interface CheckedCatalogRow {
  ean: string
  name: string | null
  brand: string | null
  image_url: string | null
}

/** Pur. Une analyse sans score « pour toi » n'a pas été vérifiée : elle ne compte pas. */
export function toCheckedProducts(
  rows: readonly CheckedRow[],
  catalog: readonly CheckedCatalogRow[],
): CheckedProduct[] {
  const byCode = new Map<string, CheckedCatalogRow>()
  for (const row of catalog) {
    const code = canonicalCode(row.ean) ?? row.ean
    const known = byCode.get(code)
    if (!known || (!known.image_url && row.image_url)) byCode.set(code, row)
  }
  return rows.flatMap((row) => {
    const score = typeof row.compat_score === 'number' ? row.compat_score : Number.NaN
    if (!Number.isFinite(score)) return []
    const code = canonicalCode(row.ean)
    const sheet = code ? byCode.get(code) : undefined
    return [
      {
        key: code ?? row.id,
        brand: decodeHtml(sheet?.brand?.trim() || row.brand?.trim()) || null,
        name: decodeHtml(sheet?.name?.trim() || row.name?.trim() || row.product_label?.trim()) || 'Produit',
        imageUrl: sheet?.image_url ?? null,
        score: Math.max(0, Math.min(100, Math.round(score))),
        analysisId: row.id,
      },
    ]
  })
}

export async function readCheckedProducts(userId: string): Promise<CheckedProduct[]> {
  const { data, error } = await db()
    .from('analyses')
    .select('id, ean, name, product_label, brand, compat_score:result_json->compatibility->score')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(MAX_ANALYSES)
  if (error) throw error
  const rows = ((data ?? []) as unknown as CheckedRow[]).filter((r) => typeof r.compat_score === 'number')
  const codes = rows.map((r) => r.ean).filter((e): e is string => Boolean(e))
  // Sans les photos plutôt que sans le bilan.
  const catalog = codes.length > 0 ? await readCatalogRows(codes).catch(() => []) : []
  return toCheckedProducts(rows, catalog)
}
