/**
 * Ce que l'écran d'offre montre, dans l'ordre : ce qu'elle voulait, sa phrase, ce
 * qu'il lui reste, son premier résultat, ce que Premium fait, la comparaison.
 *
 * L'écran (`OnboardingPaywall`) ne décide de rien : il dessine ce qui est rendu
 * ici. Chaque nombre vient de ses réponses, de ses produits ou du serveur ; un
 * morceau sans donnée vaut `null` et ne laisse pas de trou.
 *
 * Pur : l'heure est un paramètre. Essayé dans `lib/__tests__/offerView.test.ts`.
 */
import type { PaywallSource } from '@/lib/analytics/events'
import type { Bilan, CheckedProduct } from '@/lib/offer/bilan'
import type { OfferNumbers } from '@/lib/offer/openOffer'
import type { BetterFound, OfferPerson } from '@/lib/offer/person'
import { firstAnswers, freeFinishDate, nextFreeAnswer, type OfferRules } from '@/lib/offer/rules'
import { finishLine, freeLine, offerTitle, premiumLines, premiumSmall, type OfferTitle } from '@/lib/offer/words'

/** Une rangée de cases : ses produits vérifiés, puis un « ? » par produit qui reste. */
export interface OfferSlots {
  checked: CheckedProduct[]
  /** Cases « ? », la dernière exceptée quand `more` compte le reste. */
  closed: number
  /** « +6 » : ce qui ne tient pas dans la rangée. */
  more: number
  /** Meilleur score derrière la première case fermée, quand on le connaît. */
  best: number | null
}

export interface OfferView {
  title: OfferTitle
  story: OfferPerson['story']
  slots: OfferSlots | null
  finish: { free: string; premium: string } | null
  /** Son produit, et celui qui lui va mieux. */
  result: { mine: CheckedProduct; better: BetterFound } | null
  lines: string[]
  free: string
  premiumSmall: string | null
}

/** Cases d'une rangée : six tiennent sur un petit téléphone. */
export const MAX_SLOTS = 6

/** Là où sa phrase a sa place : quand elle n'a rien demandé de précis. */
const TELLS_STORY: readonly PaywallSource[] = ['onboarding', 'pill', 'profile', 'credits', 'return']
const COUNTS_PRODUCTS: readonly PaywallSource[] = ['onboarding', 'pill', 'profile', 'credits', 'return']

export function buildSlots(checked: readonly CheckedProduct[], left: number, best: number | null = null): OfferSlots | null {
  if (left <= 0) return null
  // Au moins deux cases pour ce qui reste : c'est de ça qu'on parle.
  const shown = checked.slice(0, Math.max(0, MAX_SLOTS - Math.min(left, 2)))
  const room = MAX_SLOTS - shown.length
  const fits = left <= room
  return { checked: shown, closed: fits ? left : room - 1, more: fits ? 0 : left - (room - 1), best }
}

/** Ses produits vérifiés, même quand il n'en reste aucun. `null` : rien de vérifié, rien à vérifier. */
export function bilanSlots(b: Bilan): OfferSlots | null {
  if (b.checked.length === 0 && !b.left) return null
  return buildSlots(b.checked, b.left ?? 0) ?? { checked: b.checked.slice(0, MAX_SLOTS), closed: 0, more: 0, best: null }
}

export interface OfferViewInput {
  source: PaywallSource
  person: OfferPerson
  rules: OfferRules
  /** Les vrais nombres de l'écran d'où l'on vient. */
  numbers?: OfferNumbers
  /** Pas encore de compte : ses premières réponses l'attendent. */
  newcomer: boolean
  /** Réponses gratuites qu'il lui reste maintenant. `null` : pas lu. */
  answersLeft: number | null
  now: Date
}

export function offerView(input: OfferViewInput): OfferView {
  const { source, person, rules, numbers, newcomer, now } = input
  const { bilan, personal } = person
  const title = offerTitle(source, {
    ...person,
    nextAnswer: nextFreeAnswer(rules, now),
    count: numbers?.count,
    below: numbers?.below,
    hair: numbers?.hair,
    others: numbers?.others,
    kind: numbers?.kind,
  })

  const counts = COUNTS_PRODUCTS.includes(source)
  // Sans l'accord santé, rien n'est « vérifié pour elle » : on ne compte pas.
  const left = counts && personal ? (bilan.left ?? 0) : 0
  const slots =
    source === 'replacement' || source === 'routine' || source === 'goal_products'
      ? buildSlots([], numbers?.count ?? 0, numbers?.best ?? null)
      : buildSlots(bilan.checked, left)

  // Dans le parcours, son premier produit a déjà pris une réponse : l'inscription la
  // prend vraiment (`lib/onboarding/firstProduct.ts`), la date reste donc la même.
  const answered = personal && person.first !== null
  const answers = newcomer ? firstAnswers(rules) - (answered ? 1 : 0) : input.answersLeft
  const date = left > 0 && answers !== null ? freeFinishDate({ left, answers, rules, now }) : null

  return {
    title,
    story: TELLS_STORY.includes(source) ? person.story : null,
    slots,
    finish: date ? finishLine(date, bilan.atLeast) : null,
    result: person.first && person.better ? { mine: person.first, better: person.better } : null,
    lines: premiumLines(person),
    free: freeLine(rules, newcomer ? { answered, replaced: person.better !== null } : null),
    premiumSmall: premiumSmall(rules),
  }
}
