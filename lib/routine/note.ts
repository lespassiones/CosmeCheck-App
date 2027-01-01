/**
 * La note de sa routine, telle qu'elle la voit : un nombre sur 20, un mot, un trait par
 * produit et une phrase. Pur, essayé dans `lib/__tests__/routineNote.test.ts`.
 *
 * Le nombre reste celui de `engine` (une moyenne, où un produit de tous les jours compte
 * plus), avec le mot et la couleur d'une fiche : un 13 veut dire la même chose partout. Les
 * traits et la phrase comptent comme le bilan et l'offre : à 70 ou plus, on garde.
 */
import { scoreLabelFromScore } from '@/lib/analysis/scoreCap'
import { getColorRatingFromScore, type ColorRating } from '@/lib/analysis/types'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { toneForScore } from '../../supabase/functions/personal-insights/compat'

export interface RoutineNote {
  score: number
  word: string
  tone: ColorRating
  /** Un trait par produit, du meilleur score au plus bas. */
  strokes: ColorRating[]
  line: string
}

/** Sans accord santé, jamais « te va » : on parle de la note du produit, pas d'elle. */
function keepLine(keep: number, count: number, personal: boolean): string {
  if (count === 1) {
    if (personal) return keep === 1 ? 'Ton produit te va.' : "Ton produit n'est pas le mieux pour toi."
    return keep === 1 ? 'Ton produit est bien noté.' : 'Ton produit peut être mieux noté.'
  }
  if (keep === count) return `Tes ${count} produits ${personal ? 'te vont' : 'sont bien notés'}.`
  if (keep === 0) return `Aucun de tes ${count} produits ${personal ? 'ne te va vraiment' : "n'est bien noté"}.`
  const some = personal ? (keep > 1 ? 'te vont' : 'te va') : keep > 1 ? 'sont bien notés' : 'est bien noté'
  return `${keep} de tes ${count} produits ${some}.`
}

/** `average` : la moyenne sur 20. `scores` : chaque produit sur 100 (`hooks/useRoutineFit`). */
export function routineNote(average: number, scores: readonly number[], personal: boolean): RoutineNote | null {
  if (scores.length === 0) return null
  return {
    score: average,
    word: scoreLabelFromScore(average),
    tone: getColorRatingFromScore(average),
    strokes: [...scores].sort((a, b) => b - a).map(toneForScore),
    line: keepLine(scores.filter((s) => s >= GOOD_FOR_YOU).length, scores.length, personal),
  }
}

/** « 10,4 » : une virgule, comme on l'écrit. */
export const noteText = (score: number): string => score.toFixed(1).replace('.', ',')
