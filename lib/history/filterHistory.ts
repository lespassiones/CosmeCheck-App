/**
 * Filtre pur de l'historique : recherche texte (tokens) + bascule « favoris ».
 * Extrait pour testabilité Jest (logique sans React).
 *
 * « creme » trouve « Crème » : la saisie est ramenée en minuscules sans accents,
 * et les `searchTokens` le sont déjà (`normalizeToken`, au moment où la ligne est
 * construite : une seule fois, pas à chaque lettre tapée).
 */
import { normalizeToken } from '@/lib/analysis/alternativesFilter'

export function filterHistory<T extends { searchTokens: string[]; favori: boolean }>(
  items: T[],
  search: string,
  favorisOnly: boolean,
): T[] {
  const q = normalizeToken(search)
  return items.filter((it) => {
    if (favorisOnly && !it.favori) return false
    if (q && !it.searchTokens.some((t) => t.includes(q))) return false
    return true
  })
}
