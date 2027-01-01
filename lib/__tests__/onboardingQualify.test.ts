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
  painFixes,
  storyLine,
  triedReaction,
  wastedEuros,
  type TriedKey,
} from '@/lib/onboarding/qualify'

const guest: StepContext = {
  mode: 'guest',
  consentGranted: true,
  consentAlreadyGiven: false,
  hasKnownName: false,
  hasScannedProduct: true,
  hasProductScore: true,
  productPart: 'visage',
}

const draft = (patch: Partial<OnboardingDraft> = {}): OnboardingDraft => ({
  ...emptyDraft(new Date('2026-12-12T10:00:00Z')),
  ...patch,
})

describe('écrans conditionnels', () => {
  it('« depuis quand » et « déjà essayé », un seul écran, seulement avec un souci', () => {
    expect(visibleSteps(guest)).not.toContain('tried')
    const s = visibleSteps({ ...guest, hasConcerns: true })
    expect(s.slice(s.indexOf('concerns'), s.indexOf('concerns') + 3)).toEqual(['concerns', 'tried', 'restrictions'])
  })
  it('ce sont des données de santé : cachées sans consentement', () => {
    const s = visibleSteps({ ...guest, consentGranted: false, hasConcerns: true })
    expect(s).not.toContain('tried')
  })
  it('le prix seulement si un produit a été arrêté', () => {
    expect(visibleSteps(guest)).not.toContain('price')
    const s = visibleSteps({ ...guest, hasAbandoned: true })
    expect(s[s.indexOf('abandoned') + 1]).toBe('price')
    expect(s[s.indexOf('price') + 1]).toBe('montage')
  })
  it("l'offre est toujours le dernier écran, même sans scan", () => {
    const s = visibleSteps({ ...guest, hasScannedProduct: false })
    expect(s.slice(-2)).toEqual(['montage', 'paywall'])
  })
})

describe('la phrase forte, faite de ses réponses', () => {
  const mine = 'tes boutons'
  it('souci, durée, ce qui a été essayé, puis la piste qui reste', () => {
    expect(storyLine({ mine, since: 'an', tried: ['pharmacie', 'avis', 'cher'] })).toBe(
      "Tes boutons, depuis plus d'un an. Tu as essayé la pharmacie, les avis en ligne et des produits plus chers. Il te reste une piste : savoir ce que tu mets sur ta peau.",
    )
    expect(storyLine({ mine, since: 'mois', tried: ['avis'] })).toContain('Tu as essayé les avis en ligne. ')
  })
  it("jamais contre un médecin, et « Rien encore » commence par le plus simple", () => {
    expect(storyLine({ mine, since: 'an', tried: ['dermato', 'cher'] })).toBe(
      "Tes boutons, depuis plus d'un an. En plus de ton suivi, une piste simple : savoir ce que tu mets sur ta peau.",
    )
    expect(storyLine({ mine, since: 'mois', tried: ['rien'] })).toBe(
      'Tes boutons, depuis quelques mois. On commence par le plus simple : savoir ce que tu mets sur ta peau.',
    )
  })
  it('une réponse pas donnée : la phrase saute', () => {
    expect(storyLine({ mine: null, since: 'an', tried: ['avis'] })).toBeNull()
    expect(storyLine({ mine, since: undefined, tried: ['avis'] })).toBeNull()
    expect(storyLine({ mine, since: 'an', tried: [] })).toBeNull()
  })
  it("aucune réponse n'annonce une cause", () => {
    for (const since of ['semaines', 'mois', 'an', 'toujours'] as const)
      for (const tried of [['rien'], ['dermato'], ['avis', 'cher'], ['reseaux']] as TriedKey[][]) {
        const said = `${storyLine({ mine, since, tried })} ${triedReaction(tried)}`
        expect(said).not.toMatch(/coupable|cause|à cause|y était pour|[\u2013\u2014]/i)
      }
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

  it('garde son produit, sa photo et le remplaçant offert', () => {
    const better = { ean: '9', brand: 'Autre', name: 'Baume', imageUrl: 'https://x/y.jpg', score: 91, label: 'Compatible', tone: 'vert' as const, goodPoints: [], promise: null }
    const o = buildOnboardingPreferences({}, { ...d, better: [better, { ...better, ean: '10' }] }, 'x').onboarding as Record<string, unknown>
    expect(o.scannedProduct).toEqual({
      brand: 'Marque',
      name: 'Crème',
      imageUrl: null,
      part: 'visage',
      compatScore: 48,
      compatLabel: 'Peu adapté',
      watch: 2,
    })
    expect(o.better).toEqual({ count: 2, ean: '9', brand: 'Autre', name: 'Baume', imageUrl: 'https://x/y.jpg', score: 91 })
  })

  it('déduit ses objectifs de ses soucis, sans toucher à ceux déjà choisis', () => {
    const goals = (current: Record<string, unknown>, patch: Partial<OnboardingDraft> = {}) =>
      (buildOnboardingPreferences(current, { ...d, ...patch }, 'x').skin as { goals?: string[] }).goals
    expect(goals({})).toEqual(['attenuer_boutons'])
    expect(goals({ skin: { goals: ['peau_douce'] } })).toEqual(['peau_douce'])
    expect(goals({}, { goals: [], goalsTouched: true })).toEqual([])
    expect(goals({}, { concerns: [] })).toBeUndefined()
  })
})

describe('ce qui change, pour ses situations', () => {
  it('trois au plus, dans l ordre des cartes', () => {
    expect(painFixes(['boutons', 'pique'], true)).toEqual([PAIN_FIXES.pique, PAIN_FIXES.boutons])
    expect(painFixes([...PAIN_KEYS], true)).toHaveLength(3)
  })
  it("sans l'accord santé, jamais « ta peau » ni « pour toi »", () => {
    for (const k of PAIN_KEYS) expect(painFixes([k], false)[0]).not.toMatch(/ta peau|pour toi|tes boutons/)
  })
  it('rien à relire : rien à dire (ancien compte)', () => {
    for (const x of [undefined, null, 'pique', ['inconnu']]) expect(painFixes(x, true)).toEqual([])
  })
})
