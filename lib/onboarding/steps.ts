/**
 * Ordre et visibilité des écrans de l'onboarding « Le diagnostic de Perle ».
 *
 * Deux modes partagent le même parcours :
 *   - `guest`  : personne non connectée. Le parcours commence par l'accroche,
 *     se termine par l'engagement puis le paywall sans sortie (12/12/2026) ;
 *     une fois payé, l'écran de compte (/(auth)/welcome) enregistre les
 *     réponses et l'abonnement est rattaché au compte (PurchaseLinker).
 *   - `member` : personne déjà connectée qui n'a pas de profil (ancien compte,
 *     compte de démonstration Apple rejoué). Pas d'accroche, pas de prénom si
 *     on l'a déjà, et les réponses sont écrites directement à la fin.
 *
 * Tout est pur ici : la décision de ce qui s'affiche est testée
 * (`lib/__tests__/onboardingSteps.test.ts`).
 */

export type StepId =
  | 'hook1'
  | 'hook2'
  | 'consent'
  | 'name'
  | 'pain'
  | 'motivation'
  | 'skinTest'
  | 'skinReveal'
  | 'bodySkin'
  | 'concerns'
  | 'since'
  | 'tried'
  | 'truth'
  | 'goals'
  | 'restrictions'
  | 'volume'
  | 'projection'
  | 'abandoned'
  | 'price'
  | 'plan'
  | 'scan'
  | 'verdict'
  | 'hair'
  | 'notifications'
  | 'montage'
  | 'compat'
  | 'goalsCoverage'
  | 'commit'
  | 'paywall'

export type FlowMode = 'guest' | 'member'

export const STEP_ORDER: readonly StepId[] = [
  'hook1',
  'hook2',
  'consent',
  'name',
  'pain',
  'motivation',
  'skinTest',
  'skinReveal',
  'bodySkin',
  'concerns',
  // Qualification (12/12/2026) : depuis quand, et ce qui a déjà été essayé,
  // juste avant « La vérité ». Seulement s'il y a un souci.
  'since',
  'tried',
  'truth',
  'goals',
  'restrictions',
  'volume',
  'projection',
  'abandoned',
  // Prix d'un soin (12/12/2026) : les euros perdus, repris au plan et au
  // paywall. Seulement si un produit a été arrêté.
  'price',
  'plan',
  'scan',
  'verdict',
  'hair',
  'notifications',
  'montage',
  // Score de compatibilité du produit scanné, juste après le montage (le
  // profil est complet, cheveux compris) et juste AVANT le paywall : l'app a
  // fait ses preuves sur un vrai produit (demande du 24/10/2026).
  'compat',
  // Couverture des objectifs par ce produit, puis le paywall : le bouton de
  // cet écran est l'élan vers l'abonnement (demande du 24/10/2026).
  'goalsCoverage',
  // Engagement et transparence sur l'abonnement, dernier écran avant le compte
  // (12/12/2026, hard paywall juste après l'inscription).
  'commit',
  // Paywall sans sortie, AVANT le compte (demande de Brian du 12/12/2026) : on
  // paie, on se connecte, et l'abonnement est rattaché au compte ouvert.
  'paywall',
]

/**
 * Étapes qui recueillent des données de santé (RGPD, article 9) : elles ne
 * s'affichent qu'après un consentement explicite. Refuser le consentement les
 * saute toutes, le reste du parcours reste identique.
 */
export const HEALTH_STEPS: ReadonlySet<StepId> = new Set<StepId>([
  'skinTest',
  'skinReveal',
  'bodySkin',
  'concerns',
  'goals',
  'restrictions',
  'hair',
  'goalsCoverage',
  'since',
  'tried',
])

/** Écrans plein cadre, sans en-tête ni barre de progression. */
export const NO_CHROME: ReadonlySet<StepId> = new Set<StepId>([
  'hook1',
  'hook2',
  'consent',
  'plan',
  'montage',
  'compat',
  'goalsCoverage',
  'commit',
  'paywall',
])

export interface StepContext {
  mode: FlowMode
  /** `null` = pas encore répondu. */
  consentGranted: boolean | null
  /** Consentement déjà donné AVANT ce parcours (compte existant). */
  consentAlreadyGiven: boolean
  /** Prénom déjà connu (compte existant). */
  hasKnownName: boolean
  /** Un produit a été choisi à l'étape scan : le verdict a de quoi s'afficher. */
  hasScannedProduct: boolean
  /** Le produit scanné a une note catalogue : le score de compatibilité est calculable. */
  hasProductScore?: boolean
  /** Un objectif coché, ou un profil (peau, soucis, cheveux) dont on peut en tirer. */
  hasGoalBasis?: boolean
  /** Au moins un souci coché (écrans « depuis quand » et « déjà essayé »). */
  hasConcerns?: boolean
  /** Abonnement pris sur cet appareil, en attente d'un compte. */
  hasPaid?: boolean
  /** Au moins un produit arrêté cette année (écran du prix). */
  hasAbandoned?: boolean
}

export function visibleSteps(ctx: StepContext): StepId[] {
  return STEP_ORDER.filter((id) => {
    if (ctx.mode === 'member' && (id === 'hook1' || id === 'hook2')) return false
    if (id === 'name' && ctx.mode === 'member' && ctx.hasKnownName) return false
    if (id === 'consent' && ctx.consentAlreadyGiven) return false
    if (HEALTH_STEPS.has(id) && ctx.consentGranted === false) return false
    if (id === 'verdict' && !ctx.hasScannedProduct) return false
    if (id === 'compat' && (!ctx.hasScannedProduct || !ctx.hasProductScore)) return false
    if (id === 'goalsCoverage' && (!ctx.hasScannedProduct || !ctx.hasGoalBasis)) return false
    // Paywall AVANT le compte pour un invité (12/12/2026), sauf s'il a déjà
    // payé. Déjà connecté : il vient ensuite, via /offre (AuthGuard).
    if (id === 'paywall') return ctx.mode === 'guest' && !ctx.hasPaid
    if ((id === 'since' || id === 'tried') && !ctx.hasConcerns) return false
    if (id === 'price' && !ctx.hasAbandoned) return false
    return true
  })
}

/**
 * Remplissage de la barre (0 à 100).
 *
 * La courbe est volontairement concave (exposant < 1) : la barre avance vite
 * au début, l'effort paraît court. Le dernier écran à barre (notifications)
 * atteint 100 %.
 */
export function progressPercent(step: StepId, steps: readonly StepId[]): number {
  const tracked = steps.filter((s) => !NO_CHROME.has(s))
  const i = tracked.indexOf(step)
  if (i < 0) return 0
  const t = (i + 1) / tracked.length
  return Math.round(100 * Math.pow(t, 0.8))
}

/** Étape suivante dans la liste visible, ou `null` en fin de parcours. */
export function nextStep(current: StepId, steps: readonly StepId[]): StepId | null {
  const i = steps.indexOf(current)
  if (i < 0) return steps[0] ?? null
  return steps[i + 1] ?? null
}

/** Étape précédente dans la liste visible, ou `null` au début. */
export function previousStep(current: StepId, steps: readonly StepId[]): StepId | null {
  const i = steps.indexOf(current)
  if (i <= 0) return null
  return steps[i - 1] ?? null
}
