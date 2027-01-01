/**
 * report — point d'intégration UNIQUE pour le reporting d'erreurs.
 *
 * Toutes les erreurs critiques de l'app passent par `reportError()` :
 * AppErrorBoundary, catch dans les hooks, timeouts réseau, etc.
 * Sentry est initialisé au boot dans app/_layout.tsx via `initSentry()`.
 */

import * as Sentry from '@sentry/react-native'
import * as Device from 'expo-device'
import { Platform } from 'react-native'

import { isTrial } from './trial'

/** Développement, émulateur ou copie branchée à un serveur local : voir `trial.ts`. */
const trial = isTrial({
  dev: typeof __DEV__ !== 'undefined' && __DEV__ === true,
  os: Platform.OS,
  isDevice: Device.isDevice,
  names: [Device.modelName, Device.productName],
  server: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
})

export function initSentry(): void {
  Sentry.init({
    dsn: 'https://10704bac96253f6579f7bc2459625abd@o4511507951386624.ingest.de.sentry.io/4511875471179856',
    enabled: !trial,
    // `enabled` ne coupe que le JavaScript : sans ceci, la partie native
    // enverrait encore les plantages de nos essais.
    enableNative: !trial,
    tracesSampleRate: 0.1,
  })
}

export function reportError(
  error: unknown,
  context?: Record<string, unknown>,
): void {
  if (trial) {
    // eslint-disable-next-line no-console
    console.error('[reportError]', error, context ?? '')
    return
  }
  Sentry.captureException(error, { extra: context })
}

/**
 * Remonte un fait qui n'est pas une exception.
 *
 * Pourquoi ça existe : le 07/09/2026, un paywall refusait la vente sur les
 * iPhone et la seule trace était une ligne grise à l'écran, qu'il fallait
 * qu'une personne lise et recopie. Un diagnostic qui dépend de quelqu'un qui
 * regarde n'est pas un diagnostic. Celui-ci arrive dans Sentry tout seul, pour
 * TOUS les appareils, y compris ceux qu'on n'a pas en main.
 *
 * Niveau `warning` : ce n'est pas un plantage, mais ça mérite une alerte — une
 * vente refusée coûte plus cher qu'une exception rattrapée.
 */
export function reportMessage(message: string, context?: Record<string, unknown>): void {
  if (trial) {
    // eslint-disable-next-line no-console
    console.warn('[reportMessage]', message, context ?? '')
    return
  }
  Sentry.captureMessage(message, { level: 'warning', extra: context })
}
