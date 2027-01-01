/**
 * Ce que la carte de l'accueil et l'écran « Pour toi » montrent (`OBJECTIFS.md`, 9.4 c).
 * Tout est compté et écrit ici : les écrans ne font que dessiner.
 *
 * Un produit fermé perd sa marque, son nom et sa fiche ICI : ni l'écran ni le lecteur
 * d'écran ne peuvent les dire. Le nombre annoncé est celui des produits montrés.
 *
 * Pur, essayé dans `lib/__tests__/goalView.test.ts`.
 */
import type {
  GoalCardState,
  GoalFlagged,
  GoalGroupView,
  GoalHonest,
  GoalMine,
  GoalOffer,
  GoalRow,
  GoalScreenState,
  GoalTile,
  GoalWants,
} from '@/lib/goals/contract'
import { allPicks, countOf, FEW, goalsTicked, startPicks, type GoalPicks } from '@/lib/goals/find'
import type { MyGoalProduct } from '@/lib/goals/mine'
import { goalsAsked, mineOf, type GoalNeeds, type Need } from '@/lib/goals/needs'
import type { GoalPick } from '@/lib/goals/pick'
import { USES } from '@/lib/goals/uses'
import {
  cardButton,
  chooseTitle,
  countLabel,
  coveredTitle,
  enoughLine,
  flaggedSaid,
  flaggedTitle,
  foundTitle,
  GOAL_CARD,
  HONEST_TITLE,
  honestLines,
  openButton,
  proofLine,
  startLines,
  startTitle,
  suitsLine,
  WANTS,
  wantsTitle,
  withoutLabel,
} from '@/lib/goals/words'
import { canonicalCode } from '@/lib/history/codes'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { draftFromProfile, skinRead } from '@/lib/offer/profileDraft'
import { asCatalogProduct } from '@/lib/onboarding/alternative'
import type { ScannedProduct } from '@/lib/onboarding/draft'
import { capital } from '@/lib/utils/capital'

export interface GoalFacts {
  found: GoalPicks
  premium: boolean
  mine: readonly MyGoalProduct[]
  /** Ceux qu'elle a déjà vus en entier (`givenEans`). */
  given: ReadonlySet<string>
  /** « ta peau mixte » (`skinOf`). */
  skin: string | null
  /** `avoidedNames` : `null` = rien évité, vide = trop long à citer. */
  avoided: readonly string[] | null
  /** Le « Couvert » de sa routine, calculé par l'IA, dit qu'un objectif ne l'est pas. */
  aiSaysNo: boolean
}

const codeOf = (ean: string): string => canonicalCode(ean) ?? ean

/** Les remplaçants déjà montrés en entier : pris dans l'appli, ou vus dans le parcours. */
export function givenEans(preferences: unknown): ReadonlySet<string> {
  const prefs = (preferences ?? {}) as {
    replacement_given?: Record<string, unknown> | null
    onboarding?: { better?: { ean?: unknown } | null } | null
  }
  const all = [...Object.values(prefs.replacement_given ?? {}), prefs.onboarding?.better?.ean]
  return new Set(all.filter((e): e is string => typeof e === 'string').map(codeOf))
}

const NOBODY: ScannedProduct = { ean: null, brand: null, name: '', imageUrl: null, ingredientsText: '', score: null, scoreLabel: null }

/** La peau que le calcul lit pour ce qu'elle cherche. `null` : pas dite, ou seulement les cheveux. */
export function skinOf(preferences: unknown, needs: readonly Need[]): string | null {
  const zones = needs.map((n) => n.zone)
  if (!zones.some((z) => z !== 'cheveux')) return null
  const bodyOnly = zones.every((z) => z === 'corps' || z === 'cheveux')
  return skinRead(draftFromProfile(preferences, NOBODY), { name: bodyOnly ? 'Lait corps' : 'Crème', category: null })
}

const rowOf = ({ key, label }: Need): GoalRow => ({ key, label })
const isTicked = (found: GoalPicks | null, key: string): boolean => found !== null && allPicks(found).some((p) => p.ticks[key])
const isFew = (found: GoalPicks | null): boolean => found !== null && found.start.length > 0 && found.start.length <= FEW

export function goalWants(needs: GoalNeeds, found: GoalPicks | null): GoalWants {
  const item = (key: string, label: string, ticked = false) => ({ key, label, ticked })
  return {
    title: wantsTitle(needs.chosen),
    items: [
      ...needs.list.map((n) => item(n.key, n.label, isTicked(found, n.key))),
      ...needs.unsure.map((name, i) => item(`unsure:${i}`, name)),
      ...needs.unread.map((u, i) => item(`unread:${i}`, capital(u.words))),
      ...(needs.fewer ? [item('fewer', WANTS.fewer, isFew(found))] : []),
      // Tout ce qu'on propose a quatre étoiles ou plus.
      ...(needs.clean ? [item('clean', WANTS.clean, found !== null && countOf(found) > 0)] : []),
    ],
  }
}

export function goalHonest(needs: GoalNeeds, found: GoalPicks | null): GoalHonest | null {
  const lines = honestLines({
    unsure: needs.unsure,
    unread: needs.unread,
    notFound: found ? needs.list.filter((n) => !isTicked(found, n.key)).map((n) => n.label) : [],
  })
  return lines.length > 0 ? { title: HONEST_TITLE, lines } : null
}

function tiler(f: GoalFacts): (p: GoalPick) => GoalTile {
  const hers = new Set(f.mine.flatMap((m) => (m.ean ? [codeOf(m.ean)] : [])))
  return (p) => {
    const owned = hers.has(codeOf(p.ean))
    const closed = !f.premium && !owned && !f.given.has(codeOf(p.ean))
    return {
      ean: p.ean,
      kind: p.kind,
      closed,
      brand: closed ? null : p.brand,
      name: closed ? null : p.name,
      imageUrl: p.imageUrl,
      score: p.score,
      note: p.note,
      levels: p.ticks,
      owned,
      product: closed ? null : productOf(p),
    }
  }
}

const productOf = (p: GoalPick) => asCatalogProduct({ ...p, label: '', tone: 'vert', goodPoints: [], promise: null })

/** Les mots de ses souhaits pour lesquels il y a au moins un produit, et leurs zones. */
const servedBy = (found: GoalPicks) => {
  const served = found.needs.list.filter((n) => isTicked(found, n.key))
  return { mine: mineOf(served), zones: [...new Set(served.map((n) => n.zone))] }
}

const titleOf = (found: GoalPicks) =>
  foundTitle({ n: countOf(found), chosen: found.needs.chosen, ...goalsTicked(found), ...servedBy(found) })

/** Chacun de ses souhaits est déjà coché par un produit de sa routine qui lui va. */
function isCovered({ found: { needs }, mine, aiSaysNo }: GoalFacts): boolean {
  if (aiSaysNo || needs.unsure.length + needs.unread.length > 0 || needs.fewer || needs.clean) return false
  const good = mine.filter((m) => m.score >= GOOD_FOR_YOU && !m.avoided)
  return needs.list.length > 0 && needs.list.every((n) => good.some((m) => m.levels[n.key]))
}

/** Rien de donné : la carte propose de choisir. */
export const chooseCard = (): GoalCardState => ({ kind: 'choose', title: chooseTitle(), hook: null, tiles: [], ...GOAL_CARD.choose })

export function goalCard(f: GoalFacts): GoalCardState {
  const { found } = f
  const n = countOf(found)
  if (n === 0) return { kind: 'none' }
  const { needs } = found
  if (isCovered(f)) {
    const title = coveredTitle({ chosen: needs.chosen, asked: goalsAsked(needs), mine: mineOf(needs.list) })
    return { kind: 'covered', title, hook: null, tiles: [], ...GOAL_CARD.covered }
  }
  const start = startPicks(found)
  const rest = allPicks(found).filter((p) => !start.includes(p))
  return {
    kind: 'found',
    title: titleOf(found),
    sub: suitsLine({ n, skin: f.skin, zones: servedBy(found).zones, avoided: f.avoided }),
    hook: enoughLine({ n, s: start.length, chosen: needs.chosen, ...goalsTicked(found) }),
    button: cardButton(n, f.premium),
    tiles: [...start, ...rest].map(tiler(f)),
  }
}

/** Ce que Premium ouvrirait : compté sur ce qui est fermé à l'écran. */
function offerOf(tiles: readonly GoalTile[]): GoalOffer | null {
  const closed = tiles.filter((t) => t.closed)
  if (closed.length === 0) return null
  const others = closed.length < tiles.length
  return {
    button: openButton(closed.length, others),
    count: closed.length,
    best: Math.max(...closed.map((t) => t.score)),
    others,
  }
}

/** « Le tien » : le moins bien noté de ses produits du même usage, celui qui a le plus à gagner. */
function mineFor(mine: readonly MyGoalProduct[], use: MyGoalProduct['use']): GoalMine | null {
  const [worst] = mine.filter((m) => m.use === use).sort((a, b) => a.score - b.score)
  if (!worst) return null
  const { use: _use, ...rest } = worst
  return rest
}

export function goalScreen(f: GoalFacts): GoalScreenState {
  const { found } = f
  const { needs } = found
  const wants = goalWants(needs, found)
  const honest = goalHonest(needs, found)
  const n = countOf(found)
  if (n === 0) return { kind: 'empty', wants, honest }

  const tile = tiler(f)
  const ticked = { chosen: needs.chosen, ...goalsTicked(found) }
  const start = startPicks(found)
  const groups = found.groups.map((g): GoalGroupView => {
    const all = g.picks.map(tile)
    const picks = [...all.filter((t) => t.owned), ...all.filter((t) => !t.owned)]
    return {
      use: g.use,
      title: USES[g.use].title,
      count: countLabel(picks.length),
      rows: needs.list.filter((need) => g.needs.includes(need.key)).map(rowOf),
      without: withoutLabel(f.avoided),
      // Le sien est déjà là, en premier : pas deux fois.
      mine: picks[0]?.owned ? null : mineFor(f.mine, g.use),
      picks,
    }
  })
  const flagged = found.flagged.map((p): GoalFlagged => {
    const his = needs.list.filter((need) => p.ticks[need.key])
    return {
      ean: p.ean,
      brand: p.brand,
      name: p.name,
      imageUrl: p.imageUrl,
      said: flaggedSaid({ chosen: needs.chosen, ticked: his.length, asked: ticked.asked, mine: mineOf(his) }),
      why: p.why,
      score: p.score < GOOD_FOR_YOU ? p.score : null,
      product: productOf(p),
    }
  })
  return {
    kind: 'ready',
    view: {
      title: titleOf(found),
      proof: proofLine(found.looked, found.avoided),
      wants,
      start: {
        title: startTitle(start.length),
        items: start.map((p) => ({
          tile: tile(p),
          ticks: needs.list.flatMap((need) => {
            const level = p.ticks[need.key]
            return level ? [{ ...rowOf(need), level }] : []
          }),
        })),
        notes: startLines({ ...ticked, s: start.length, clean: needs.clean, simple: needs.fewer && isFew(found) }),
      },
      groups,
      flagged: flagged.length > 0 ? { title: flaggedTitle(flagged.length), items: flagged } : null,
      honest,
      offer: offerOf(groups.flatMap((g) => g.picks)),
      count: n,
    },
  }
}
