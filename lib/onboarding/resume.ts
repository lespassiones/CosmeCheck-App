/**
 * Où reprendre un parcours invité quand l'app se rouvre (fonction pure).
 *
 *   - `account` : il est fini. La personne a payé, ou elle a vu l'offre et
 *     choisi « Plus tard », ou elle est partie se connecter pendant ce lancement
 *     (le retour de Google repasse par ici) ;
 *   - `paywall` : il s'est arrêté devant l'offre. Cas des versions 1.0.8 à
 *     1.0.10, où elle n'avait pas de sortie : ces personnes la retrouvent AVEC
 *     « Plus tard ». C'est aussi le retour depuis « J'ai déjà un compte » ;
 *   - `steps` : il continue à l'étape notée dans le brouillon.
 *
 * Testé dans `lib/__tests__/softPaywall.test.ts`.
 */
import type { OnboardingDraft } from '@/lib/onboarding/draft'

export type GuestResume = 'account' | 'paywall' | 'steps'

export function guestResume(
  draft: Pick<OnboardingDraft, 'completed' | 'step' | 'paywallSeen'>,
  ctx: {
    /** Abonnement pris sur cet appareil, rattaché ou non. */
    paid: boolean
    /** L'écran de compte a déjà été ouvert pendant ce lancement. */
    seenThisLaunch: boolean
  },
): GuestResume {
  if (!draft.completed && draft.step !== 'paywall') return 'steps'
  if (ctx.paid || draft.paywallSeen) return 'account'
  return draft.completed && ctx.seenThisLaunch ? 'account' : 'paywall'
}
