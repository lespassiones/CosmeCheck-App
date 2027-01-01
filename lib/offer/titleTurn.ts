/**
 * Le titre des alternatives d'un produit pas encore vérifié : cinq titres qui tournent
 * (Brian, 01/01/2027). Chaque NOUVEAU produit prend le suivant, puis on recommence. Un même
 * produit garde le sien, même après un redémarrage.
 *
 * Gardé sur le téléphone seulement, et effacé à la déconnexion (`cosmecheck:`).
 *
 * Choix pur (`pickTitle`, `withTitle`), essayé dans `lib/__tests__/titleTurn.test.ts`.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'

/** Leurs mots : `UNCHECKED_TITLES`, dans `lib/offer/words.ts`. */
export type TitleNo = 1 | 2 | 3 | 4 | 5
const ALL: readonly TitleNo[] = [1, 2, 3, 4, 5]
/** Ceux qui ne disent pas qu'on a choisi pour elle. */
const PLAIN: readonly TitleNo[] = [2, 3]

export interface TitleTurn {
  /** Le prochain à donner. */
  next: TitleNo
  /** Code du produit et son titre, le plus ancien d'abord. */
  given: [string, TitleNo][]
}

/** Ce qui est vrai des alternatives montrées. */
export interface TitleTruth {
  /** Ses réponses ont servi à les trier. */
  sorted: boolean
  /** Chacune est mieux notée que le sien : sans ça, jamais « Mieux pour toi ». */
  higher: boolean
}

const KEY = 'cosmecheck:alternative_titles'
/** Au-delà, les plus anciens s'oublient. */
const KEPT = 500
export const FIRST_TURN: TitleTurn = { next: 1, given: [] }

const isTitle = (n: unknown): n is TitleNo => ALL.includes(n as TitleNo)
const isTrue = (n: TitleNo, t: TitleTruth): boolean => (t.sorted || PLAIN.includes(n)) && (n !== 4 || t.higher)
const after = (n: TitleNo): TitleNo => ALL[n % ALL.length]

/** Le sien s'il en a un, sinon le prochain qui dit vrai. */
export function pickTitle(turn: TitleTurn, code: string, truth: TitleTruth): TitleNo {
  let n = turn.given.find(([c]) => c === code)?.[1] ?? turn.next
  while (!isTrue(n, truth)) n = after(n)
  return n
}

/** Retient le titre d'un nouveau produit. Déjà vu : rien ne change. */
export function withTitle(turn: TitleTurn, code: string, title: TitleNo): TitleTurn {
  if (turn.given.some(([c]) => c === code)) return turn
  return { next: after(title), given: [...turn.given, [code, title] as [string, TitleNo]].slice(-KEPT) }
}

/** Illisible ou absent : on repart du premier titre. */
export function readTurn(raw: string | null): TitleTurn {
  try {
    const t = JSON.parse(raw ?? 'null') as { next?: unknown; given?: unknown } | null
    if (!t || !isTitle(t.next) || !Array.isArray(t.given)) return FIRST_TURN
    const given = t.given.filter((g): g is [string, TitleNo] => Array.isArray(g) && typeof g[0] === 'string' && isTitle(g[1]))
    return { next: t.next, given }
  } catch {
    return FIRST_TURN
  }
}

/** En mémoire dès la première fiche : ensuite, le titre est là au premier affichage. */
let turn: TitleTurn | null = null
let reading: Promise<void> | null = null

/** `null` : pas encore lu, `loadTurn` s'en occupe. */
export const currentTurn = (): TitleTurn | null => turn

export function loadTurn(): Promise<void> {
  reading ??= AsyncStorage.getItem(KEY)
    .catch(() => null)
    .then((raw) => {
      turn ??= readTurn(raw)
    })
  return reading
}

export function rememberTitle(code: string, title: TitleNo): void {
  if (!turn) return
  const next = withTitle(turn, code, title)
  if (next === turn) return
  turn = next
  AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {})
}

/** Déconnexion : le compte suivant repart du premier titre. */
export function forgetTitles(): void {
  turn = FIRST_TURN
}
