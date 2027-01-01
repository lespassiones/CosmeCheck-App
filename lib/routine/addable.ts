/**
 * Ce qu'on peut ajouter à sa routine : ses produits vérifiés qui n'y sont pas encore, un
 * par produit, le plus récent. Pur, essayé dans `lib/__tests__/routineAddable.test.ts`.
 */
import { canonicalCode } from '@/lib/history/codes'

interface Verified {
  id: string
  /** Code-barres normalisé, `null` pour une liste collée. */
  code: string | null
}

interface InRoutine {
  analysis_id: string
  analysis: { ean: string | null } | null
}

/** `kept` : ajoutés à l'instant, ils restent à l'écran avec leur coche. */
export function addableProducts<T extends Verified>(
  products: readonly T[],
  routine: readonly InRoutine[],
  kept: ReadonlySet<string> = new Set(),
): T[] {
  const ids = new Set(routine.map((r) => r.analysis_id))
  const codes = new Set(routine.flatMap((r) => canonicalCode(r.analysis?.ean) ?? []))
  const seen = new Set<string>()
  return products.filter((p) => {
    if (p.code) {
      if (seen.has(p.code)) return false
      seen.add(p.code)
    }
    return kept.has(p.id) || !(ids.has(p.id) || (p.code !== null && codes.has(p.code)))
  })
}
