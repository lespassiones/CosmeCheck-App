/**
 * Mesure du parcours et du paywall (17/12/2026).
 *
 * Pourquoi : le parcours et l'offre passent AVANT le compte. Sans mesure, tout
 * ça est invisible : impossible de savoir si les gens partent pendant les
 * questions, devant le prix, ou sur un paiement refusé.
 *
 * Entonnoir à lire dans PostHog :
 *   onboarding_step_viewed (par `step`) → paywall_viewed → checkout_started →
 *   purchase_completed → signup → purchase_linked
 *
 * On n'envoie JAMAIS une réponse (type de peau, soucis, prénom) : seulement le
 * nom de l'écran, la formule et l'issue du paiement.
 *
 * `trial` (24/12/2026) : l'essai gratuit était-il PROPOSÉ à cette personne pour
 * la formule choisie ? Lu dans le magasin, jamais supposé. Un `purchase_completed`
 * avec `trial: true` est un essai commencé, pas un paiement : l'argent arrive (ou
 * pas) à la fin de l'essai, et se lit chez RevenueCat.
 */
import { phCapture, phFlush } from '@/lib/analytics/posthog'

/**
 * Où le paywall est affiché : parcours (sans compte) ou reste de l'app. Les
 * versions 1.0.8 à 1.0.10 envoyaient aussi `locked` (compte sans sortie).
 */
export type PaywallSource = 'onboarding' | 'app'
type Plan = 'monthly' | 'yearly'

// Une étape compte une fois par lancement : revenir en arrière ne gonfle rien.
const seenSteps = new Set<string>()

export function trackOnboardingStep(step: string, index: number, mode: 'guest' | 'member'): void {
  const key = `${mode}:${step}`
  if (seenSteps.has(key)) return
  seenSteps.add(key)
  phCapture('onboarding_step_viewed', { step, index, mode })
}

type PaywallEvents = {
  /** `trial: null` = le magasin n'avait pas encore répondu à cet instant. */
  paywall_viewed: { source: PaywallSource; trial: boolean | null }
  /** `storefront` : pays du compte magasin, `null` s'il est muet lui aussi. */
  paywall_prices_unavailable: { guest: boolean; storefront: string | null }
  paywall_plan_selected: { plan: Plan }
  paywall_signin_tapped: Record<string, never>
  /** « Plus tard », ou retour Android dans le parcours. Rien avant le 31/12/2026 dans le parcours : il n'y avait pas de sortie. */
  paywall_dismissed: { source: PaywallSource }
  paywall_restored: { found: boolean }
  /** Bouton d'achat appuyé alors que le magasin n'a pas donné de produit. */
  checkout_blocked: { reason: 'prices_unavailable' | 'no_plan'; plan: Plan }
  checkout_started: { plan: Plan; guest: boolean; trial: boolean; retry: boolean }
  checkout_cancelled: { plan: Plan; guest: boolean; trial: boolean }
  /**
   * `outcome` : voir `PurchaseOutcome` (`lib/paywall/purchaseError.ts`). `code`,
   * `name` et `native` : la cause technique (`purchaseErrorTrace`).
   */
  checkout_failed: {
    plan: Plan
    guest: boolean
    trial: boolean
    outcome: string
    code: string | null
    name: string | null
    native: string | null
    storefront: string | null
  }
  /** Réponse à l'alerte d'échec. */
  checkout_retry_choice: { choice: 'retry' | 'payment_method' | 'close'; outcome: string }
  purchase_completed: { plan: Plan; guest: boolean; trial: boolean }
  purchase_linked: Record<string, never>
}

/** Envoi immédiat : beaucoup de gens ferment l'app juste après le paywall. */
export function trackPaywall<E extends keyof PaywallEvents>(event: E, properties: PaywallEvents[E]): void {
  phCapture(event, properties)
  phFlush()
}

/** Tests seulement. */
export function resetFunnelForTests(): void {
  seenSteps.clear()
}
