/**
 * Paywall classique (31/12/2026) : l'offre se referme toujours par « Plus
 * tard », et plus aucun compte n'est retenu. Remplace `hardPaywall.test.ts`
 * (mur sans sortie du 12/12 au 31/12/2026).
 *
 * Les personnes suivies ici : l'invité qui refuse, l'invité qui paie, le compte
 * marqué `hard_paywall` par une ancienne version, le compte existant, et la
 * personne dont les crédits sont finis.
 */
import { EMPTY_BILAN } from '@/lib/offer/bilan'
import { bilanSheet } from '@/lib/offer/words'
import { readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'

import { creditsFromBody, isNoCreditsRefusal } from '@/lib/credits/noCreditsCore'
import { buildOnboardingPreferences } from '@/lib/onboarding/buildPreferences'
import { emptyDraft, type OnboardingDraft } from '@/lib/onboarding/draft'
import { commitNotice } from '@/lib/onboarding/qualify'
import { guestResume } from '@/lib/onboarding/resume'
import { nextStep, visibleSteps, type StepContext } from '@/lib/onboarding/steps'
import { resolveAuthRoute, type AuthRouteInput } from '@/lib/navigation/authRoute'

const NOW = '2026-12-31T10:00:00.000Z'
const RACINE = join(__dirname, '..', '..')
const lire = (f: string) => readFileSync(join(RACINE, f), 'utf8')

const draft = (patch: Partial<OnboardingDraft> = {}): OnboardingDraft => ({
  ...emptyDraft(new Date(NOW)),
  consent: { granted: true, at: NOW, version: 1 },
  ...patch,
})

/** La garde, une fois le parcours écrit dans le profil. */
const connecte = (prefs: Record<string, unknown>, group: string): AuthRouteInput => ({
  authLoading: false,
  signInPending: false,
  isAuthenticated: true,
  profileLoading: false,
  profileUnavailable: false,
  onboardingShown: prefs.onboardingShown === true,
  isProfileComplete: true,
  paywallShown: prefs.paywall_shown === true,
  draftPending: false,
  preOnbSeen: true,
  group,
})

const PAGES = ['(tabs)', 'analyse', 'advisor', 'compare', 'routine', 'profile', 'offre', 'premium']

const invite: StepContext = {
  mode: 'guest',
  consentGranted: true,
  consentAlreadyGiven: false,
  hasKnownName: false,
  hasScannedProduct: true,
  hasProductScore: true,
  hasAlternative: true,
  productPart: 'visage',
}

describe('invité qui refuse', () => {
  const parti = draft({ step: 'paywall', completed: true, paywallSeen: true })

  it("voit l'offre avant le compte, comme dernière étape", () => {
    const steps = visibleSteps(invite)
    expect(steps[steps.length - 1]).toBe('paywall')
    expect(nextStep('alternative', steps)).toBe('paywall')
  })

  it('« Plus tard » mène au compte, même app fermée puis rouverte', () => {
    expect(guestResume(parti, { paid: false, seenThisLaunch: true })).toBe('account')
    expect(guestResume(parti, { paid: false, seenThisLaunch: false })).toBe('account')
  })

  it("une fois inscrit : l'accueil, sans revoir l'offre, et toute l'app ouverte", () => {
    const prefs = buildOnboardingPreferences({}, parti, NOW)
    expect(prefs.paywall_shown).toBe(true)
    expect(prefs.hard_paywall).toBeUndefined()
    expect((prefs.onboarding as { purchasedBeforeAccount: boolean }).purchasedBeforeAccount).toBe(false)
    expect(resolveAuthRoute(connecte(prefs, '(auth)'))).toBe('home')
    for (const page of PAGES) expect(resolveAuthRoute(connecte(prefs, page))).toBeNull()
  })
})

describe('invité qui paie', () => {
  const paye = draft({ step: 'paywall', completed: true, paywallSeen: true, purchased: true })

  it('va au compte, et une note d achat suffit si le brouillon ne la dit pas', () => {
    expect(guestResume(paye, { paid: true, seenThisLaunch: false })).toBe('account')
    expect(guestResume(draft({ step: 'paywall' }), { paid: true, seenThisLaunch: false })).toBe('account')
  })

  it("ne revoit jamais l'offre : plus d'étape paywall, puis l'accueil", () => {
    expect(visibleSteps({ ...invite, hasPaid: true })).not.toContain('paywall')
    const prefs = buildOnboardingPreferences({}, paye, NOW)
    expect(prefs.paywall_shown).toBe(true)
    expect((prefs.onboarding as { purchasedBeforeAccount: boolean }).purchasedBeforeAccount).toBe(true)
    expect(resolveAuthRoute(connecte(prefs, '(auth)'))).toBe('home')
  })
})

describe("parcours arrêté devant l'offre", () => {
  it("brouillon des versions 1.0.8 à 1.0.10 (offre sans sortie) : l'offre revient, avec « Plus tard »", () => {
    expect(guestResume(draft({ step: 'paywall' }), { paid: false, seenThisLaunch: false })).toBe('paywall')
    expect(guestResume(draft({ step: 'paywall', completed: true }), { paid: false, seenThisLaunch: false })).toBe('paywall')
  })
  it('retour de Google pendant le même lancement : le compte', () => {
    expect(guestResume(draft({ step: 'paywall', completed: true }), { paid: false, seenThisLaunch: true })).toBe('account')
  })
  it('parcours en cours : on reprend à la même question', () => {
    expect(guestResume(draft({ step: 'goals' }), { paid: false, seenThisLaunch: false })).toBe('steps')
    expect(guestResume(emptyDraft(), { paid: false, seenThisLaunch: true })).toBe('steps')
  })
})

describe('compte marqué hard_paywall par une ancienne version', () => {
  it("offre déjà vue : aucune page ne le renvoie à l'offre", () => {
    const prefs = { onboardingShown: true, paywall_shown: true, hard_paywall: true }
    for (const page of PAGES) expect(resolveAuthRoute(connecte(prefs, page))).toBeNull()
    expect(resolveAuthRoute(connecte(prefs, '(auth)'))).toBe('home')
  })
  it("offre jamais refermée : il la voit une fois, puis l'app est ouverte", () => {
    const bloque = { onboardingShown: true, hard_paywall: true }
    expect(resolveAuthRoute(connecte(bloque, '(tabs)'))).toBe('paywall')
    expect(resolveAuthRoute(connecte(bloque, 'offre'))).toBeNull()
    const apres = { ...bloque, paywall_shown: true }
    for (const page of PAGES) expect(resolveAuthRoute(connecte(apres, page))).toBeNull()
  })
})

describe('compte existant', () => {
  it('se reconnecte après le parcours : jamais marqué, rien de perdu', () => {
    const avant = { onboardingShown: true, paywall_shown: true, notifications: { enabled: true } }
    const prefs = buildOnboardingPreferences(avant, draft({ completed: true }), NOW)
    expect(prefs.hard_paywall).toBeUndefined()
    expect(prefs.paywall_shown).toBe(true)
    expect(prefs.notifications).toEqual({ enabled: true })
    expect(resolveAuthRoute(connecte(prefs, '(tabs)'))).toBeNull()
  })
})

describe('crédits finis', () => {
  it("le refus du serveur ouvre la feuille, la feuille mène à l'offre, l'offre se referme", () => {
    const corps = { error: 'Crédits épuisés.', code: 'no_credits', credits: { used: 5, limit: 5, remaining: 0 } }
    expect(isNoCreditsRefusal(429, corps)).toBe(true)
    expect(creditsFromBody(corps)).toEqual({ used: 5, limit: 5 })

    const feuille = lire('components/shared/CreditsExhaustedModal.tsx')
    expect(feuille).toContain("openOffer('credits')")
    // Toujours une sortie écrite : « Continuer lundi », ou « Plus tard » quand on ne sait pas quand.
    expect(lire('components/offer/BilanSheet.tsx')).toContain('label={said.later}')
    for (const when of ['lundi', 'demain', null]) {
      expect(bilanSheet({ bilan: EMPTY_BILAN, when }).later).toBe(when ? `Continuer ${when}` : 'Plus tard')
    }
    const prefs = { onboardingShown: true, paywall_shown: true }
    expect(resolveAuthRoute(connecte(prefs, 'offre'))).toBeNull()
  })
})

describe('aucun mur ne peut revenir sans casser ces tests', () => {
  const fichiers = (dir: string): string[] =>
    readdirSync(join(RACINE, dir)).flatMap((nom) => {
      const rel = `${dir}/${nom}`
      if (nom === '__tests__' || nom === 'node_modules') return []
      return statSync(join(RACINE, rel)).isDirectory() ? fichiers(rel) : /\.tsx?$/.test(nom) ? [rel] : []
    })
  const code = (f: string) =>
    lire(f)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')

  it("aucun code de l'app ne lit ni n'écrit la marque hard_paywall", () => {
    const sources = ['app', 'components', 'lib', 'hooks', 'constants'].flatMap(fichiers)
    expect(sources.length).toBeGreaterThan(200)
    expect(sources.filter((f) => /hard_?paywall/i.test(code(f)))).toEqual([])
  })

  it('« Plus tard » est obligatoire et lisible sur le paywall, partout', () => {
    const paywall = lire('components/onboarding/flow/OnboardingPaywall.tsx')
    expect(paywall).toContain('  onLater: () => void')
    expect(paywall).not.toContain('onLater?:')
    const opacite = /later: \{[^}]*rgba\(255,255,255,([\d.]+)\)/.exec(paywall)
    expect(Number(opacite?.[1])).toBeGreaterThanOrEqual(0.7)
    expect(lire('app/offre/index.tsx')).toContain('onLater={leave}')
    expect(lire('components/onboarding/flow/steps/Paywall.tsx')).toContain('onLater={onLater}')
  })

  it("aucun texte n'annonce un abonnement obligatoire", () => {
    const textes = [
      'app/legal/cgu.tsx',
      'components/onboarding/flow/steps/Commit.tsx',
      'components/onboarding/flow/OnboardingPaywall.tsx',
      'lib/onboarding/qualify.ts',
      'lib/offer/words.ts',
    ].map(code)
    for (const t of textes) {
      expect(t).not.toMatch(/nécessite ensuite un abonnement|fonctionne avec un abonnement|premier scan était offert/)
      // Rien d'illimité, ni le gratuit ni Premium : on dit les vrais nombres.
      expect(t).not.toMatch(/débloques tout|ce que tu débloques|scans illimités/i)
    }
  })
})

describe("ce que dit l'écran d'engagement", () => {
  it('le vrai nombre de réponses, lu dans le réglage', () => {
    expect(commitNotice({ amount: 5, per: 'par semaine' })).toEqual({
      lead: "C'est une promesse, pas un achat.",
      rest: 'CosmeCheck marche aussi en gratuit, avec 5 réponses de Perle par semaine.',
    })
    expect(commitNotice({ amount: 1, per: 'par jour' }).rest).toContain('1 réponse de Perle par jour')
  })
  it('sans réglage lisible : aucun nombre inventé', () => {
    for (const free of [null, { amount: 0, per: 'par semaine' }, { amount: 5, per: '' }]) {
      expect(commitNotice(free).rest).toBe('CosmeCheck marche aussi en gratuit.')
    }
  })
})
