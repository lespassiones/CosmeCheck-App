/**
 * Ce qui coche un objectif (`OBJECTIFS.md`).
 *
 * La même réponse que « A-t-il de quoi tenir sa promesse ? » (`answerPromise`) : la liste
 * du produit contient un ingrédient connu pour ça, avec les mêmes sources officielles.
 * Jamais « ça marche », jamais un nom de gamme pris pour une preuve.
 *
 *   - 0 : rien de connu ;
 *   - 1 : il en a un ;
 *   - 2 : c'est un de ses ingrédients principaux, ou il est fait pour ça ET il en a un.
 *
 * Pur, essayé dans `lib/__tests__/goalPick.test.ts`.
 */
import { isSunscreen } from '@/lib/catalog/sameUse'
import type { Look, Need } from '@/lib/goals/needs'
import { productFamily } from '@/lib/onboarding/product'
import { answerPromise, harshWash, type Ing, type PromiseKey } from '@/lib/onboarding/promise'

export type Level = 0 | 1 | 2

const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Ce que son nom ou son rayon dit qu'il fait. */
const MADE_FOR: Record<Look, RegExp> = {
  imperfections: /imperfection|acne|bouton|sebum|sebo|sebia|matifi|purifi|keracnyl|effaclar|normaderm|cleanance|hyseac/,
  eclat: /anti-?\s?taches?|depigment|pigment|eclat|lumin|unifi|glow|bright|vitamine c/,
  age: /anti-?\s?(age|rides?)|\brides?\b|fermete|raffermi|lift|\bq10\b/,
  apaise: /rougeur|apais|calm|sensib|cica|toleran|repar|barriere/,
  hydrate: /hydrat|moistur|\baqua|hyaluron|desalter/,
  nourrit: /nourri|nutri|repar|riche|baume|beurre|karite|relipid|seche|surgras|fortifi|kerat|abim/,
  brillance: /brillan|eclat|gloss|terne|lumin/,
  boucles: /boucl|fris(e|ure|otti)|curl|crepu|ondul|afro/,
  cuir: /cuir chevelu|sensib|apais|dermo|\bdou(x|ce)\b|douceur/,
  pellicules: /pellicul|squam/,
  gras: /\bgras\b|sebo|purifi|regulat|equilibr/,
  soleil: /\b(50|100)\s?\+?/,
}

/** Ce qu'on demande à la liste. Le reste se lit autrement, juste en dessous. */
const ASKS: Partial<Record<Look, PromiseKey>> = {
  imperfections: 'imperfections',
  eclat: 'eclat',
  age: 'age',
  apaise: 'apaise',
  hydrate: 'hydrate',
  nourrit: 'nourrit',
  brillance: 'brillance',
  pellicules: 'pellicules',
  cuir: 'doux',
}

/** Son nom, et le dernier mot de son rayon. « Crème hydratante » est le rayon de toutes les crèmes : il ne dit rien. */
function saidBy(look: Look, product: { name: string; category: string | null }): string {
  const shelf = look === 'hydrate' ? '' : (product.category ?? '').split('/').pop()
  return fold(`${product.name} ${(shelf ?? '').replace(/-/g, ' ')}`)
}

export function levelOf(look: Look, product: { name: string; category: string | null }, list: readonly Ing[]): Level {
  const made = MADE_FOR[look].test(saidBy(look, product))
  if (look === 'soleil') return !isSunscreen(product.name) ? 0 : MADE_FOR.soleil.test(fold(product.name)) ? 2 : 1

  const family = productFamily(product)
  if (family === 'autre') return 0
  const has = (key: PromiseKey) => {
    const answer = answerPromise(key, family, list)
    return answer?.level === 'oui' ? answer : null
  }
  // Ces deux-là se choisissent d'abord à qui ils s'adressent, puis à ce qu'ils contiennent.
  if (look === 'boucles') return made && (has('nourrit') || has('hydrate')) ? 2 : 0
  if (look === 'gras') return made && list.length > 2 && !harshWash(list) ? 2 : 0

  const answer = has(ASKS[look] as PromiseKey)
  if (!answer) return 0
  return answer.cites?.main || made ? 2 : 1
}

/** Ce qu'il coche pour ce souhait. Lu de deux façons : s'il répond à la deuxième, il est fait pour elle. */
export const needLevel = (need: Pick<Need, 'look' | 'also'>, product: { name: string; category: string | null }, list: readonly Ing[]): Level =>
  need.also && levelOf(need.also, product, list) > 0 ? 2 : levelOf(need.look, product, list)
