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
import type { EventName, EventProps } from '@/lib/analytics/events'
import { phCapture, phFlush } from '@/lib/analytics/posthog'

export type { PaywallSource } from '@/lib/analytics/events'

// Une étape compte une fois par lancement : revenir en arrière ne gonfle rien.
const seenSteps = new Set<string>()

export function trackOnboardingStep(step: string, index: number, mode: 'guest' | 'member'): void {
  const key = `${mode}:${step}`
  if (seenSteps.has(key)) return
  seenSteps.add(key)
  phCapture('onboarding_step_viewed', { step, index, mode })
}

/**
 * Envoi immédiat : beaucoup de gens ferment l'app juste après l'offre. Les
 * propriétés permises, et leurs valeurs, sont dans `lib/analytics/events.ts` :
 * une source oubliée est une erreur dès l'écriture.
 */
export function trackPaywall<E extends EventName>(event: E, properties: EventProps<E>): void {
  phCapture(event, properties as Record<string, unknown>)
  phFlush()
}

/** Tests seulement. */
export function resetFunnelForTests(): void {
  seenSteps.clear()
}
