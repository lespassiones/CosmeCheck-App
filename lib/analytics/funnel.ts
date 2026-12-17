/**
 * Mesure du parcours et du paywall (17/12/2026).
 *
 * Pourquoi : depuis le hard paywall, on ne crée un compte qu'APRÈS avoir payé.
 * Tout ce qui se passe avant était invisible : impossible de savoir si les gens
 * partent pendant les questions, devant le prix, ou sur un paiement refusé.
 *
 * Entonnoir à lire dans PostHog :
 *   onboarding_step_viewed (par `step`) → paywall_viewed → checkout_started →
 *   purchase_completed → signup → purchase_linked
 *
 * On n'envoie JAMAIS une réponse (type de peau, soucis, prénom) : seulement le
 * nom de l'écran, la formule et l'issue du paiement.
 */
import { phCapture, phFlush } from '@/lib/analytics/posthog'

/** Où le paywall est affiché : parcours (sans compte), compte bloqué, reste de l'app. */
export type PaywallSource = 'onboarding' | 'locked' | 'app'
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
  paywall_viewed: { source: PaywallSource }
  paywall_prices_unavailable: { guest: boolean }
  paywall_plan_selected: { plan: Plan }
  paywall_signin_tapped: Record<string, never>
  paywall_dismissed: Record<string, never>
  paywall_restored: { found: boolean }
  /** Bouton d'achat appuyé alors que le magasin n'a pas donné de produit. */
  checkout_blocked: { reason: 'prices_unavailable' | 'no_plan'; plan: Plan }
  checkout_started: { plan: Plan; guest: boolean }
  checkout_cancelled: { plan: Plan; guest: boolean }
  /** `outcome` : voir `PurchaseOutcome` (`lib/paywall/purchaseError.ts`). */
  checkout_failed: { plan: Plan; guest: boolean; outcome: string }
  purchase_completed: { plan: Plan; guest: boolean }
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
