/**
 * La note de sa routine, telle qu'elle la voit : un nombre sur 20, un mot, un trait par
 * produit et une phrase. Pur, essayé dans `lib/__tests__/routineNote.test.ts`.
 *
 * Le nombre reste celui de `engine` (une moyenne, où un produit de tous les jours compte
 * plus), avec le mot et la couleur d'une fiche : un 13 veut dire la même chose partout. Les
 * traits et la phrase comptent comme le bilan et l'offre : à 70 ou plus, on garde.
 */
import { colors } from '@/constants/colors'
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

// La note court vers le « 20 », grand et vert (Brian, 01/01/2027) : plus elle s'en approche,
// plus elle est grande et verte ; plus elle descend, plus elle est petite et rouge.
export const NOTE_FULL = 40
const SMALLEST = 18
const within = (score: number): number => Math.min(20, Math.max(0, score))

/** À 20 sur 20, la même taille que le « 20 ». */
export const noteSize = (score: number): number =>
  Math.round(SMALLEST + ((NOTE_FULL - SMALLEST) * within(score)) / 20)

/** Les teintes de texte des notes, lisibles sur blanc, et le mélange entre deux. */
const STOPS: readonly [number, string][] = [
  [0, colors.rating.rouge.text],
  [6, colors.rating.orange.text],
  [10, colors.rating.jaune.text],
  [20, colors.rating.vert.text],
]
const channels = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

export function noteColor(score: number): string {
  const at = within(score)
  const next = Math.max(1, STOPS.findIndex(([stop]) => at <= stop))
  const [low, from] = STOPS[next - 1]
  const [high, to] = STOPS[next]
  const end = channels(to)
  const mix = channels(from).map((v, i) => Math.round(v + ((end[i] - v) * (at - low)) / (high - low)))
  return `#${mix.map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase()
}
