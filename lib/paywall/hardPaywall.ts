/**
 * Hard paywall (décision de Brian du 12/12/2026) : on ne paie pas, on ne passe pas.
 *
 * Le parcours invité laisse scanner UN produit gratuitement (étape `scan`,
 * lectures publiques sans compte). Ensuite : compte, puis paywall SANS sortie.
 * Une personne qui ne paie pas n'a que l'achat, « Restaurer mes achats », les
 * documents légaux, la déconnexion et la suppression du compte (Apple 5.1.1 v).
 *
 * ── Qui est concerné ─────────────────────────────────────────────────────
 * Les comptes ouverts AVEC la nouvelle version, et eux seuls. Le parcours
 * marque le compte au moment où il l'écrit (`hard_paywall`, voir
 * `buildOnboardingPreferences`). Une date seule ne suffisait pas : quelqu'un
 * qui s'inscrit sur une ancienne version après la bascule passe son paywall par
 * « Plus tard », et la mise à jour l'aurait enfermé dehors après coup. « Tous
 * ceux qui ont déjà créé un compte, on ne les bloque pas. »
 * La date reste un second verrou : un vieux compte resté sans profil ferait le
 * nouveau parcours et serait marqué, alors qu'il existait déjà.
 *
 * Abonné = `profile.tier === 'premium'` (webhook RevenueCat) OU droit actif
 * vu directement par le SDK. Le second couvre les secondes qui séparent l'achat
 * de l'arrivée du webhook : sans lui, la garde renverrait au paywall quelqu'un
 * qui vient de payer.
 *
 * Tout est pur ici, testé dans `lib/__tests__/hardPaywall.test.ts`.
 */

/** Clé de `preferences` posée par le parcours sur un compte neuf. */
export const HARD_PAYWALL_PREF = 'hard_paywall'

/** Un compte créé avant cet instant n'est jamais concerné, même marqué. */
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

/** Le compte a été marqué par le parcours de la nouvelle version. */
export function isMarkedHardPaywall(preferences: unknown): boolean {
  if (!preferences || typeof preferences !== 'object') return false
  return (preferences as Record<string, unknown>)[HARD_PAYWALL_PREF] === true
}

/**
 * Faut-il marquer ce compte à la fin du parcours ? Non s'il a déjà servi :
 * parcours déjà vu ou paywall déjà passé (connexion à un ancien compte après
 * avoir refait le parcours en invité).
 */
export function shouldMarkHardPaywall(current: Record<string, unknown>): boolean {
  if (isMarkedHardPaywall(current)) return true
  return current.onboardingShown !== true && current.paywall_shown !== true
}

export interface HardPaywallInput {
  /** `user_profiles.preferences`. */
  preferences: unknown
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
  return isMarkedHardPaywall(i.preferences) && !isLegacyFreeAccount(i.userCreatedAt)
}
