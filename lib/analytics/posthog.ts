/**
 * PostHog mobile (projet « Cosme Check », EU) — accès PARESSEUX et OTA-safe.
 *
 * QUOI : un client unique memoïsé + helpers de capture. Les événements produit
 * portent les MÊMES noms que le web (signup, onboarding_completed,
 * scan_completed, routine_item_added) + la super-propriété platform='mobile' →
 * le dashboard PostHog « Cosme Check — Mobile + Web » agrège les deux.
 *
 * POURQUOI un require différé (comme lib/notifications/native.ts) :
 * posthog-react-native s'appuie sur des modules natifs Expo (device,
 * application, localization) absents des binaires pré-rebuild. Tout passe par
 * un try/catch memoïsé : binaire sans les modules = analytics no-op, jamais de
 * crash. `premium_started` n'est PAS capturé ici : il part du webhook
 * RevenueCat (source de vérité serveur, pas de double comptage).
 */

import { cleanEvent, OFFER, type EventName } from '@/lib/analytics/events'

// Token PUBLIC d'ingestion (write-only), pas un secret.
const POSTHOG_KEY = 'phc_nVe87LGmXqMGcsovsqoL9mWocA9sDP9U4KVsUhGk9fqz'
const POSTHOG_HOST = 'https://eu.i.posthog.com'

// Volontairement `any` : le package peut être absent du binaire (pré-rebuild).
type PostHogClient = any // eslint-disable-line @typescript-eslint/no-explicit-any

let cached: PostHogClient | null | undefined
let ours: boolean | undefined

/**
 * Nos essais (développement, émulateur, copie branchée à un serveur local) ne se comptent
 * pas : l'entonnoir ne voit que quelques personnes par jour, une soirée d'essais suffit à
 * le fausser. Même règle que Sentry ; dans le doute, c'est un vrai téléphone.
 */
function isOurs(): boolean {
  if (ours === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
      ours = (require('@/lib/reporting/thisDevice') as typeof import('@/lib/reporting/thisDevice')).TRIAL
    } catch {
      ours = false
    }
  }
  return ours
}

function getClient(): PostHogClient | null {
  if (isOurs()) return null
  if (cached !== undefined) return cached
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
    const { PostHog } = require('posthog-react-native')
    // Mesure d'audience reliée à un identifiant technique, sans nom ni e-mail (ce
    // que dit la politique de confidentialité) : pas de session replay, pas de
    // capture automatique des interactions. L'ID Supabase ne sert QUE de
    // distinct_id (cf. phIdentify + useAuth).
    cached = new PostHog(POSTHOG_KEY, {
      host: POSTHOG_HOST,
      enableSessionReplay: false,
    })
    cached.register({ platform: 'mobile' })
  } catch {
    cached = null
  }
  return cached
}

/**
 * Capture un évènement (no-op si module absent). Une seule porte : tout passe par
 * la liste blanche de `lib/analytics/events.ts`. Un évènement, une propriété ou
 * une valeur qui n'y est pas ne part pas : ni réponse de santé, ni produit.
 *
 * `offer` part avec CHAQUE évènement : c'est ce qui sépare avant et après la
 * nouvelle offre (une mise à jour à distance ne change pas le numéro de l'appli).
 * Posé ici, pas par `register`, qui manque parfois au démarrage.
 */
export function phCapture(event: EventName, properties?: Record<string, unknown>): void {
  const clean = cleanEvent(event, properties)
  // Un de nos essais : affiché, pas envoyé.
  if (isOurs()) {
    if (!clean) console.warn('[mesure] REFUSÉ', event)
    else {
      console.log('[mesure]', event, JSON.stringify(clean.properties))
      if (clean.problems.length > 0) console.warn('[mesure] À CORRIGER', event, clean.problems.join(', '))
    }
    return
  }
  if (!clean) return
  try {
    getClient()?.capture(event, { ...clean.properties, offer: OFFER })
  } catch {
    // best-effort : l'analytics ne casse jamais un parcours utilisateur.
  }
}

/** Envoie tout de suite ce qui attend (sinon par lots, toutes les 10 s). */
export function phFlush(): void {
  try {
    void Promise.resolve(getClient()?.flush()).catch(() => {})
  } catch {
    // best-effort : hors ligne, la file est gardée sur l'appareil.
  }
}

/** Relie l'utilisateur connecté (distinct_id = user id Supabase, comme le web). */
export function phIdentify(userId: string, properties?: Record<string, unknown>): void {
  try {
    getClient()?.identify(userId, properties)
  } catch {
    // best-effort
  }
}

/**
 * Déconnexion : repart sur un profil anonyme. À n'appeler QUE sur une vraie
 * déconnexion : `reset()` change l'identifiant et efface les super-propriétés,
 * d'où `platform` reposé juste après.
 */
export function phReset(): void {
  try {
    getClient()?.reset()
    getClient()?.register({ platform: 'mobile' })
  } catch {
    // best-effort
  }
}
