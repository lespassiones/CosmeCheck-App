/** Ce qu'une analyse gardée dit au calcul du score : sa note, et où le produit se met. Pur. */
import type { Sheet } from '@/lib/onboarding/draft'

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)

export function sheetOf(result: unknown, note: number | null, categoryPrecise: string | null | undefined): Sheet {
  const r = (result && typeof result === 'object' ? result : {}) as Record<string, unknown>
  return {
    note,
    catalogCategory: text(r.catalogCategory),
    categories: [text(r.category)],
    productType: text(r.productType),
    categoryPrecise: categoryPrecise ?? null,
  }
}
