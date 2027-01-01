/** Les règles du gratuit : lues au serveur, et une date juste. */
import {
  ALL_REPLACEMENTS,
  DEFAULT_RULES,
  firstAnswers,
  freeFinishDate,
  frenchDay,
  nextFreeAnswer,
  nextMonday,
  readOfferRules,
} from '@/lib/offer/rules'
import { freeLine } from '@/lib/offer/words'

const NONE = { free_replacements: null, paywall_return_days: null, free_welcome_credits: null }
const weekly = { free: { amount: 1, period: 'weekly' }, premium: { amount: 50, period: 'daily' } }
/** Un jeudi, comme dans OFFRE.md, partie 3. */
const THURSDAY = new Date(2026, 11, 31, 22, 30)

describe('lire les règles', () => {
  it('rien de lu : les valeurs de la sortie', () => {
    expect(readOfferRules(undefined, NONE)).toEqual(DEFAULT_RULES)
  })

  it('tout vient du serveur', () => {
    const rules = readOfferRules(weekly, { free_replacements: -1, paywall_return_days: 14, free_welcome_credits: 2 })
    expect(rules).toEqual({ amount: 1, period: 'weekly', welcome: 2, premiumPerDay: 50, replacements: ALL_REPLACEMENTS, returnDays: 14 })
    expect(firstAnswers(rules)).toBe(3)
  })

  it("un serveur d'avant la sortie n'offre pas de bienvenue : on ne l'annonce pas", () => {
    const rules = readOfferRules({ free: { amount: 5, period: 'weekly' }, premium: weekly.premium }, NONE)
    expect(rules.welcome).toBe(0)
    expect(firstAnswers(rules)).toBe(5)
  })

  it('serveur prêt, offre pas encore basculée : 5 par semaine, aucun cadeau annoncé', () => {
    const ready = { free_replacements: 1, paywall_return_days: 7, free_welcome_credits: 0 }
    const rules = readOfferRules({ free: { amount: 5, period: 'weekly' }, premium: weekly.premium }, ready)
    expect(firstAnswers(rules)).toBe(5)
    expect(freeLine(rules, { answered: true, replaced: true })).toBe('5 réponses de Perle par semaine, et ce remplaçant offert')
  })

  it('Premium pas au jour : aucun nombre annoncé', () => {
    expect(readOfferRules({ free: weekly.free, premium: { amount: 500, period: 'monthly' } }, NONE).premiumPerDay).toBeNull()
  })
})

describe('la date', () => {
  it("l'exemple du document : 5 produits un jeudi 31 décembre, lundi 11 janvier", () => {
    // 5 produits, le premier vérifié dans le parcours : il en reste 4, et 2 réponses.
    const date = freeFinishDate({ left: 4, answers: 2, rules: DEFAULT_RULES, now: THURSDAY })
    expect(date && frenchDay(date)).toBe('lundi 11 janvier')
  })

  it('4 produits : le lundi qui suit', () => {
    const date = freeFinishDate({ left: 3, answers: 2, rules: DEFAULT_RULES, now: THURSDAY })
    expect(date && frenchDay(date)).toBe('lundi 4 janvier')
  })

  it("rien à dire : ses réponses suffisent, ou elles ne reviennent pas chaque semaine", () => {
    expect(freeFinishDate({ left: 2, answers: 2, rules: DEFAULT_RULES, now: THURSDAY })).toBeNull()
    expect(freeFinishDate({ left: 0, answers: 0, rules: DEFAULT_RULES, now: THURSDAY })).toBeNull()
    expect(freeFinishDate({ left: 9, answers: 0, rules: { ...DEFAULT_RULES, period: 'monthly' }, now: THURSDAY })).toBeNull()
    expect(freeFinishDate({ left: 9, answers: 0, rules: { ...DEFAULT_RULES, amount: 0 }, now: THURSDAY })).toBeNull()
  })

  it('un lundi, le lundi suivant est dans 7 jours ; un dimanche, demain', () => {
    expect(frenchDay(nextMonday(new Date(2027, 0, 4, 9)))).toBe('lundi 11 janvier')
    expect(frenchDay(nextMonday(new Date(2027, 0, 3, 23, 59)))).toBe('lundi 4 janvier')
  })

  it("passe l'heure d'été sans perdre un jour, et dit « 1er »", () => {
    expect(frenchDay(nextMonday(new Date(2027, 2, 27, 12)))).toBe('lundi 29 mars')
    expect(frenchDay(nextMonday(new Date(2027, 1, 25, 12)))).toBe('lundi 1er mars')
  })

  it('quand revient une réponse gratuite', () => {
    expect(nextFreeAnswer(DEFAULT_RULES, THURSDAY)).toBe('lundi')
    expect(nextFreeAnswer(DEFAULT_RULES, new Date(2027, 0, 4, 9))).toBe('lundi prochain')
    expect(nextFreeAnswer({ period: 'daily', amount: 1 }, THURSDAY)).toBe('demain')
    expect(nextFreeAnswer({ period: 'one_time', amount: 3 }, THURSDAY)).toBeNull()
    expect(nextFreeAnswer({ period: 'weekly', amount: 0 }, THURSDAY)).toBeNull()
  })
})
