/**
 * « Ton diagnostic » : le bloc qui remplace le tableau Gratuit / Premium dans
 * le hard paywall (12/12/2026), en données pures.
 *
 * Il rappelle à la personne SA douleur et SON résultat, puis la solution :
 *   - le produit scanné pendant le parcours, avec son score de compatibilité
 *     et le nombre de points à surveiller ;
 *   - les euros perdus cette année en produits ratés, posés à côté du prix
 *     de Premium (les deux chiffres en clair, sans conclusion à sa place) ;
 *   - ce qui change pour elle (`PAIN_FIXES` des situations cochées), sinon
 *     ses objectifs ;
 *   - ce que Premium débloque, fonctions réelles de l'app seulement.
 *
 * Règles tenues : chaque chiffre vient de ses réponses ou du magasin (prix)
 * ou de `credit_tiers` (crédits), jamais d'une statistique inventée ; chaque
 * bloc disparaît quand sa donnée manque (consentement refusé, scan sauté,
 * ancien brouillon). Tutoiement, aucun accord de genre, aucun tiret long.
 *
 * Testé dans `lib/__tests__/paywallDiagnostic.test.ts`.
 */

import { readPaywallRecap } from '@/lib/onboarding/qualify'
import { labelForScore, toneForScore, type CompatTone } from '../../supabase/functions/personal-insights/compat'

/** Espace insécable : « 60 € » et « ≈ 60 » ne se coupent jamais. */
const NBSP = String.fromCharCode(0xa0)

export type UnlockKey = 'compat' | 'scan' | 'alerts' | 'advisor' | 'routine' | 'compare'

export interface DiagnosticProduct {
  brand: string | null
  name: string
  /** Score de compatibilité 0..100, ou null s'il n'a pas été calculé. */
  score: number | null
  label: string | null
  tone: CompatTone | null
  /** « 2 points à surveiller pour toi », ou null s'il n'y en a aucun. */
  watchLine: string | null
}

export interface DiagnosticMoney {
  /** Euros perdus, arrondis (lecteur d'écran). */
  euros: number
  /** « ≈ 60 € ». */
  amount: string
  caption: string
  /**
   * Prix de Premium posé à côté (« 0,16 € », « par jour avec Premium »), ou
   * null si le magasin n'a pas donné de prix sûr.
   */
  premium: { value: string; caption: string } | null
}

export interface PaywallDiagnostic {
  product: DiagnosticProduct | null
  money: DiagnosticMoney | null
  /** Titre de la liste : ce qui change (situations cochées) ou ses objectifs. */
  changesTitle: string
  changes: string[]
  /** Vrai si la liste vient des situations cochées (les objectifs restent libres). */
  changesFromPains: boolean
  unlocks: { key: UnlockKey; title: string; sub: string }[]
  /** Quota réel de crédits Premium, ou null s'il n'a pas pu être lu. */
  creditsNote: string | null
}

export interface DiagnosticInput {
  /** `preferences.onboarding` tel qu'écrit à l'inscription (inconnu = rien). */
  onboarding: unknown
  /** Prix de l'annuel ramené au jour (« 0,16 € »), null si inconnu ou indicatif. */
  yearlyPerDay: string | null
  /** Prix de l'annuel (« 59,99 € »), null si inconnu ou indicatif. */
  yearlyPrice: string | null
  /** Objectifs déjà mis en forme (pastilles de la promesse), repli de la liste. */
  fallbackGoals: readonly string[]
  /** Ce qu'elle évite, forme « du parfum » (`RESTRICTION_OPTIONS[].alert`). */
  avoided: readonly string[]
  /** Quota Premium lu dans `credit_tiers` et sa période (« par jour »). */
  premiumCredits: { amount: number; per: string } | null
}

const MAX_LIST = 3
const MAX_AVOIDED = 3

/** « a », « a ou b », « a, b ou c ». */
function joinOr(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} ou ${items[items.length - 1]}`
}

/**
 * « 2 points à surveiller pour toi ». Sans consentement, les points viennent
 * de la formule seule (rouges, oranges), pas de son profil : pas de « pour toi ».
 */
export function watchLine(watch: number, personal = true): string | null {
  const n = Number.isFinite(watch) ? Math.floor(watch) : 0
  if (n <= 0) return null
  return `${n} point${n > 1 ? 's' : ''} à surveiller${personal ? ' pour toi' : ''}`
}

/** Score calculé sur son profil : consentement donné pendant le parcours. */
function isPersonal(onboarding: unknown): boolean {
  return !!onboarding && typeof onboarding === 'object' && (onboarding as Record<string, unknown>).consent === 'granted'
}

/**
 * « Plus de crème qui pique : je repère ce qui irrite ta peau » devient un
 * titre (« Plus de crème qui pique ») et sa suite (« Je repère ce qui… »).
 * Sans deux-points, tout est titre.
 */
export function splitChange(text: string): { head: string; tail: string | null } {
  const at = text.indexOf(' : ')
  if (at <= 0) return { head: text.trim(), tail: null }
  const tail = text.slice(at + 3).trim()
  return { head: text.slice(0, at).trim(), tail: tail ? tail.charAt(0).toUpperCase() + tail.slice(1) : null }
}

export function formatEuros(n: number): string {
  return `≈${NBSP}${Math.round(n)}${NBSP}€`
}

function readProduct(recap: ReturnType<typeof readPaywallRecap>, personal: boolean): DiagnosticProduct | null {
  const p = recap?.product
  if (!p || !p.name.trim()) return null
  const raw = p.score
  const score = typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw))) : null
  const label = p.label?.trim() ? p.label.trim() : score !== null ? labelForScore(score) : null
  return {
    brand: p.brand?.trim() ? p.brand.trim() : null,
    name: p.name.trim(),
    score,
    label,
    tone: score !== null ? toneForScore(score) : null,
    watchLine: watchLine(p.watch, personal),
  }
}

function readMoney(wasted: number | null, input: DiagnosticInput): DiagnosticMoney | null {
  if (wasted === null || !Number.isFinite(wasted) || wasted <= 0) return null
  const premium = input.yearlyPerDay
    ? { value: input.yearlyPerDay, caption: 'par jour avec Premium' }
    : input.yearlyPrice
      ? { value: input.yearlyPrice, caption: 'par an avec Premium' }
      : null
  return { euros: Math.round(wasted), amount: formatEuros(wasted), caption: 'jetés cette année en produits ratés', premium }
}

function buildUnlocks(avoided: readonly string[]): PaywallDiagnostic['unlocks'] {
  const list = avoided.filter((a) => a.trim()).slice(0, MAX_AVOIDED + 1)
  const alertsSub =
    list.length > 0 && list.length <= MAX_AVOIDED
      ? `Je te préviens dès qu'un produit contient ${joinOr(list)}.`
      : "Je te préviens dès qu'un produit contient ce que tu évites."
  return [
    {
      key: 'compat',
      title: 'Ton score de compatibilité',
      sub: 'Sur chaque produit, calculé pour ta peau, tes objectifs et ce que tu évites.',
    },
    {
      key: 'scan',
      title: 'Scans illimités',
      sub: "Code-barres, recherche ou liste d'ingrédients : tout ton placard passe au crible.",
    },
    { key: 'alerts', title: 'Alertes ingrédients', sub: alertsSub },
    { key: 'advisor', title: 'Le Beauty Advisor', sub: 'Pose-moi tes questions : je connais ta peau et ta routine.' },
    { key: 'routine', title: 'Ta routine sans conflit', sub: 'Je repère les associations à éviter entre tes produits.' },
    { key: 'compare', title: 'Comparaisons', sub: 'Deux produits côte à côte : tu vois lequel te va le mieux.' },
  ]
}

function creditsNote(c: DiagnosticInput['premiumCredits']): string | null {
  if (!c || !Number.isFinite(c.amount) || c.amount <= 0 || !c.per.trim()) return null
  return `${Math.floor(c.amount)} crédits IA ${c.per.trim()} inclus, partagés entre les fonctions IA (score perso, Beauty Advisor, comparaisons).`
}

export function buildPaywallDiagnostic(input: DiagnosticInput): PaywallDiagnostic {
  const recap = readPaywallRecap(input.onboarding)
  const fixes = (recap?.fixes ?? []).slice(0, MAX_LIST)
  const fromPains = fixes.length > 0
  return {
    product: readProduct(recap, isPersonal(input.onboarding)),
    money: readMoney(recap?.wasted ?? null, input),
    changesTitle: fromPains ? 'CE QUI CHANGE POUR TOI' : 'TES OBJECTIFS',
    changes: fromPains ? fixes : input.fallbackGoals.filter((g) => g.trim()).slice(0, MAX_LIST),
    changesFromPains: fromPains,
    unlocks: buildUnlocks(input.avoided),
    creditsNote: creditsNote(input.premiumCredits),
  }
}
