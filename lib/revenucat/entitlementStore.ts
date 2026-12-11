/**
 * Droit `premium` vu par le SDK RevenueCat, observable (useSyncExternalStore).
 *
 * Alimenté par `getCustomerInfo`, les achats et la restauration
 * (`lib/revenucat/client.ts`), remis à faux à la déconnexion. Sert au hard
 * paywall (`lib/paywall/hardPaywall.ts`) : entre l'achat et le webhook qui
 * passe `user_profiles.tier` à premium, c'est la seule preuve d'abonnement.
 */

let entitled = false
const listeners = new Set<() => void>()

export function setStoreEntitled(next: boolean): void {
  if (next === entitled) return
  entitled = next
  listeners.forEach((l) => l())
}

export function isStoreEntitled(): boolean {
  return entitled
}

export function subscribeStoreEntitlement(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
