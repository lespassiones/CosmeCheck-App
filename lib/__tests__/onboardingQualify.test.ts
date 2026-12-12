/**
 * Qualification renforcée (12/12/2026) : écrans conditionnels, euros perdus,
 * trace écrite à l'inscription et récapitulatif du paywall.
 */
import { visibleSteps, type StepContext } from '@/lib/onboarding/steps'
import { emptyDraft, parseDraft, type OnboardingDraft } from '@/lib/onboarding/draft'
import { buildOnboardingPreferences } from '@/lib/onboarding/buildPreferences'
import { PAIN_CARDS } from '@/lib/onboarding/content'
import {
  PAIN_FIXES,
  PAIN_KEYS,
  commitLines,
  readPaywallRecap,
  wastedEuros,
} from '@/lib/onboarding/qualify'

const guest: StepContext = {
  mode: 'guest',
  consentGranted: true,
  consentAlreadyGiven: false,
  hasKnownName: false,
  hasScannedProduct: true,
  hasProductScore: true,
  hasGoalBasis: true,
}

const draft = (patch: Partial<OnboardingDraft> = {}): OnboardingDraft => ({
  ...emptyDraft(new Date('2026-12-12T10:00:00Z')),
  ...patch,
})

describe('écrans conditionnels', () => {
  it('« depuis quand » et « déjà essayé » seulement avec un souci, juste avant la vérité', () => {
    expect(visibleSteps(guest)).not.toContain('since')
    const s = visibleSteps({ ...guest, hasConcerns: true })
    expect(s.slice(s.indexOf('concerns'), s.indexOf('concerns') + 4)).toEqual(['concerns', 'since', 'tried', 'truth'])
  })
  it('ce sont des données de santé : cachées sans consentement', () => {
    const s = visibleSteps({ ...guest, consentGranted: false, hasConcerns: true })
    expect(s).not.toContain('since')
    expect(s).not.toContain('tried')
  })
  it('le prix seulement si un produit a été arrêté', () => {
    expect(visibleSteps(guest)).not.toContain('price')
    const s = visibleSteps({ ...guest, hasAbandoned: true })
    expect(s[s.indexOf('abandoned') + 1]).toBe('price')
    expect(s[s.indexOf('price') + 1]).toBe('plan')
  })
  it("l'engagement est toujours le dernier écran avant le paywall, même sans scan", () => {
    const s = visibleSteps({ ...guest, hasScannedProduct: false })
    expect(s.slice(-2)).toEqual(['commit', 'paywall'])
  })
})

describe('euros perdus', () => {
  it('produits arrêtés × prix moyen, tirés de ses réponses', () => {
    expect(wastedEuros('trois_cinq', 15)).toBe(60)
    expect(wastedEuros('un_deux', 30)).toBe(60)
    expect(wastedEuros('plus_cinq', 50)).toBe(250)
  })
  it('rien à afficher sans produit arrêté ou sans prix', () => {
    expect(wastedEuros('aucun', 30)).toBeNull()
    expect(wastedEuros(undefined, 30)).toBeNull()
    expect(wastedEuros('un_deux', undefined)).toBeNull()
  })
})

describe('situations vécues', () => {
  it('une clé et un bénéfice par carte', () => {
    expect(PAIN_KEYS).toHaveLength(PAIN_CARDS.length)
    for (const k of PAIN_KEYS) expect(PAIN_FIXES[k]).toBeTruthy()
  })
  it('un ancien brouillon sans les nouveaux champs se relit', () => {
    const raw = JSON.stringify({ v: 1, savedAt: new Date().toISOString(), step: 'pain', painAck: true })
    const d = parseDraft(raw)
    expect(d?.pains).toEqual([])
    expect(d?.tried).toEqual([])
  })
})

describe("engagement", () => {
  it('reprend ses euros et ses soucis, 3 lignes au plus', () => {
    const lines = commitLines({ pains: ['pique', 'serum'], wasted: 60, concerns: 2 })
    expect(lines.length).toBeLessThanOrEqual(3)
    expect(lines.join(' ')).toContain('60 €')
  })
  it('toujours au moins une ligne', () => {
    expect(commitLines({ pains: [], wasted: null, concerns: 0 }).length).toBeGreaterThan(0)
  })
})

describe('trace écrite à l’inscription et récapitulatif du paywall', () => {
  const d = draft({
    consent: { granted: true, at: '2026-12-12T10:00:00Z', version: 1 },
    pains: ['pique', 'boutons'],
    abandoned: 'trois_cinq',
    productPrice: 15,
    since: 'an',
    tried: ['avis', 'pharmacie'],
    concerns: ['acne'],
    scanned: { ean: '123', brand: 'Marque', name: 'Crème', imageUrl: null, ingredientsText: 'AQUA', score: 12, scoreLabel: 'Moyen' },
    compatSummary: { score: 48, label: 'Peu adapté', watch: 2 },
    committed: true,
  })

  it('écrit pains, euros, produit et score ; since/tried seulement avec consentement', () => {
    const prefs = buildOnboardingPreferences({}, d, '2026-12-12T10:05:00Z')
    const o = prefs.onboarding as Record<string, unknown>
    expect(o.pains).toEqual(['pique', 'boutons'])
    expect(o.wastedEuros).toBe(60)
    expect(o.since).toBe('an')
    expect(o.committed).toBe(true)
    const refused = buildOnboardingPreferences({}, { ...d, consent: { granted: false, at: 'x', version: 1 } }, 'x')
    const r = refused.onboarding as Record<string, unknown>
    expect(r.since).toBeNull()
    expect(r.tried).toEqual([])
  })

  it('le paywall relit tout', () => {
    const prefs = buildOnboardingPreferences({}, d, '2026-12-12T10:05:00Z')
    const recap = readPaywallRecap(prefs.onboarding)
    expect(recap?.product).toEqual({ brand: 'Marque', name: 'Crème', score: 48, label: 'Peu adapté', watch: 2 })
    expect(recap?.wasted).toBe(60)
    expect(recap?.fixes).toEqual([PAIN_FIXES.pique, PAIN_FIXES.boutons])
  })

  it('rien à relire : pas de récapitulatif (ancien compte)', () => {
    expect(readPaywallRecap(undefined)).toBeNull()
    expect(readPaywallRecap({ v: 1, motivations: [] })).toBeNull()
  })
})
