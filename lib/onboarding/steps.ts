/**
 * Ordre et visibilité des écrans de l'onboarding « Le diagnostic de Perle ».
 *
 * Deux modes partagent le même parcours :
 *   - `guest`  : personne non connectée. Le parcours commence par l'accroche et
 *     se termine par l'offre. Abonnement ou « Plus tard »
 *     (31/12/2026), l'écran de compte (/(auth)/welcome) enregistre ensuite les
 *     réponses ; un abonnement est rattaché au compte (PurchaseLinker).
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
  | 'promise'
  | 'verdict'
  | 'hair'
  | 'notifications'
  | 'montage'
  | 'compat'
  | 'alternative'
  | 'goalsCoverage'
  | 'commit'
  | 'paywall'

export type FlowMode = 'guest' | 'member'

/**
 * Le parcours du 31/12/2026 : 29 écrans devenus 18 (14 sans l'accord santé).
 *
 * POURQUOI le scan au 4e écran : le premier résultat arrivait après 3 min 54.
 * On montre d'abord ce que l'appli sait faire, sur SON produit ; les questions
 * viennent ensuite, quand elle sait à quoi elles servent. L'accord santé suit le
 * verdict, au moment où il sert (« est-il fait pour toi ? »).
 *
 * Règle de tri : une question reste seulement si sa réponse change un écran
 * qu'elle voit ensuite.
 */
export const STEP_ORDER: readonly StepId[] = [
  'hook1',
  'name',
  'pain',
  'scan',
  // Ce que le flacon promet, puis ce que dit sa liste (`lib/onboarding/promise.ts`).
  'promise',
  'verdict',
  'consent',
  // Une seule de ces trois ouvre les questions, selon le produit scanné :
  // cheveux, corps ou visage. Pour les cheveux, le visage suit.
  'hair',
  'bodySkin',
  'skinTest',
  'concerns',
  // « Depuis quand » et « déjà essayé », fondus en un écran.
  'tried',
  'restrictions',
  'volume',
  'abandoned',
  // Prix d'un soin, seulement si un produit a été arrêté.
  'price',
  'montage',
  // Son score, puis mieux que son produit : l'app a fait ses preuves sur un vrai
  // produit AVANT de parler d'argent.
  'compat',
  'alternative',
  // L'offre, AVANT le compte (12/12/2026) : on s'abonne ou on choisit « Plus
  // tard » (31/12/2026), puis on se connecte. Un abonnement pris ici est
  // rattaché au compte ouvert.
  'paywall',
]

/**
 * Sortis du parcours le 31/12/2026 : leur écran reste dans le code (sauf `since`,
 * fondu dans `tried`) et revient en une ligne dans `STEP_ORDER`, avec sa
 * condition dans `visibleSteps` s'il en faut une. À droite, l'étape où reprend
 * une personne qui s'était arrêtée là avant la mise à jour.
 */
export const RETIRED_STEPS: Readonly<Partial<Record<StepId, StepId>>> = {
  hook2: 'name',
  motivation: 'scan',
  skinReveal: 'concerns',
  since: 'tried',
  truth: 'restrictions',
  goals: 'restrictions',
  projection: 'abandoned',
  plan: 'montage',
  notifications: 'montage',
  goalsCoverage: 'montage',
  commit: 'montage',
}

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
  'alternative',
  'goalsCoverage',
  'commit',
  'paywall',
])

/** Écrans qu'on ne rejoue pas en arrière : le calcul, son résultat, le remplaçant. */
export const NO_WAY_BACK: ReadonlySet<StepId> = new Set<StepId>([
  'montage',
  'compat',
  'alternative',
  'goalsCoverage',
  'commit',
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
  /** La partie du corps que son produit touche (`null` : aucun produit). */
  productPart?: 'visage' | 'corps' | 'cheveux' | null
  /** « Qu'est-ce qu'il te promet ? » a un sens pour ce produit. */
  asksPromise?: boolean
  /** Le produit scanné a une note catalogue : le score de compatibilité est calculable. */
  hasProductScore?: boolean
  /** Il y a quelque chose à dire après le score : un vrai mieux, ou « garde-le ». */
  hasAlternative?: boolean
  /** Au moins un souci coché (« depuis quand », « déjà essayé »). */
  hasConcerns?: boolean
  /** Abonnement pris sur cet appareil, en attente d'un compte. */
  hasPaid?: boolean
  /** Au moins un produit arrêté cette année (écran du prix). */
  hasAbandoned?: boolean
}

export function visibleSteps(ctx: StepContext): StepId[] {
  const part = ctx.productPart ?? null
  return STEP_ORDER.filter((id) => {
    if (ctx.mode === 'member' && id === 'hook1') return false
    if (id === 'name' && ctx.mode === 'member' && ctx.hasKnownName) return false
    if (id === 'consent' && ctx.consentAlreadyGiven) return false
    if (HEALTH_STEPS.has(id) && ctx.consentGranted === false) return false
    if (id === 'promise' && (!ctx.hasScannedProduct || !ctx.asksPromise)) return false
    if (id === 'verdict' && !ctx.hasScannedProduct) return false
    // Les questions suivent son produit : un shampooing ouvre sur les cheveux.
    if (id === 'hair') return part === 'cheveux'
    if (id === 'bodySkin') return part === 'corps'
    if (id === 'skinTest') return part !== 'corps'
    if (id === 'concerns') return part !== 'cheveux'
    if (id === 'tried') return part !== 'cheveux' && Boolean(ctx.hasConcerns)
    if (id === 'price' && !ctx.hasAbandoned) return false
    if (id === 'compat' && (!ctx.hasScannedProduct || !ctx.hasProductScore)) return false
    if (id === 'alternative' && (!ctx.hasScannedProduct || !ctx.hasProductScore || !ctx.hasAlternative)) return false
    // Paywall AVANT le compte pour un invité (12/12/2026), sauf s'il a déjà
    // payé. Déjà connecté : il vient ensuite, via /offre (AuthGuard).
    if (id === 'paywall') return ctx.mode === 'guest' && !ctx.hasPaid
    return true
  })
}

/**
 * Où reprendre un parcours laissé en route. Une étape sortie du parcours mène à
 * la suivante qui existe encore ; et personne ne passe à côté du scan, monté au
 * 4e écran : un brouillon d'avant la mise à jour, arrêté plus loin sans avoir vu
 * le scan, y revient, avec ses réponses gardées.
 */
export function resumeStep(
  saved: StepId | null,
  steps: readonly StepId[],
  ctx: { scanAnswered: boolean },
): StepId | null {
  if (!saved) return steps[0] ?? null
  const target = RETIRED_STEPS[saved] ?? saved
  const scanAt = steps.indexOf('scan')
  if (!ctx.scanAnswered && scanAt >= 0 && STEP_ORDER.indexOf(target) > STEP_ORDER.indexOf('scan')) return 'scan'
  if (steps.includes(target)) return target
  // Étape masquée par ses réponses : la suivante qui s'affiche.
  const later = steps.find((s) => STEP_ORDER.indexOf(s) > STEP_ORDER.indexOf(target))
  return later ?? steps[0] ?? null
}

/**
 * Remplissage de la barre (0 à 100).
 *
 * La courbe est volontairement concave (exposant < 1) : la barre avance vite
 * au début, l'effort paraît court. Le dernier écran à barre atteint 100 %.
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
