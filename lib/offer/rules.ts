/**
 * Les règles du gratuit, à un seul endroit (`OFFRE.md`, parties 2 et 3).
 *
 * Gratuit : on sait ce qui ne va pas. Premium : on sait quoi mettre à la place,
 * pour tous ses produits. En clair : 3 réponses de Perle la première semaine,
 * puis 1 par semaine, et 1 remplaçant offert.
 *
 * RIEN n'est écrit en dur dans un écran : le palier se lit dans `credit_tiers`,
 * le reste dans `app_config`. Brian peut donc desserrer sans nouvelle version, et
 * l'appli dit toujours ce que le serveur fait vraiment.
 *
 * Pur : l'heure est un paramètre.
 */

/** Combien de remplaçants un compte peut ouvrir : -1 = tous. */
export const ALL_REPLACEMENTS = -1

export interface OfferRules {
  /** Réponses de Perle rendues à chaque période, en gratuit. */
  amount: number
  /** `daily`, `weekly`, `monthly`… : la période de `credit_tiers`. */
  period: string
  /** Réponses offertes une seule fois, à l'arrivée. */
  welcome: number
  /** Réponses par jour en Premium. `null` : pas lues, on n'écrit aucun nombre. */
  premiumPerDay: number | null
  /** Remplaçants offerts par compte (`ALL_REPLACEMENTS` : aucun verrou). */
  replacements: number
  /** Jours sans ouvrir l'appli avant que l'offre puisse se montrer au retour. */
  returnDays: number
}

/** Quand le serveur ne répond pas. Mêmes valeurs que la base à la sortie. */
export const DEFAULT_RULES: OfferRules = {
  amount: 1,
  period: 'weekly',
  welcome: 2,
  premiumPerDay: 50,
  replacements: 1,
  returnDays: 7,
}

interface Tier {
  amount: number
  period: string
}

/**
 * `tiers` : `undefined` tant que rien n'est lu. Un palier lu SANS les nouveaux
 * réglages vient d'un serveur d'avant la sortie : il n'offre pas les deux
 * réponses de bienvenue, on ne les annonce donc pas.
 */
export function readOfferRules(
  tiers: { free: Tier | null; premium: Tier | null } | undefined,
  config: {
    free_replacements: number | null
    paywall_return_days: number | null
    free_welcome_credits: number | null
  },
): OfferRules {
  const free = tiers?.free
  const premium = tiers?.premium
  return {
    amount: free?.amount ?? DEFAULT_RULES.amount,
    period: free?.period ?? DEFAULT_RULES.period,
    welcome: config.free_welcome_credits ?? (free ? 0 : DEFAULT_RULES.welcome),
    premiumPerDay: premium ? (premium.period === 'daily' ? premium.amount : null) : DEFAULT_RULES.premiumPerDay,
    replacements: config.free_replacements ?? DEFAULT_RULES.replacements,
    returnDays: config.paywall_return_days ?? DEFAULT_RULES.returnDays,
  }
}

/** Réponses gratuites de la première période, bienvenue comprise. */
export const firstAnswers = (rules: OfferRules): number => rules.amount + rules.welcome

/** Lundi suivant, à midi (loin des changements d'heure). Un lundi : celui d'après. */
export function nextMonday(now: Date): Date {
  const daysAhead = ((8 - now.getDay()) % 7) || 7
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysAhead, 12)
}

/**
 * Le jour où elle aura tout vérifié sans payer : lundi prochain, puis un lundi de
 * plus tant qu'il reste des produits.
 *
 * `null` quand il n'y a rien à dire : ses réponses gratuites suffisent, ou elles
 * ne reviennent pas chaque semaine. On n'écrit jamais une durée approximative.
 */
export function freeFinishDate(p: { left: number; answers: number; rules: OfferRules; now: Date }): Date | null {
  const missing = p.left - Math.max(0, p.answers)
  if (missing <= 0 || p.rules.period !== 'weekly' || p.rules.amount <= 0) return null
  const monday = nextMonday(p.now)
  const weeks = Math.ceil(missing / p.rules.amount)
  return new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7 * (weeks - 1), 12)
}

const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const MONTHS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
]

/** « lundi 11 janvier », « lundi 1er mars ». Sans dépendre de la langue du téléphone. */
export function frenchDay(date: Date): string {
  const day = date.getDate()
  return `${DAYS[date.getDay()]} ${day === 1 ? '1er' : day} ${MONTHS[date.getMonth()]}`
}

/** Quand revient une réponse gratuite : « lundi », « demain »… `null` : elle ne revient pas. */
export function nextFreeAnswer(rules: Pick<OfferRules, 'period' | 'amount'>, now: Date): string | null {
  if (rules.amount <= 0) return null
  switch (rules.period) {
    case 'daily':
      return 'demain'
    case 'weekly':
      return now.getDay() === 1 ? 'lundi prochain' : 'lundi'
    case 'monthly':
      return 'le mois prochain'
    default:
      return null
  }
}
