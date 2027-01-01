/**
 * Les produits qu'elle a remplacés dans sa routine, gardés dans son profil
 * (`preferences.replaced`). Ils restent dans l'historique avec leur score, mais ne sont plus
 * « à remplacer ». Écrit par `hooks/useReplaceInRoutine.ts`, lu par `readOfferPerson`.
 *
 * Pur, essayé dans `lib/__tests__/replaced.test.ts`.
 */
import { canonicalCode } from '@/lib/history/codes'

/** La clé d'un produit dans le bilan : son code-barres, sinon son analyse. */
export const productKey = (p: { analysisId: string; ean: string | null | undefined }): string =>
  canonicalCode(p.ean) ?? p.analysisId

export function readReplaced(preferences: unknown): string[] {
  const list = (preferences as { replaced?: unknown } | null | undefined)?.replaced
  return Array.isArray(list) ? list.filter((k): k is string => typeof k === 'string') : []
}

/** `out` sort de la routine, `back` y revient ou y entre. Ce qu'il faut écrire dans le profil. */
export function withReplaced(preferences: unknown, p: { out?: string; back?: string }): { replaced: string[] } {
  const kept = readReplaced(preferences).filter((k) => k !== p.out && k !== p.back)
  return { replaced: p.out && p.out !== p.back ? [...kept, p.out] : kept }
}
