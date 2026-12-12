/**
 * Hard paywall (décision de Brian du 12/12/2026).
 *
 * Le parcours invité laisse scanner UN produit gratuitement (étape `scan`,
 * lectures publiques sans compte). Ensuite : compte, puis paywall SANS sortie.
 * Une personne qui ne paie pas ne traverse pas le paywall : elle n'a que
 * l'achat, « Restaurer mes achats », les documents légaux, la déconnexion et
 * la suppression du compte (Apple 5.1.1 v).
 *
 * Les comptes créés AVANT la bascule restent gratuits (5 crédits par semaine,
 * tableau Gratuit / Premium, « Plus tard ») : on ne coupe pas l'accès à des
 * gens qui utilisent l'app sans avoir jamais vu de mur.
 *
 * Abonné = `profile.tier === 'premium'` (webhook RevenueCat) OU droit actif
 * vu directement par le SDK. Le second couvre les secondes qui séparent l'achat
 * de l'arrivée du webhook : sans lui, la garde renverrait au paywall quelqu'un
 * qui vient de payer.
 *
 * Tout est pur ici, testé dans `lib/__tests__/hardPaywall.test.ts`.
 */

/** Comptes créés à partir de cet instant : hard paywall. Avant : gratuits. */
export const HARD_PAYWALL_FROM = '2026-12-12T00:00:00+01:00'

const CUTOFF_MS = Date.parse(HARD_PAYWALL_FROM)

/**
 * Compte gratuit d'avant la bascule. Date de création illisible ou absente :
 * on ne bloque PAS (fail-open), un compte sans date est forcément ancien ou
 * anormal, et un mur à tort coûte plus cher qu'un accès gratuit de trop.
 */
export function isLegacyFreeAccount(userCreatedAt: string | null | undefined): boolean {
  if (!userCreatedAt) return true
  const t = Date.parse(userCreatedAt)
  if (Number.isNaN(t)) return true
  return t < CUTOFF_MS
}

export interface HardPaywallInput {
  /** `auth.users.created_at` de la session. */
  userCreatedAt: string | null | undefined
  /** `user_profiles.tier`. */
  tier: string | null | undefined
  /** Droit `premium` actif selon le SDK RevenueCat. */
  storeEntitled: boolean
}

export function isSubscriber(i: Pick<HardPaywallInput, 'tier' | 'storeEntitled'>): boolean {
  return i.tier === 'premium' || i.storeEntitled
}

/** Vrai = cette personne ne doit voir que le paywall, sans sortie. */
export function isHardPaywallLocked(i: HardPaywallInput): boolean {
  if (isSubscriber(i)) return false
  return !isLegacyFreeAccount(i.userCreatedAt)
}
