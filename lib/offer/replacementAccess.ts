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

/**
 * Le code sous lequel un produit est compté. Sans code-barres (photo d'étiquette,
 * saisie), un code à lui, tiré de son analyse : 13 chiffres commençant par 2, une
 * série réservée aux usages internes, qu'aucun produit vendu ne porte.
 */
export function accessCode(ean: string | null | undefined, analysisId: string): string {
  const code = canonicalCode(ean)
  if (code) return code
  let n = 0
  for (const c of analysisId) n = (n * 31 + c.charCodeAt(0)) % 999_999_999_989
  return `2${String(n).padStart(12, '0')}`
}

/**
 * Analyse faite avant la nouvelle règle : elle reste ouverte en entier, remplaçants
 * compris. La date est écrite dans le profil au premier lancement de cette version
 * (`components/offer/OfferSince.tsx`) ; tant qu'elle manque, rien n'est « d'avant ».
 */
export function madeBefore(preferences: unknown, createdAt: string | null | undefined): boolean {
  const said = (preferences as { offer_since?: unknown } | null | undefined)?.offer_since
  const since = typeof said === 'string' ? Date.parse(said) : Number.NaN
  const made = createdAt ? Date.parse(createdAt) : Number.NaN
  return Number.isFinite(since) && Number.isFinite(made) && made < since
}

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

/**
 * Celui qu'elle a déjà vu en entier pour ce produit. Il reste le sien : vérifier le produit
 * ensuite change l'ordre de la liste, pas ce qui lui a été donné. Pris dans l'appli
 * (`replacement_given`), ou montré par le parcours.
 */
export function givenReplacement(preferences: unknown, code: string): string | null {
  const prefs = (preferences ?? {}) as {
    replacement_given?: Record<string, unknown> | null
    onboarding?: { scannedEan?: unknown; better?: { ean?: unknown } | null } | null
  }
  const taken = prefs.replacement_given?.[code]
  if (typeof taken === 'string') return taken
  const { scannedEan, better } = prefs.onboarding ?? {}
  const first = typeof scannedEan === 'string' ? (canonicalCode(scannedEan) ?? scannedEan) : null
  return first === code && typeof better?.ean === 'string' ? better.ean : null
}

/** Ce qu'il faut retenir quand elle prend son remplaçant offert. */
export const withGiven = (preferences: unknown, code: string, ean: string) => ({
  replacements: withOpened(openedReplacements(preferences), code),
  replacement_given: { ...(preferences as { replacement_given?: Record<string, string> } | null)?.replacement_given, [code]: ean },
})

/** La même liste, le sien devant. Il n'y est plus (il ne lui va pas) : rien ne bouge. */
export function givenFirst<T extends { ean: string }>(list: readonly T[], given: string | null): T[] {
  const mine = given === null ? undefined : list.find((p) => p.ean === given)
  return mine ? [mine, ...list.filter((p) => p !== mine)] : [...list]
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
