/**
 * « Tes remplacements » : quel produit à la place de chacun des siens, et lequel est offert.
 *
 *   - un remplaçant par produit : celui qui aide le plus de ses soucis, puis le meilleur
 *     score. Ce qu'elle évite est déjà écarté par la recherche ;
 *   - jamais deux fois le même : quand deux de ses produits veulent le même, l'un des deux
 *     prend son suivant, et le plus possible de produits en ont un ;
 *   - offert : la rangée qui gagne le plus de points. Déjà vu en entier : il ne change plus.
 *
 * Pur, essayé dans `lib/__tests__/swapList.test.ts`. La recherche : `lib/offer/swapSource.ts`.
 */
import { normalizeToken } from '@/lib/analysis/alternativesFilter'
import { canonicalCode } from '@/lib/history/codes'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import type { ReplacementAccess } from '@/lib/offer/replacementAccess'
import type { BetterProduct } from '@/lib/onboarding/alternative'

/** Ce qu'a donné la recherche d'un de ses produits. */
export type SwapSearch =
  | { kind: 'loading' }
  | { kind: 'unread' }
  /** `noShelf` : on ne sait pas dans quel rayon le ranger. */
  | { kind: 'read'; list: BetterProduct[]; noShelf: boolean; shelf?: string | null }

export interface SwapAsk {
  /** Le code sous lequel son accès est compté (`accessCode`). */
  code: string
  /** Son score sur ce produit, sur 100. */
  score: number
  search: SwapSearch
  /** `null` : pas encore lu. */
  access: ReplacementAccess | null
  /** Le remplaçant qu'elle a déjà vu en entier pour ce produit (`givenReplacement`). */
  given: string | null
}

/**
 *   - `open` / `closed` : il y en a un, net ou flouté ;
 *   - `waiting` : on cherche encore, ou on ne sait pas encore s'il est ouvert ;
 *   - `none` : rien de mieux ; `shelf` : rayon inconnu ; `same` : le seul trouvé est déjà
 *     proposé pour un autre de ses produits ; `unread` : réseau coupé.
 */
export type SwapState = 'open' | 'closed' | 'waiting' | 'none' | 'shelf' | 'same' | 'unread'

export interface SwapRow<T extends SwapAsk = SwapAsk> {
  ask: T
  best: BetterProduct | null
  state: SwapState
}

/** Le même produit en deux formats porte deux codes : on compare la marque et le nom. */
const identity = (p: Pick<BetterProduct, 'brand' | 'name'>): string => normalizeToken(`${p.brand ?? ''} ${p.name}`)
const codeOf = (ean: string): string => canonicalCode(ean) ?? ean

const gainOf = (row: { ask: SwapAsk; best: BetterProduct | null }): number => (row.best ? row.best.score - row.ask.score : 0)
const opened = (access: ReplacementAccess | null): boolean => access === 'all' || access === 'one'

/** Ceux qui peuvent prendre la place du sien, le plus utile d'abord. */
export function swapChoices(ask: SwapAsk, mine: ReadonlySet<string> = new Set()): BetterProduct[] {
  if (ask.search.kind !== 'read') return []
  return ask.search.list
    .filter((p) => p.sure !== false && p.score >= GOOD_FOR_YOU && p.score > ask.score && !mine.has(codeOf(p.ean)))
    // À égalité, le même format que le sien : elle n'a rien à changer à son geste.
    .sort((a, b) => (b.helps?.length ?? 0) - (a.helps?.length ?? 0) || b.score - a.score || Number(Boolean(a.instead)) - Number(Boolean(b.instead)))
}

/** Un remplaçant pour chacun, jamais deux fois le même. Dans l'ordre reçu. */
function assign(asks: readonly SwapAsk[], owned: ReadonlySet<string>): (BetterProduct | null)[] {
  const mine = new Set([...asks.map((a) => a.code), ...owned])
  const picks: (BetterProduct | null)[] = asks.map(() => null)
  const takenBy = new Map<string, number>()
  const fixed = new Set<number>()
  // Déjà vu en entier : celui-là, et pas un autre. Sa fiche montre le même (`givenFirst`).
  asks.forEach((ask, i) => {
    if (ask.search.kind !== 'read' || (ask.given === null && ask.access !== 'one')) return
    const seen = ask.search.list.find((p) => p.ean === ask.given) ?? (ask.access === 'one' ? ask.search.list[0] : undefined)
    if (!seen || takenBy.has(identity(seen))) return
    picks[i] = seen
    fixed.add(i)
    takenBy.set(identity(seen), i)
  })
  const choices = asks.map((ask) => swapChoices(ask, mine))
  const give = (i: number, p: BetterProduct): true => {
    picks[i] = p
    takenBy.set(identity(p), i)
    return true
  }
  const place = (i: number, asked: Set<string>): boolean => {
    const free = choices[i].find((p) => !takenBy.has(identity(p)))
    if (free) return give(i, free)
    // Tous pris : un autre de ses produits peut-il se contenter de son suivant ?
    for (const p of choices[i]) {
      const id = identity(p)
      const other = takenBy.get(id) as number
      if (asked.has(id) || fixed.has(other)) continue
      asked.add(id)
      if (place(other, asked)) return give(i, p)
    }
    return false
  }
  // Le même produit deux fois, et l'offert déjà posé sur l'un : l'autre n'en donne pas un deuxième.
  asks.forEach((ask, i) => {
    if (!fixed.has(i) && ask.access !== 'one') place(i, new Set())
  })
  return picks
}

/** Les rangées, dans l'ordre reçu. `owned` : les codes de ce qu'elle utilise déjà, à ne pas lui proposer. */
export function swapRows<T extends SwapAsk>(asks: readonly T[], owned: ReadonlySet<string> = new Set()): SwapRow<T>[] {
  const picks = assign(asks, owned)
  return asks.map((ask, i) => {
    const best = picks[i]
    const { search } = ask
    const state: SwapState = best
      ? ask.access === null ? 'waiting' : opened(ask.access) ? 'open' : 'closed'
      : search.kind === 'loading'
        ? 'waiting'
        : search.kind === 'unread'
          ? 'unread'
          : search.noShelf
            ? 'shelf'
            : swapChoices(ask).length > 0 ? 'same' : 'none'
    return { ask, best, state }
  })
}

/**
 * La rangée à offrir : le plus gros gain, à égalité le meilleur score.
 *   - `wait` : une recherche en cours peut encore faire mieux, ou un accès n'est pas lu ;
 *   - `null` : rien à offrir (déjà utilisé, tout est ouvert, ou rien trouvé).
 */
export function toOffer<T extends SwapAsk>(rows: readonly SwapRow<T>[]): SwapRow<T> | 'wait' | null {
  if (rows.some((r) => r.ask.access === null)) return 'wait'
  if (rows.some((r) => r.ask.access === 'one') || !rows.some((r) => r.ask.access === 'free')) return null
  const [first] = rows
    .filter((r) => r.state === 'closed' && r.ask.access === 'free')
    .sort((a, b) => gainOf(b) - gainOf(a) || (b.best as BetterProduct).score - (a.best as BetterProduct).score)
  const top = first ? gainOf(first) : 0
  // Un produit encore cherché ne gagnera jamais plus que ce qui lui manque jusqu'à 100.
  if (rows.some((r) => r.ask.access === 'free' && r.ask.search.kind === 'loading' && 100 - r.ask.score >= top)) return 'wait'
  return first ?? null
}

/** À l'écran : l'offert d'abord, puis ceux qui ont un remplaçant, et en bas ceux qui n'en ont pas. */
export function inOrder<T extends SwapAsk>(rows: readonly SwapRow<T>[]): SwapRow<T>[] {
  const rank = (r: SwapRow<T>): number =>
    r.state === 'open' ? (r.ask.access === 'one' ? 0 : 1) : r.state === 'closed' || r.state === 'waiting' ? 2 : 3
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i)
    .map(({ r }) => r)
}
