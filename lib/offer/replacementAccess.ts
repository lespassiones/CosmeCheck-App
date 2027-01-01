/**
 * Qui peut voir les remplaçants d'un produit : la règle de Premium
 * (`OFFRE.md`, partie 2). Gratuit : on sait ce qui ne va pas. Premium : on sait quoi
 * mettre à la place. Un remplaçant est offert par compte, montré en entier.
 *
 * Le serveur tient le compte (`lib/offer/askAccess.ts`). S'il ne répond pas, la
 * mémoire du profil (`preferences.replacements`) décide : jamais un écran vide,
 * jamais tout ouvert par erreur.
 *
 * Pur, essayé dans `lib/__tests__/replacementAccess.test.ts`.
 */
import { canonicalCode } from '@/lib/history/codes'
import { ALL_REPLACEMENTS } from '@/lib/offer/rules'

/**
 *   - `all`  : tous ouverts (Premium, ou verrou retiré à distance) ;
 *   - `one`  : son remplaçant offert est sur ce produit, le meilleur est montré ;
 *   - `free` : fermé, mais son remplaçant offert est encore à prendre ;
 *   - `none` : fermé, elle a déjà vu le sien.
 */
export type ReplacementAccess = 'all' | 'one' | 'free' | 'none'

/** Réponse du serveur. `null` : illisible, la mémoire du profil décide. */
export function readAccess(data: unknown): ReplacementAccess | null {
  const r = (data ?? {}) as { ok?: unknown; access?: unknown; why?: unknown }
  if (r.ok !== true) return null
  if (r.access === 'all' || r.access === 'one') return r.access
  return r.access === 'none' ? (r.why === 'free_available' ? 'free' : 'none') : null
}

/** Produits dont le remplaçant a déjà été offert, gardés dans le profil. */
export function openedReplacements(preferences: unknown): string[] {
  const list = (preferences as { replacements?: unknown } | null | undefined)?.replacements
  return Array.isArray(list) ? list.filter((code): code is string => typeof code === 'string') : []
}

/** La même liste avec ce produit en plus. */
export function withOpened(opened: readonly string[], ean: string): string[] {
  const code = canonicalCode(ean) ?? ean
  return opened.includes(code) ? [...opened] : [...opened, code]
}

export function localAccess(p: {
  premium: boolean
  /** Remplaçants offerts par compte (`OfferRules.replacements`). */
  offered: number
  opened: readonly string[]
  ean: string
}): ReplacementAccess {
  if (p.premium || p.offered === ALL_REPLACEMENTS) return 'all'
  if (p.opened.includes(canonicalCode(p.ean) ?? p.ean)) return 'one'
  return p.opened.length < p.offered ? 'free' : 'none'
}
