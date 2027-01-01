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

/** « 2e sur 21 », « Son 4e ingrédient sur 21 » : la place citée par une phrase. */
export function citedPlace(text: string | null | undefined): number | null {
  const m = /\b(\d{1,3})(?:er|e)(?: ingrédient)? sur \d/.exec(text ?? '')
  return m ? Number(m[1]) : null
}

/** « glycérine, 2e sur 18 » : l'ingrédient et sa place, seulement quand la réponse est un vrai oui. */
function citedIngredient(answer: PromiseAnswer | null): string | null {
  if (answer?.level !== 'oui') return null
  const m = /^(.+?) : (\d{1,3}(?:er|e) sur \d{1,3})/.exec(answer.detail)
  return m ? `${m[1].charAt(0).toLowerCase()}${m[1].slice(1)}, ${m[2]}` : null
}

/**
 * Sous un remplaçant : tient-il aussi la promesse du sien ? « Pour hydrater, il a
 * de quoi : glycérine, 2e sur 18. » `null` quand on ne peut pas l'affirmer.
 */
export function promiseKept(promise: PromiseKey | null | undefined, family: Family, list: readonly Ing[]): string | null {
  if (!promise || promise === 'autre' || family === 'autre') return null
  const answer = answerPromise(promise, family, list)
  if (answer?.level !== 'oui') return null
  const place = citedIngredient(answer)
  if (place) return `${PROMISE_FOR[promise]}, il a de quoi : ${place}.`
  return `${PROMISE_FOR[promise]} : ${answer.detail.charAt(0).toLowerCase()}${answer.detail.slice(1)}`
}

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

/**
 * Le produit relu en pensant à SES soucis : « Pour tes boutons : niacinamide, 2e
 * sur 21 ». Le premier souci qui trouve un ingrédient connu, sinon rien : on ne
 * dit jamais qu'il manque quelque chose.
 */
export function concernLine(concerns: readonly SkinConcern[], family: Family, list: readonly Ing[]): string | null {
  if (family === 'autre' || family === 'cheveux') return null
  for (const c of concerns) {
    const key = CONCERN_LOOKS_FOR[c]
    const place = key ? citedIngredient(answerPromise(key, family, list)) : null
    if (place) return `Pour ${CONCERN_OPTIONS.find((o) => o.key === c)?.mine ?? 'ta peau'} : ${place}`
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
    answerPlace: citedPlace(answer?.detail),
    gemPlace: citedPlace(phrase?.text),
    measure: {
      level: answer?.level ?? 'aucune',
      gem: gemForMeasure(phrase?.kind),
      guess: guessed === null || promise === null ? 'none' : guessed === promise ? 'kept' : 'changed',
    },
  }
}
