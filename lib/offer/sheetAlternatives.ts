/**
 * Les alternatives d'une fiche produit : où elles vont, et ce qu'on cherche (01/01/2027).
 *
 * Avant, la fiche se taisait dès qu'un produit était bon, ou pas encore vérifié : en
 * gratuit, on n'en voyait presque jamais, alors que c'est ce que Premium ouvre.
 *
 * Une seule règle, pour tout le monde : sa note à elle quand elle existe, sinon celle du
 * produit.
 *   - il ne lui va pas (sous 70), ou il a 3 étoiles ou moins : `top`, sous la carte du
 *     score, au premier écran. C'est la suite qu'elle attend ;
 *   - il est bon : `bottom`, juste avant « Outils ». D'abord la bonne nouvelle.
 *
 * Jamais les deux, et jamais « te va » sur ce qui n'a pas été calculé avec ses réponses.
 *
 * Pur, essayé dans `lib/__tests__/sheetAlternatives.test.ts`.
 */
import { STARS_BY_TONE } from '@/lib/analysis/qualityStars'
import { verdictToneFromScore } from '@/lib/essentiel/engine'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import type { BetterAim } from '@/lib/onboarding/alternative'
import { concernWords } from '@/lib/onboarding/promiseVerdict'
import type { SkinConcern } from '@/lib/skin/profile'

/** 3 étoiles ou moins : sous 13 sur 20. Sans note, on ne sait pas : ce n'est pas « mauvais ». */
export const fewStars = (note: number | null): boolean =>
  note !== null && STARS_BY_TONE[verdictToneFromScore(note)] <= 3

export interface AlternativesPlan {
  place: 'top' | 'bottom'
  aim: BetterAim
}

export function alternativesPlan(f: {
  /** Où en est la vérification de la fiche (`usePersonalCheck`). */
  status: 'loading' | 'ask' | 'consent' | 'ready' | 'locked' | 'profileIncomplete' | 'error'
  /** Son score vérifié. */
  checked: number | null
  /** Son score, calculé ici avec ses réponses. `null` : pas d'accord, pas de réponse, ou produit sans note. */
  mine: number | null
  /** Note du produit, sur 20. */
  note: number | null
  /** Premium, ou analyse d'avant : tout lui est ouvert. */
  open: boolean
}): AlternativesPlan | null {
  // Sa réponse arrive : on ne devance pas son score.
  if (f.status === 'loading' && f.checked === null) return null
  // Plus de réponse gratuite, ou tout ouvert : le calcul est fait, il sert sans rien dépenser.
  const hers = f.checked ?? (f.open || f.status === 'locked' ? f.mine : null)
  if (hers !== null && hers < GOOD_FOR_YOU) return { place: 'top', aim: 'better' }
  if (f.checked !== null) return { place: 'bottom', aim: 'also' }
  return { place: hers === null && fewStars(f.note) ? 'top' : 'bottom', aim: 'rated' }
}

/**
 * Faut-il resserrer le haut de la fiche ? Oui quand les alternatives y montent : leur titre
 * et le haut de la première se voient alors sans défiler, même sur 375 x 667. Décidé à
 * l'ouverture, pour que rien ne bouge sous les yeux pendant la vérification.
 */
export const opensTight = (saved: number | null, note: number | null): boolean =>
  saved !== null ? saved < GOOD_FOR_YOU : fewStars(note)

/** « Un bon ingrédient pour tes réactions », « pour ta brillance » : se lirait à l'envers. */
const READS_WRONG: readonly SkinConcern[] = ['sensibilite', 'exces_sebum']

/**
 * Son souci que le plus de ces produits peuvent aider : « 3 ont un bon ingrédient pour tes
 * boutons ». `said` : sa peau, déjà dite (« ta peau sèche » dit déjà « ta sécheresse »).
 */
export function helpedConcern(
  products: readonly { helps?: readonly SkinConcern[] }[],
  concerns: readonly SkinConcern[],
  said: string | null,
): { count: number; concern: string } | null {
  let best: { count: number; concern: string } | null = null
  for (const c of concerns) {
    if (READS_WRONG.includes(c) || (c === 'secheresse' && said?.includes('sèche'))) continue
    const concern = concernWords(c)
    const count = products.filter((p) => p.helps?.includes(c)).length
    if (concern && count > (best?.count ?? 0)) best = { count, concern }
  }
  return best
}
