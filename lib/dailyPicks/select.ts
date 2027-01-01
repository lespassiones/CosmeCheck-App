/**
 * Sélection déterministe des "daily picks" — twin mobile du web.
 *
 * Chaque utilisateur reçoit les MÊMES 10 items pour un jour donné (pas de
 * personnalisation, simple et prédictible). Le "day index" avance d'1 chaque
 * jour, on découpe 10 items consécutifs du catalogue, et on boucle au début
 * quand on atteint la fin.
 *
 * Day index = jours depuis l'epoch UNIX en UTC (= flip à minuit UTC pour tous).
 */

export type PickKind = 'quiz' | 'myth'

export interface DailyPickItem {
  id: string
  kind: PickKind
  order_index: number
  question: string
  options: string[]
  correct_index: number
  reveal: string
  category: string | null
}

const PICKS_PER_DAY = 10

/** Jours UTC depuis 1970-01-01 (entier). */
function daysSinceEpoch(date: Date = new Date()): number {
  return Math.floor(date.getTime() / 86_400_000)
}

/**
 * Sélectionne les 10 items du jour à partir du catalogue trié par `order_index`.
 * Si le catalogue contient ≤ 10 items, on renvoie tout. Sinon on découpe 10
 * items consécutifs en bouclant si nécessaire.
 */
export function pickTodaysItems(
  catalog: DailyPickItem[],
  date: Date = new Date(),
): DailyPickItem[] {
  if (catalog.length === 0) return []
  if (catalog.length <= PICKS_PER_DAY) return catalog

  const day = daysSinceEpoch(date)
  const batches = Math.max(1, Math.ceil(catalog.length / PICKS_PER_DAY))
  const batchIdx = day % batches
  const start = (batchIdx * PICKS_PER_DAY) % catalog.length

  const out: DailyPickItem[] = []
  for (let i = 0; i < PICKS_PER_DAY; i++) {
    out.push(catalog[(start + i) % catalog.length])
  }
  return out
}

/**
 * Une idée reçue d'abord : trois réponses courtes, un seul toucher. Le reste garde son
 * ordre. Il y en a quatre par jour dans les questions embarquées.
 */
export function mythFirst(items: readonly DailyPickItem[]): DailyPickItem[] {
  const at = items.findIndex((i) => i.kind === 'myth')
  return at <= 0 ? [...items] : [items[at], ...items.slice(0, at), ...items.slice(at + 1)]
}

/** « Nuancé » est un mot d'école : on le dit comme on parle. */
const PLAIN = 'Ça dépend'
export const answerLabel = (option: string): string => (option === 'Nuancé' ? PLAIN : option)
export const revealText = (reveal: string): string => reveal.replace(/^Nuancé(?=[.,: ])/, PLAIN)

/** Le mot de la fin, et la couleur de son résultat. */
export function quizResult(good: number, total: number): { tone: 'vert' | 'jaune' | 'rouge'; words: string } {
  const part = total > 0 ? good / total : 0
  if (part === 1) return { tone: 'vert', words: 'Sans-faute, bravo !' }
  if (part >= 0.8) return { tone: 'vert', words: 'Excellent score !' }
  if (part >= 0.5) return { tone: 'jaune', words: 'Pas mal, continue comme ça.' }
  return { tone: 'rouge', words: 'Tu feras mieux la prochaine fois.' }
}

/** Clé ISO (YYYY-MM-DD) UTC, utilisée pour le storage local du progrès. */
export function todayKey(): string {
  return new Date().toISOString().slice(0, 10)
}
