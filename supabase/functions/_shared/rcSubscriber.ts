/**
 * Lecture d'un abonné RevenueCat (API REST v1) et décision d'accès.
 *
 * Sert à `subscription-sync` (après un achat fait AVANT le compte) et au
 * webhook (TRANSFER). `decideFromSubscriber` est PURE, testée dans
 * `lib/__tests__/rcSubscriber.test.ts`.
 */

export interface SubscriberDecision {
  /** Accès de PRODUCTION en cours. */
  active: boolean
  reason: "actif" | "bac_a_sable" | "expire" | "aucun_achat"
  patch: { subscription_status: string; current_period_end: string | null; trial_end: string | null } | null
}

type Rec = Record<string, unknown>
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : null)
const ms = (v: unknown): number | null => {
  if (typeof v !== "string") return null
  const t = Date.parse(v)
  return Number.isNaN(t) ? null : t
}

export function decideFromSubscriber(json: unknown, now: number): SubscriberDecision {
  const none = (reason: SubscriberDecision["reason"]): SubscriberDecision => ({ active: false, reason, patch: null })
  const subscriber = rec(rec(json)?.subscriber)
  const ent = rec(rec(subscriber?.entitlements)?.premium)
  if (!ent) return none("aucun_achat")

  const product = typeof ent.product_identifier === "string" ? ent.product_identifier : ""
  const sub = rec(rec(subscriber?.subscriptions)?.[product])

  // Fin d'accès, délai de grâce compris. `null` côté RevenueCat = sans fin.
  const ends = [ms(ent.expires_date), ms(ent.grace_period_expires_date)].filter((t): t is number => t !== null)
  const end = ends.length ? Math.max(...ends) : null
  if (end !== null && end <= now) return none("expire")
  if (sub?.refunded_at) return none("expire")
  // Même règle que le webhook : un achat de test n'ouvre rien en production.
  if (sub?.is_sandbox === true) return none("bac_a_sable")

  const trial = sub?.period_type === "trial"
  const iso = end === null ? null : new Date(end).toISOString()
  return {
    active: true,
    reason: "actif",
    patch: {
      subscription_status: sub?.unsubscribe_detected_at ? "cancel_at_period_end" : trial ? "trialing" : "active",
      current_period_end: iso,
      trial_end: trial ? iso : null,
    },
  }
}

/** Lit l'abonné chez RevenueCat. Lève si la réponse n'est pas exploitable. */
export async function fetchSubscriber(appUserId: string, secretKey: string): Promise<unknown> {
  const r = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(appUserId)}`, {
    headers: { Authorization: `Bearer ${secretKey}` },
    signal: AbortSignal.timeout(10_000),
  })
  if (!r.ok) throw new Error(`RevenueCat ${r.status}`)
  return await r.json()
}
