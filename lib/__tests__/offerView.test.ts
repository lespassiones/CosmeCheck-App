/**
 * L'offre, pour de vraies situations : ce qui est écrit vient d'une réponse, d'un
 * produit ou du serveur, et rien ne s'affiche quand la donnée manque.
 */
import { PAYWALL_SOURCES, type PaywallSource } from '@/lib/analytics/events'
import { emptyDraft, type OnboardingDraft } from '@/lib/onboarding/draft'
import { buildOnboardingPreferences } from '@/lib/onboarding/buildPreferences'
import type { CheckedProduct } from '@/lib/offer/bilan'
import { readOfferPerson, type OfferPerson } from '@/lib/offer/person'
import { ALL_REPLACEMENTS, DEFAULT_RULES } from '@/lib/offer/rules'
import { MAX_SLOTS, buildSlots, offerView, type OfferView, type OfferViewInput } from '@/lib/offer/view'
import { PLAN } from '@/lib/offer/words'

const NB = String.fromCharCode(0xa0)
const THURSDAY = new Date(2026, 11, 31, 22, 30)
const ISO = '2026-12-31T21:30:00.000Z'

/** Lina : peau mixte, boutons, 5 produits par jour, un sorbet à 44 %. */
const lina: OnboardingDraft = {
  ...emptyDraft(new Date(ISO)),
  firstName: 'lina',
  consent: { granted: true, at: ISO, version: 1 },
  pains: ['pique', 'serum'],
  skinTest: 'mixte',
  concerns: ['acne'],
  since: 'an',
  tried: ['pharmacie', 'avis', 'cher'],
  restrictions: ['parfum', 'alcool'],
  productsPerDay: 5,
  abandoned: 'trois_cinq',
  productPrice: 15,
  scanned: {
    ean: '3600542663199',
    brand: 'Garnier',
    name: 'Hyaluron Sorbet',
    imageUrl: 'https://exemple.fr/a.jpg',
    ingredientsText: 'AQUA, GLYCERIN, ALCOHOL DENAT.',
    score: 11,
    scoreLabel: 'Correct',
  },
  compatSummary: { score: 44, label: 'Peu adapté', watch: 2 },
  better: [
    { ean: '1', brand: 'Avène', name: 'Hydrance', imageUrl: null, score: 92, label: 'Totalement compatible', tone: 'vert', goodPoints: [], promise: null },
    { ean: '2', brand: 'SVR', name: 'Topialyse', imageUrl: null, score: 90, label: 'Totalement compatible', tone: 'vert', goodPoints: [], promise: null },
  ],
}

const guest = (patch: Partial<OnboardingDraft> = {}): OfferPerson => {
  const d = { ...lina, ...patch }
  return readOfferPerson(buildOnboardingPreferences({}, d, ISO), { firstName: d.firstName ?? null })
}

const exactView = (person: OfferPerson, patch: Partial<OfferViewInput> = {}): OfferView =>
  offerView({ source: 'onboarding', person, rules: DEFAULT_RULES, newcomer: true, answersLeft: null, now: THURSDAY, ...patch })
/** La même, avec des espaces ordinaires : ceux qui ne se coupent pas ont leur essai à part. */
const view = (person: OfferPerson, patch: Partial<OfferViewInput> = {}): OfferView =>
  JSON.parse(JSON.stringify(exactView(person, patch)).split(NB).join(' ')) as OfferView

const checked = (key: string, score: number): CheckedProduct => ({ key, brand: null, name: key, imageUrl: null, score })

describe('fin du parcours', () => {
  it('5 produits : ce qu il lui reste, sa phrase, ses cases et la date', () => {
    const v = view(guest())
    expect(v.title).toEqual({
      text: 'Lina, il te reste 4 produits à vérifier',
      strong: '4 produits',
      sub: 'Lesquels garder, et par quoi remplacer les autres.',
    })
    expect(v.story?.text).toBe(
      "Tes boutons, depuis plus d'un an. Tu as essayé la pharmacie, les avis en ligne et des produits plus chers. Il te reste une piste : savoir ce que tu mets sur ta peau.",
    )
    expect(v.story?.strong).toBe('Il te reste une piste : savoir ce que tu mets sur ta peau.')
    expect(v.slots).toMatchObject({ closed: 4, more: 0, best: null })
    expect(v.slots?.checked.map((c) => c.score)).toEqual([44])
    expect(v.finish).toEqual({
      free: 'En gratuit, tu finis le lundi 11 janvier.',
      premium: "Avec Premium, aujourd'hui.",
    })
    expect(v.result?.better).toMatchObject({ name: 'Hydrance', score: 92, count: 2 })
    expect(v.free).toBe('3 réponses de Perle cette semaine, dont celle-ci, puis 1 par semaine, et ce remplaçant offert')
    expect(v.premiumSmall).toBe("jusqu'à 50 réponses par jour")
    expect(v.lines).toHaveLength(4)
  })

  it('le nombre et la date ne se coupent pas en fin de ligne', () => {
    const v = exactView(guest())
    expect(v.title.strong).toBe(`4${NB}produits`)
    expect(v.finish?.free).toContain(`lundi${NB}11${NB}janvier`)
  })

  it('un produit à garder : la réponse est comptée, le remplaçant reste à prendre', () => {
    const v = view(guest({ compatSummary: { score: 84, label: 'Compatible', watch: 0 }, better: undefined }))
    expect(v.free).toBe('3 réponses de Perle cette semaine, dont celle-ci, puis 1 par semaine, et 1 remplaçant offert')
    expect(v.result).toBeNull()
  })

  it('1 à 3 produits : ses soins, sa peau et son souci, sans date', () => {
    const v = view(guest({ productsPerDay: 2 }))
    expect(v.title.text).toBe('Lina, trouve enfin les soins qui vont à ta peau mixte.')
    expect(v.title.strong).toBe('ta peau mixte')
    expect(v.title.sub).toBe('On regarde chaque produit en pensant à tes boutons.')
    expect(v.finish).toBeNull()
  })

  it('« ta peau sèche » dit déjà « ta sécheresse » : jamais les deux à la suite', () => {
    const dry = guest({ productsPerDay: 2, skinTest: 'seche', concerns: ['secheresse', 'rougeurs'] })
    expect([dry.mine, dry.concerns]).toEqual(['ta peau sèche', 'tes rougeurs'])
    expect(PLAN.mind(dry)).toBe('Perle lit chaque liste pour ta peau sèche et tes rougeurs.')
    // Son histoire, elle, ne parle pas de sa peau avant : le souci y reste.
    expect(dry.story?.text).toContain('Ta sécheresse et tes rougeurs')
    expect(guest({ skinTest: 'seche', concerns: ['secheresse'] }).concerns).toBeNull()
    expect(guest({ skinTest: 'mixte', concerns: ['secheresse'] }).concerns).toBe('ta sécheresse')
  })

  it('peau normale ou inconnue : la phrase de Stela telle quelle', () => {
    for (const skinTest of ['normale', 'inconnu'] as const) {
      expect(view(guest({ productsPerDay: 2, skinTest, firstName: undefined })).title.text).toBe(
        'Trouve enfin les soins qui te correspondent.',
      )
    }
  })

  it('plus de 10 produits : un minimum, et la rangée compte le reste', () => {
    const v = view(guest({ productsPerDay: 12 }))
    expect(v.title.text).toBe('Lina, il te reste au moins 10 produits à vérifier')
    expect(v.slots).toMatchObject({ closed: 4, more: 6 })
    expect(v.finish?.free).toContain('au plus tôt')
  })

  it("accord refusé : ni « pour toi », ni sa peau, ni date, ni case", () => {
    const v = view(guest({ consent: { granted: false, at: ISO, version: 1 } }))
    expect(v.title.text).toBe('Lina, sache ce que tu achètes, avant de payer.')
    expect([v.story, v.slots, v.finish]).toEqual([null, null, null])
    expect(JSON.stringify([v.title, v.lines])).not.toMatch(/pour toi|ta peau|tes cheveux|objectifs/)
  })

  it('shampooing : ses cheveux, pas sa peau ni ses boutons', () => {
    const v = view(guest({ productsPerDay: 2, scanned: { ...lina.scanned!, name: 'Ultra Doux shampooing', category: 'coiffure/shampooing' } }))
    expect(v.title.text).toBe('Lina, trouve enfin les soins qui vont à tes cheveux.')
    expect(v.title.sub).not.toContain('boutons')
    expect(v.story).toBeNull()
    expect(v.lines[0]).toBe('Tous tes produits vérifiés pour tes cheveux')
  })

  it('aucun produit scanné : tout est encore à vérifier, sans résultat inventé', () => {
    const v = view(guest({ scanned: null, compatSummary: undefined, better: undefined }))
    expect(v.title.text).toBe('Lina, il te reste 5 produits à vérifier')
    expect(v.slots).toMatchObject({ checked: [], closed: 5 })
    expect(v.result).toBeNull()
  })

  it('une réponse absente ne laisse pas de trou', () => {
    const p = guest({ since: undefined, abandoned: undefined, pains: [], productsPerDay: undefined })
    const v = view(p)
    expect([v.story, v.slots, v.finish]).toEqual([null, null, null])
    expect([p.stopped, p.fixes]).toEqual([null, []])
  })

  it('ses deux réponses sur l argent, telles quelles', () => {
    expect(guest().stopped).toEqual({ said: '3 à 5 produits arrêtés cette année', euros: 60 })
  })
})

describe("dans l'appli", () => {
  const member = readOfferPerson(buildOnboardingPreferences({}, lina, ISO), {
    firstName: 'Lina',
    checked: [checked('a', 84), checked('b', 12), checked('3600542663199', 26)],
  })

  it('plus de réponse gratuite : son bilan', () => {
    const v = view(member, { source: 'credits', newcomer: false, answersLeft: 0 })
    expect(v.title).toEqual({
      text: '3 produits vérifiés : 1 à garder, 2 à remplacer',
      strong: '2 à remplacer',
      sub: "Il t'en reste 2. Avec Premium, tu finis aujourd'hui.",
    })
    expect(v.slots?.checked).toHaveLength(3)
    expect(v.slots?.closed).toBe(2)
    expect(v.finish?.free).toBe('En gratuit, tu finis le lundi 11 janvier.')
    expect(v.free).toBe('1 réponse de Perle par semaine')
  })

  it('une minute après l inscription : la même date que dans le parcours', () => {
    // Son premier produit, vérifié par l'appli : 2 réponses sur 3, et il reste 4 produits.
    const now = (checkedNow: CheckedProduct[]) =>
      readOfferPerson(buildOnboardingPreferences({}, lina, ISO), { firstName: 'Lina', checked: checkedNow })
    const before = view(guest()).finish
    for (const person of [now([]), now([checked('3600542663199', 41)])]) {
      expect(view(person, { source: 'pill', newcomer: false, answersLeft: 2 }).finish).toEqual(before)
    }
  })

  it('un code court (8 ou 12 chiffres) : le produit du parcours ne compte qu une fois', () => {
    const d = { ...lina, scanned: { ...lina.scanned!, ean: '30159839' } }
    const p = readOfferPerson(buildOnboardingPreferences({}, d, ISO), { firstName: null, checked: [checked('0000030159839', 52)] })
    expect(p.bilan.checked).toHaveLength(1)
    // Et c'est le score de sa fiche qui se lit, partout.
    expect([p.first?.score, p.bilan.checked[0].score]).toEqual([52, 52])
  })

  it('sa fiche dit finalement « à garder » : plus de remplaçant à côté', () => {
    const p = readOfferPerson(buildOnboardingPreferences({}, lina, ISO), { firstName: null, checked: [checked('3600542663199', 72)] })
    expect(p.better).toBeNull()
  })

  it('un remplaçant : les vrais nombres de la fiche', () => {
    const v = view(member, { source: 'replacement', newcomer: false, numbers: { count: 4, best: 88 } })
    expect(v.title.text).toBe('4 produits te vont mieux que celui-là')
    expect(v.title.sub).toBe('Même usage, sans ce que tu évites. Premium te montre lesquels, pour tous tes produits.')
    expect(v.slots).toEqual({ checked: [], closed: 4, more: 0, best: 88 })
    expect([v.story, v.finish]).toEqual([null, null])
  })

  it('l offre ne dit jamais plus que le bloc qu elle vient de toucher', () => {
    const t = (numbers: object) => view(member, { source: 'replacement', newcomer: false, numbers }).title
    for (const [kind, text] of [
      ['also', '4 autres produits te vont aussi'],
      ['rated', '4 produits mieux notés que celui-là'],
      ['noted', '4 produits bien notés dans ce rayon'],
      ['each', '4 produits peuvent être remplacés'],
    ] as const) {
      const title = t({ count: 4, kind })
      expect(title.text.split(NB).join(' ')).toBe(text)
      expect(title.text).toContain(title.strong)
    }
    expect(t({ count: 1, kind: 'rated' }).text.split(NB).join(' ')).toBe('1 produit mieux noté que celui-là')
    // Une note sur 20 n'est pas un « % » : sans `best`, la case fermée n'en montre pas.
    expect(view(member, { source: 'replacement', newcomer: false, numbers: { count: 4, kind: 'rated' } }).slots?.best ?? null).toBeNull()
  })

  it('les produits trouvés pour ses objectifs : les mêmes nombres, et autant de cases fermées', () => {
    const v = view(member, { source: 'goal_products', newcomer: false, numbers: { count: 4, best: 94, others: false } })
    expect(v.title.text).toBe('On a trouvé 4 produits pour toi')
    expect(v.slots).toEqual({ checked: [], closed: 4, more: 0, best: 94 })
    expect([v.story, v.finish]).toEqual([null, null])
    expect(view(member, { source: 'goal_products', newcomer: false, numbers: { count: 12, best: 94 } }).slots).toMatchObject({ closed: 5, more: 7 })
    expect(view(member, { source: 'goal_products', newcomer: false }).slots).toBeNull()
  })

  it('historique, fiche fermée, routine, objectifs, retour', () => {
    const t = (source: PaywallSource, numbers = {}) => view(member, { source, newcomer: false, answersLeft: 0, numbers }).title
    expect(t('history', { count: 12, below: 4 })).toMatchObject({
      text: 'Tu as scanné 12 produits. Lesquels sont faits pour toi ?',
      sub: '4 ont moins de 10 sur 20. Premium vérifie chacun pour ta peau et te montre par quoi le remplacer.',
    })
    expect(t('compat', { count: 2 }).text).toBe('2 points à regarder pour ta peau')
    expect(t('compat', { count: 1, hair: true }).text).toBe('1 point à regarder pour tes cheveux')
    const more = t('compat', { count: 2, others: true })
    expect(more.text).toBe('2 autres points à regarder pour ta peau')
    expect(more.text).toContain(more.strong)
    expect(t('routine', { count: 2 }).text).toBe('2 produits de ta routine peuvent être remplacés')
    expect(t('goals').text).toBe('Ta routine couvre-t-elle ton objectif ?')
    expect(t('return')).toEqual({ text: 'Tes 2 produits à remplacer attendent toujours', strong: 'à remplacer', sub: "On finit aujourd'hui ?" })
    expect(t('coach').sub).toBe('Maintenant avec Premium, ou lundi avec ta réponse gratuite.')
  })

  it('le verrou des remplaçants retiré à distance : plus de « offert »', () => {
    expect(view(guest(), { rules: { ...DEFAULT_RULES, replacements: ALL_REPLACEMENTS } }).free).not.toContain('offert')
  })
})

describe('les cases', () => {
  it('ne dépasse jamais la rangée, et compte juste', () => {
    for (let n = 0; n <= 6; n++) {
      for (let left = 1; left <= 20; left++) {
        const s = buildSlots(Array.from({ length: n }, (_, i) => checked(String(i), 50)), left)!
        expect(s.checked.length + s.closed + (s.more > 0 ? 1 : 0)).toBeLessThanOrEqual(MAX_SLOTS)
        expect(s.closed + s.more).toBe(left)
        expect(s.closed).toBeGreaterThan(0)
      }
    }
    expect(buildSlots([checked('a', 50)], 0)).toBeNull()
  })
})

describe('les mots, partout', () => {
  const people: OfferPerson[] = [
    guest(),
    guest({ productsPerDay: 2 }),
    guest({ consent: { granted: false, at: ISO, version: 1 } }),
    guest({ scanned: null, compatSummary: undefined, better: undefined, firstName: undefined }),
    readOfferPerson(null, { firstName: null }),
    readOfferPerson({ onboarding: 'abîmé', data_consent: 'x' }, { firstName: '  ' }),
  ]
  it.each(PAYWALL_SOURCES)('%s : le morceau en couleur est dans le titre, et aucun mot interdit', (source) => {
    for (const person of people) {
      for (const numbers of [{}, { count: 1, below: 1 }, { count: 4, below: 2, best: 88 }]) {
        for (const newcomer of [true, false]) {
          const v = view(person, { source, numbers, newcomer, answersLeft: 0 })
          expect(v.title.text).toContain(v.title.strong)
          const all = JSON.stringify([v.title, v.story, v.finish, v.lines, v.free, v.premiumSmall])
          expect(all).not.toMatch(/crédit|illimité|undefined|[\u2013\u2014]/i)
          expect(all).not.toMatch(/NaN|null /)
          if (!person.personal) expect(all).not.toMatch(/pour toi|te va |te vont|ta peau/)
        }
      }
    }
  })
})
