/**
 * Tout ce que dit l'écran du verdict (31/12/2026), rassemblé : devant (ce que le
 * flacon promet), derrière (ce que dit la liste), la pépite, et les places citées
 * pour les montrer sur la liste. Pur : aucune lecture, aucune IA.
 *
 * Les phrases viennent toutes de `lib/onboarding/promise.ts`.
 */
import { gemForMeasure } from '@/lib/analytics/events'
import type { ScannedProduct } from '@/lib/onboarding/draft'
import { CONCERN_OPTIONS } from '@/lib/onboarding/content'
import { productFamily } from '@/lib/onboarding/product'
import {
  AMOUNT,
  answerPromise,
  bannedIn,
  gem,
  guessPromise,
  howSource,
  PROMISE_FOR,
  PROMISE_SAYS,
  type Family,
  type Gem,
  type Ing,
  type PromiseAnswer,
  type PromiseKey,
} from '@/lib/onboarding/promise'
import type { SkinConcern } from '@/lib/skin/profile'

export interface ProductReading {
  /** Bloc « devant ». `null` : question pas posée, ou « Rien de tout ça ». */
  says: string | null
  answer: PromiseAnswer | null
  /** Source officielle de « Comment je le sais ? », selon la promesse. */
  source: { label: string; url: string } | null
  gem: Gem | null
  /** Contient un ingrédient interdit dans les soins : l'écran change du tout au tout. */
  banned: boolean
  /** Places citées, à montrer sur la liste. */
  answerPlace: number | null
  gemPlace: number | null
  /** Ce qui part dans la mesure : jamais la promesse choisie ni le produit. */
  measure: {
    level: 'oui' | 'moyen' | 'rien' | 'aucune'
    gem: 'forte' | 'simple' | 'aucune'
    guess: 'kept' | 'changed' | 'none'
  }
}

/** « glycérine, un des ingrédients principaux » : l'ingrédient et sa quantité, seulement quand la réponse est un vrai oui. */
function citedIngredient(answer: PromiseAnswer | null): string | null {
  if (answer?.level !== 'oui' || !answer.cites) return null
  const { label, main } = answer.cites
  return `${label.charAt(0).toLowerCase()}${label.slice(1)}${main ? `, ${AMOUNT.main}` : ''}`
}

/**
 * Sous un remplaçant : tient-il aussi la promesse du sien ? « Pour hydrater, il a
 * de quoi : glycérine, un des ingrédients principaux. » `null` quand on ne peut pas
 * l'affirmer.
 */
export function promiseKept(promise: PromiseKey | null | undefined, family: Family, list: readonly Ing[]): string | null {
  if (!promise || promise === 'autre' || family === 'autre') return null
  const answer = answerPromise(promise, family, list)
  if (answer?.level !== 'oui') return null
  const cited = citedIngredient(answer)
  if (cited) return `${PROMISE_FOR[promise]}, il a de quoi : ${cited}.`
  return `${PROMISE_FOR[promise]} : ${answer.detail.charAt(0).toLowerCase()}${answer.detail.slice(1)}`
}

/** Une promesse écrite avec ses mots, que la liste ne permet pas de vérifier : on le dit, sans deviner. */
export const PROMISE_UNREAD = (words: string): string =>
  `« ${words} » : sa liste d'ingrédients ne me permet pas de te répondre là-dessus.`

/** Ce qu'on cherche dans la liste pour chaque souci. Rien pour les cernes et les vergetures. */
const CONCERN_LOOKS_FOR: Partial<Record<SkinConcern, Exclude<PromiseKey, 'autre'>>> = {
  acne: 'imperfections',
  pores_dilates: 'imperfections',
  exces_sebum: 'imperfections',
  rougeurs: 'apaise',
  sensibilite: 'apaise',
  taches: 'eclat',
  rides: 'age',
  secheresse: 'hydrate',
}

/** L'ingrédient connu pour ce souci, quand il est vraiment dans la liste. */
function knownFor(concern: SkinConcern, family: Family, list: readonly Ing[]): string | null {
  const key = CONCERN_LOOKS_FOR[concern]
  if (!key || family === 'autre' || family === 'cheveux') return null
  return citedIngredient(answerPromise(key, family, list))
}

/** « tes boutons ». */
export const concernWords = (concern: SkinConcern): string | null =>
  CONCERN_OPTIONS.find((o) => o.key === concern)?.mine ?? null

/** Ceux de ses soucis pour lesquels la liste a un ingrédient connu. */
export const concernsHelped = (concerns: readonly SkinConcern[], family: Family, list: readonly Ing[]): SkinConcern[] =>
  concerns.filter((c) => knownFor(c, family, list) !== null)

/**
 * Le produit relu en pensant à SES soucis : « Pour tes boutons : niacinamide, un
 * des ingrédients principaux ». Le premier souci qui trouve un ingrédient connu,
 * sinon rien : on ne dit jamais qu'il manque quelque chose.
 */
export function concernLine(concerns: readonly SkinConcern[], family: Family, list: readonly Ing[]): string | null {
  for (const c of concerns) {
    const cited = knownFor(c, family, list)
    if (cited) return `Pour ${concernWords(c) ?? 'ta peau'} : ${cited}`
  }
  return null
}

/** « tes boutons », « tes boutons et tes rougeurs », « tes boutons, tes rougeurs et le reste ». */
export function myConcerns(concerns: readonly SkinConcern[]): string | null {
  const mine = concerns
    .map((c) => CONCERN_OPTIONS.find((o) => o.key === c)?.mine)
    .filter((s): s is string => Boolean(s))
  if (mine.length === 0) return null
  if (mine.length === 1) return mine[0]
  return mine.length === 2 ? `${mine[0]} et ${mine[1]}` : `${mine[0]}, ${mine[1]} et le reste`
}

/** Ses soucis, dits juste après sa peau : « ta peau sèche » dit déjà « ta sécheresse ». */
export const concernsBeside = (skin: string | null, concerns: readonly SkinConcern[]): string | null =>
  myConcerns(skin?.includes('sèche') ? concerns.filter((c) => c !== 'secheresse') : concerns)

export function readProduct(input: {
  product: Pick<ScannedProduct, 'name' | 'category' | 'score'>
  /** Réponse à « Qu'est-ce qu'il te promet ? » ; `undefined` : question pas posée. */
  promise: PromiseKey | null | undefined
  list: readonly Ing[]
}): ProductReading {
  const { product, list } = input
  const family = productFamily(product)
  const promise = input.promise ?? null
  const guessed = family === 'autre' ? null : guessPromise(product.name, family)
  const answer = promise && family !== 'autre' ? answerPromise(promise, family, list) : null
  const phrase = gem(product.name, family, product.score, list)
  return {
    says: promise && promise !== 'autre' ? PROMISE_SAYS[promise] : null,
    answer,
    source: promise && promise !== 'autre' && family !== 'autre' ? howSource(promise, family) : null,
    gem: phrase,
    banned: bannedIn(list) !== null,
    answerPlace: answer?.cites?.place ?? null,
    gemPlace: phrase?.place ?? null,
    measure: {
      level: answer?.level ?? 'aucune',
      gem: gemForMeasure(phrase?.kind),
      guess: guessed === null || promise === null ? 'none' : guessed === promise ? 'kept' : 'changed',
    },
  }
}
