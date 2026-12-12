import {
  buildPaywallDiagnostic,
  formatEuros,
  splitChange,
  watchLine,
  type DiagnosticInput,
} from '@/lib/onboarding/paywallDiagnostic'
import { PAIN_FIXES } from '@/lib/onboarding/qualify'

const NBSP = String.fromCharCode(0xa0)

const base: DiagnosticInput = {
  onboarding: null,
  yearlyPerDay: null,
  yearlyPrice: null,
  fallbackGoals: [],
  avoided: [],
  premiumCredits: null,
}

const full = {
  v: 1,
  pains: ['pique', 'serum'],
  wastedEuros: 60,
  consent: 'granted',
  scannedProduct: { brand: ' La Roche ', name: 'Crème Douce', compatScore: 72.4, compatLabel: 'Compatible', watch: 2 },
}

describe('buildPaywallDiagnostic', () => {
  it('reprend le produit scanné, son score, son ton et les points à surveiller', () => {
    const d = buildPaywallDiagnostic({ ...base, onboarding: full })
    expect(d.product).toEqual({
      brand: 'La Roche',
      name: 'Crème Douce',
      score: 72,
      label: 'Compatible',
      tone: 'vert',
      watchLine: '2 points à surveiller pour toi',
    })
  })

  it('sans consentement, les points à surveiller ne disent pas « pour toi »', () => {
    const d = buildPaywallDiagnostic({ ...base, onboarding: { ...full, consent: 'refused' } })
    expect(d.product?.watchLine).toBe('2 points à surveiller')
    const old = buildPaywallDiagnostic({ ...base, onboarding: { ...full, consent: undefined } })
    expect(old.product?.watchLine).toBe('2 points à surveiller')
  })

  it('accorde « point » au singulier et se tait sans point à surveiller', () => {
    expect(watchLine(1)).toBe('1 point à surveiller pour toi')
    expect(watchLine(1, false)).toBe('1 point à surveiller')
    expect(watchLine(0)).toBeNull()
    expect(watchLine(Number.NaN)).toBeNull()
  })

  it('sans score : produit sans anneau ni ton, libellé absent', () => {
    const d = buildPaywallDiagnostic({
      ...base,
      onboarding: { scannedProduct: { brand: null, name: 'Gel', compatScore: null, compatLabel: null, watch: 0 } },
    })
    expect(d.product).toEqual({ brand: null, name: 'Gel', score: null, label: null, tone: null, watchLine: null })
  })

  it('déduit le libellé et le ton du score quand le libellé manque, et borne le score', () => {
    const d = buildPaywallDiagnostic({
      ...base,
      onboarding: { scannedProduct: { name: 'Sérum', compatScore: 35, watch: 0 } },
    })
    expect(d.product?.label).toBe('Très peu adapté')
    expect(d.product?.tone).toBe('orange')
    const over = buildPaywallDiagnostic({ ...base, onboarding: { scannedProduct: { name: 'X', compatScore: 140 } } })
    expect(over.product?.score).toBe(100)
  })

  it('pose les euros perdus à côté du prix par jour, sinon du prix annuel, sinon seuls', () => {
    const perDay = buildPaywallDiagnostic({ ...base, onboarding: full, yearlyPerDay: '0,16 €', yearlyPrice: '59,99 €' })
    expect(perDay.money).toEqual({
      euros: 60,
      amount: `≈${NBSP}60${NBSP}€`,
      caption: 'jetés cette année en produits ratés',
      premium: { value: '0,16 €', caption: 'par jour avec Premium' },
    })
    const perYear = buildPaywallDiagnostic({ ...base, onboarding: full, yearlyPrice: '59,99 €' })
    expect(perYear.money?.premium).toEqual({ value: '59,99 €', caption: 'par an avec Premium' })
    const alone = buildPaywallDiagnostic({ ...base, onboarding: full })
    expect(alone.money?.premium).toBeNull()
  })

  it("n'affiche aucun montant sans réponse sur les euros perdus", () => {
    const d = buildPaywallDiagnostic({ ...base, onboarding: { ...full, wastedEuros: null }, yearlyPerDay: '0,16 €' })
    expect(d.money).toBeNull()
    expect(formatEuros(59.6)).toBe(`≈${NBSP}60${NBSP}€`)
  })

  it('liste ce qui change pour les situations cochées, sinon retombe sur les objectifs', () => {
    const d = buildPaywallDiagnostic({ ...base, onboarding: full, fallbackGoals: ['Uniformiser ton teint'] })
    expect(d.changesTitle).toBe('CE QUI CHANGE POUR TOI')
    expect(d.changes).toEqual([PAIN_FIXES.pique, PAIN_FIXES.serum])
    expect(d.changesFromPains).toBe(true)

    const noPain = buildPaywallDiagnostic({
      ...base,
      onboarding: { pains: [], wastedEuros: 30 },
      fallbackGoals: ['Uniformiser ton teint', 'Avoir une peau plus douce', 'a', 'b'],
    })
    expect(noPain.changesTitle).toBe('TES OBJECTIFS')
    expect(noPain.changes).toEqual(['Uniformiser ton teint', 'Avoir une peau plus douce', 'a'])
    expect(noPain.changesFromPains).toBe(false)
  })

  it('ancien brouillon, scan sauté ou consentement refusé : rien ne casse', () => {
    for (const onboarding of [null, undefined, 'x', {}, { v: 1, consent: 'refused', pains: ['inconnu'] }]) {
      const d = buildPaywallDiagnostic({ ...base, onboarding })
      expect(d.product).toBeNull()
      expect(d.money).toBeNull()
      expect(d.changes).toEqual([])
      expect(d.unlocks.length).toBe(6)
      expect(d.creditsNote).toBeNull()
    }
  })

  it('nomme ce qu’elle évite dans les alertes, sinon reste générique', () => {
    const named = buildPaywallDiagnostic({ ...base, avoided: ['du parfum', 'des sulfates'] })
    expect(named.unlocks.find((u) => u.key === 'alerts')?.sub).toBe(
      "Je te préviens dès qu'un produit contient du parfum ou des sulfates.",
    )
    const many = buildPaywallDiagnostic({ ...base, avoided: ['a', 'b', 'c', 'd'] })
    expect(many.unlocks.find((u) => u.key === 'alerts')?.sub).toBe(
      "Je te préviens dès qu'un produit contient ce que tu évites.",
    )
  })

  it('cite le vrai quota Premium, rien sans période lisible', () => {
    const d = buildPaywallDiagnostic({ ...base, premiumCredits: { amount: 50, per: 'par jour' } })
    expect(d.creditsNote).toBe(
      '50 crédits IA par jour inclus, partagés entre les fonctions IA (score perso, Beauty Advisor, comparaisons).',
    )
    expect(buildPaywallDiagnostic({ ...base, premiumCredits: { amount: 50, per: '' } }).creditsNote).toBeNull()
    expect(buildPaywallDiagnostic({ ...base, premiumCredits: { amount: 0, per: 'par jour' } }).creditsNote).toBeNull()
  })

  it('coupe une situation en titre et suite au deux-points', () => {
    expect(splitChange(PAIN_FIXES.pique)).toEqual({
      head: 'Plus de crème qui pique',
      tail: 'Je repère ce qui irrite ta peau',
    })
    expect(splitChange(PAIN_FIXES.naturel)).toEqual({ head: PAIN_FIXES.naturel, tail: null })
    expect(splitChange('Uniformiser ton teint')).toEqual({ head: 'Uniformiser ton teint', tail: null })
  })

  it('aucun tiret long ni moyen dans les textes', () => {
    const d = buildPaywallDiagnostic({
      ...base,
      onboarding: { ...full, pains: ['pique', 'serum', 'naturel', 'etiquette', 'boutons'] },
      yearlyPerDay: '0,16 €',
      premiumCredits: { amount: 50, per: 'par jour' },
      avoided: ['du parfum'],
    })
    const all = JSON.stringify(d)
    expect(all).not.toMatch(/[\u2014\u2013]/)
  })
})
