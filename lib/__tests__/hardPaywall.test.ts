/**
 * Hard paywall (12/12/2026) : qui est bloqué, et ce que fait la garde.
 * Règle de Brian : on ne traverse pas le paywall sans payer (comptes récents).
 */
import {
  HARD_PAYWALL_FROM,
  isHardPaywallLocked,
  isLegacyFreeAccount,
} from '@/lib/paywall/hardPaywall'
import { buildOnboardingPreferences } from '@/lib/onboarding/buildPreferences'
import { emptyDraft } from '@/lib/onboarding/draft'
import { resolveAuthRoute, type AuthRouteInput } from '@/lib/navigation/authRoute'

const NEW = '2026-12-12T10:00:00.000Z'
const OLD = '2026-11-20T10:00:00.000Z'
const MARKED = { hard_paywall: true }

describe('isHardPaywallLocked', () => {
  it('nouveau compte gratuit : bloqué', () => {
    expect(isHardPaywallLocked({ preferences: MARKED, userCreatedAt: NEW, tier: 'free', storeEntitled: false })).toBe(true)
  })
  it('ancien compte gratuit : garde son accès gratuit', () => {
    expect(isHardPaywallLocked({ preferences: MARKED, userCreatedAt: OLD, tier: 'free', storeEntitled: false })).toBe(false)
  })
  it('abonné par le webhook ou par le SDK : jamais bloqué', () => {
    expect(isHardPaywallLocked({ preferences: MARKED, userCreatedAt: NEW, tier: 'premium', storeEntitled: false })).toBe(false)
    expect(isHardPaywallLocked({ preferences: MARKED, userCreatedAt: NEW, tier: 'free', storeEntitled: true })).toBe(false)
  })
  it("inscrit sur une ancienne version après la bascule (pas marqué) : jamais bloqué après coup", () => {
    for (const preferences of [null, {}, { onboardingShown: true, paywall_shown: true }]) {
      expect(isHardPaywallLocked({ preferences, userCreatedAt: NEW, tier: 'free', storeEntitled: false })).toBe(false)
    }
  })
  it('abonnement expiré : un compte marqué retrouve le paywall', () => {
    const preferences = { ...MARKED, paywall_shown: true }
    expect(isHardPaywallLocked({ preferences, userCreatedAt: NEW, tier: 'free', storeEntitled: false })).toBe(true)
  })
  it('date absente ou illisible : pas de mur (fail-open)', () => {
    expect(isLegacyFreeAccount(null)).toBe(true)
    expect(isLegacyFreeAccount('n/a')).toBe(true)
  })
  it("la bascule elle-même est payante, la seconde d'avant gratuite", () => {
    const t = Date.parse(HARD_PAYWALL_FROM)
    expect(isLegacyFreeAccount(new Date(t).toISOString())).toBe(false)
    expect(isLegacyFreeAccount(new Date(t - 1000).toISOString())).toBe(true)
  })
})

describe('marquage à la fin du parcours', () => {
  const draft = { ...emptyDraft(new Date(NEW)), completed: true }
  it('compte neuf : marqué', () => {
    expect(buildOnboardingPreferences({}, draft, NEW).hard_paywall).toBe(true)
  })
  it('connexion à un compte qui a déjà servi : pas marqué', () => {
    expect(buildOnboardingPreferences({ onboardingShown: true }, draft, NEW).hard_paywall).toBeUndefined()
    expect(buildOnboardingPreferences({ paywall_shown: true }, draft, NEW).hard_paywall).toBeUndefined()
  })
  it('compte déjà marqué : le reste', () => {
    expect(buildOnboardingPreferences({ onboardingShown: true, ...MARKED }, draft, NEW).hard_paywall).toBe(true)
  })
})

const done: AuthRouteInput = {
  authLoading: false,
  signInPending: false,
  isAuthenticated: true,
  profileLoading: false,
  profileUnavailable: false,
  onboardingShown: true,
  isProfileComplete: true,
  paywallShown: true,
  hardPaywallLocked: true,
  draftPending: false,
  preOnbSeen: true,
  group: '(tabs)',
}

describe('garde avec hard paywall', () => {
  it('bloqué sur les onglets, même paywall déjà vu : renvoyé au paywall', () => {
    expect(resolveAuthRoute(done)).toBe('paywall')
  })
  it("bloqué sur n'importe quelle page (analyse, advisor…) : paywall", () => {
    expect(resolveAuthRoute({ ...done, group: 'analyse' })).toBe('paywall')
    expect(resolveAuthRoute({ ...done, group: 'advisor' })).toBe('paywall')
  })
  it('sur /offre ou la bienvenue Premium : on le laisse', () => {
    expect(resolveAuthRoute({ ...done, group: 'offre' })).toBeNull()
    expect(resolveAuthRoute({ ...done, group: 'premium' })).toBeNull()
  })
  it("juste après l'inscription : paywall, pas l'accueil", () => {
    expect(resolveAuthRoute({ ...done, group: '(auth)' })).toBe('paywall')
    expect(resolveAuthRoute({ ...done, group: '(onboarding)' })).toBe('paywall')
  })
  it("parcours pas fini : d'abord le parcours (le scan gratuit est dedans)", () => {
    expect(
      resolveAuthRoute({ ...done, onboardingShown: false, isProfileComplete: false, group: '(tabs)' }),
    ).toBe('onboarding')
  })
  it('non bloqué : comportement inchangé (accueil laissé tranquille)', () => {
    expect(resolveAuthRoute({ ...done, hardPaywallLocked: false })).toBeNull()
  })
})
