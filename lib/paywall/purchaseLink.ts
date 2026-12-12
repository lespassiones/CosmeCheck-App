/**
 * Achat fait AVANT le compte : quand considérer qu'il est bien rattaché.
 *
 * Après un achat (ou une restauration) sans compte, l'appareil garde une note
 * « à rattacher » (`pendingPurchase.ts`). Elle ne s'efface que sur une réponse
 * certaine. Tant qu'elle est là : la personne n'est JAMAIS renvoyée au
 * paywall, et l'app réessaie (connexion, retour au premier plan, lancement).
 *
 * Pur, testé dans `lib/__tests__/purchaseLink.test.ts`.
 */

export interface PendingPurchase {
  at: number
}

/** Attentes entre deux essais d'une même série, en ms. */
export const LINK_DELAYS_MS: readonly number[] = [0, 1500, 4000, 10000, 20000, 40000]

/**
 * Au-delà, une note que ni le magasin ni le serveur ne confirment est
 * abandonnée : remboursement, ou paiement en attente jamais validé.
 */
export const PENDING_MAX_MS = 3 * 24 * 60 * 60 * 1000

export function parsePending(raw: string | null): PendingPurchase | null {
  if (!raw) return null
  try {
    const at = (JSON.parse(raw) as { at?: unknown }).at
    return typeof at === 'number' && Number.isFinite(at) ? { at } : null
  } catch {
    return null
  }
}

/** Réponse de `subscription-sync`. `null` = pas de réponse exploitable. */
export type ServerAnswer = { premium: boolean; reason?: string } | null

export type LinkStep =
  /** Premium confirmé par le serveur. */
  | 'linked'
  /** Achat de test (TestFlight, vérificateur Apple) : l'accès vient du magasin seul. */
  | 'sandbox'
  /** Rien à rattacher, et c'est certain. */
  | 'nothing'
  | 'retry'

export function linkStep(i: {
  pending: PendingPurchase | null
  /** Droit actif selon le SDK, APRÈS rattachement à l'identifiant du compte. */
  entitled: boolean
  server: ServerAnswer
  now: number
}): LinkStep {
  if (i.server?.premium) return 'linked'
  if (!i.server) return 'retry'
  if (i.entitled && i.server.reason === 'bac_a_sable') return 'sandbox'
  // Le magasin dit oui, le serveur pas encore : RevenueCat n'a pas fini.
  if (i.entitled) return 'retry'
  // Deux « non » : on n'y croit que si l'achat est ancien, ou s'il n'y en a pas.
  if (!i.pending || i.now - i.pending.at > PENDING_MAX_MS) return 'nothing'
  return 'retry'
}
