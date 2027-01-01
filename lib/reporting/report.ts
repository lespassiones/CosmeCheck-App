/**
 * report — point d'intégration UNIQUE pour le reporting d'erreurs.
 *
 * Toutes les erreurs critiques de l'app passent par `reportError()` :
 * AppErrorBoundary, catch dans les hooks, timeouts réseau, etc.
 * Sentry est initialisé au boot dans app/_layout.tsx via `initSentry()`.
 */

import * as Sentry from '@sentry/react-native'

import { TRIAL } from './thisDevice'

export function initSentry(): void {
  Sentry.init({
    dsn: 'https://10704bac96253f6579f7bc2459625abd@o4511507951386624.ingest.de.sentry.io/4511875471179856',
    enabled: !TRIAL,
    // `enabled` ne coupe que le JavaScript : sans ceci, la partie native
    // enverrait encore les plantages de nos essais.
    enableNative: !TRIAL,
    tracesSampleRate: 0.1,
  })
}

export function reportError(
  error: unknown,
  context?: Record<string, unknown>,
): void {
  if (TRIAL) {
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
  if (TRIAL) {
    // eslint-disable-next-line no-console
    console.warn('[reportMessage]', message, context ?? '')
    return
  }
  Sentry.captureMessage(message, { level: 'warning', extra: context })
}
