/**
 * Le choix (`OBJECTIFS.md`) : parmi de vrais produits, ceux qui lui vont ET cochent ce
 * qu'elle veut. Aucune IA. Le score est celui de sa fiche (`compatFor`), la preuve celle
 * du verdict (`lib/goals/proof.ts`), ce qu'elle évite écarté deux fois (texte, puis
 * familles de chaque ingrédient lu).
 *
 * Ce qui ne passe jamais : moins de 70, quelque chose qu'elle évite, du rétinol (il peut
 * irriter, et on l'évite enceinte), un interdit, un nom fait pour quelqu'un d'autre, une
 * langue qu'elle ne lit pas.
 *
 * Pur, essayé dans `lib/__tests__/goalPick.test.ts`.
 */
import type { ExclusionSet } from '@/lib/analysis/alternativesFilter'
import { productMatchesExclusion } from '@/lib/analysis/alternativesFilter'
import { brandHouse, isFamousBrand } from '@/lib/catalog/knownBrands'
import { hasCleanPhoto } from '@/lib/catalog/photo'
import { isForOtherSkin, isSameUse, kindOf } from '@/lib/catalog/sameUse'
import { MIN_NOTE, type Candidate } from '@/lib/goals/candidates'
import type { Look, Need } from '@/lib/goals/needs'
import { levelOf, type Level } from '@/lib/goals/proof'
import { needsOf, USES, type Use } from '@/lib/goals/uses'
import { RETINOID_SLUGS } from '@/lib/inci/activesDictionary'
import { readInciList } from '@/lib/inci/list'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { compatFor, containsAvoided, isFrenchEan, isShowable, readsInFrench } from '@/lib/onboarding/alternative'
import { saysAvoided } from '@/lib/onboarding/compat'
import type { OnboardingDraft } from '@/lib/onboarding/draft'
import type { IngredientRead } from '@/lib/onboarding/productLookup'
import { bannedIn, type Ing } from '@/lib/onboarding/promise'

/** Les coches d'un produit, par objectif. Absent : rien de connu. */
export type Ticks = Record<string, Level>

export interface GoalPick {
  ean: string
  brand: string | null
  name: string
  imageUrl: string | null
  /** Note de sa composition, sur 20 : ses étoiles. */
  note: number | null
  /** Sa compatibilité avec elle, en %. */
  score: number
  /** « Crème », « Sérum » : ce que c'est, même quand son nom est caché. */
  kind: string
  use: Use
  ticks: Ticks
  /** Pour ouvrir sa fiche. */
  ingredientsText: string | null
}

/** Il coche beaucoup, mais pas pour elle. `why` : la raison, comme sur sa fiche. */
export interface FlaggedPick extends GoalPick {
  why: string
}

export interface GoalGroup {
  use: Use
  /** Les lignes de la comparaison. */
  needs: string[]
  picks: GoalPick[]
}

/** Comparés au plus, par usage : trois côte à côte, puis les trois suivants. */
export const PICKS_MAX = 6
/** Listes vraiment lues, par usage. */
const READ_MAX = 14
const FLAG_READ = 4
export const FLAG_MAX = 2

// ── Ce qu'on ne lit même pas ─────────────────────────────────────────────

const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

/** Une fiche polonaise, tchèque, turque ou allemande au code français. */
const FOREIGN = /[łśżźćńąęőűščřžýěůđğşıæøå]|nacht|gesicht|pflege|feucht|creme de dia|noche|giorno|notte/i
/** Un coffret, ou une routine entière vendue sous un nom. */
const SEVERAL = /\b(ma routine|routine|programme|coffret|pack)\b/
const SIZE = /(\d+(?:[.,]\d+)?)\s?(?:ml|g|gr)\b/i
/** En dessous, c'est un format d'essai. Un soin ciblé se vend parfois en 15 ml. */
const SMALL: Partial<Record<Use, number>> = { creme: 20, corps: 50, shampooing: 75, cheveux: 30, soleil: 25 }

/** Ce qu'un nom dit viser. Si elle ne l'a pas demandé, il n'est pas pour elle. */
const AIMED: readonly [Look, RegExp][] = [
  ['age', /anti-?\s?(age|rides?)|\brides?\b|\blift|fermete|raffermi/],
  ['imperfections', /imperfection|\bacne|anti-?\s?boutons/],
  ['eclat', /anti-?\s?taches?|depigment/],
  ['apaise', /anti-?\s?rougeurs?/],
  ['pellicules', /pellicul|squam/],
  ['gras', /\bgras\b|sebo/],
  ['boucles', /boucl|\bfrises?\b|crepu|\bafro|\blocks/],
]
/** Jamais proposé : on ne promet rien contre la chute, et la couleur est une autre question. */
const HAIR_NEVER = /chute|colore|blond|dejaun|\bgris\b|\bblancs\b|meches/

export interface Wanted {
  needs: readonly Need[]
  /** Sa peau, pour ne pas lui proposer celle de l'autre. */
  skin: 'seche' | 'grasse' | null
}

/** Une fiche qu'on peut lui montrer, qui sert à la même chose et ne s'adresse pas à quelqu'un d'autre. */
export function isForHer(p: Candidate, use: Use, like: string, wanted: Wanted): boolean {
  const name = fold(p.name ?? '')
  if (!isShowable(p) || (p.score ?? 0) < MIN_NOTE) return false
  if (FOREIGN.test(p.name ?? '') || !readsInFrench(p) || SEVERAL.test(name)) return false
  const size = Number(SIZE.exec(p.name ?? '')?.[1]?.replace(',', '.') ?? NaN)
  if (size < (SMALL[use] ?? 0)) return false
  if (!isSameUse(p, { name: like, ingredientsText: null, category: p.category })) return false
  const { zone } = USES[use]
  const asked = wanted.needs.filter((n) => n.zone === zone).map((n) => n.look)
  if (AIMED.some(([look, re]) => re.test(name) && !asked.includes(look))) return false
  if (zone === 'cheveux' && (HAIR_NEVER.test(name) || (asked.includes('boucles') && /\bliss/.test(name)))) return false
  return zone !== 'visage' || !isForOtherSkin(p.name, wanted.skin)
}

// ── Première lecture, sur le texte ───────────────────────────────────────

/** La liste telle qu'elle est écrite, sans demander à la base : assez pour choisir laquelle lire. */
const rough = (text: string | null): Ing[] =>
  readInciList(text ?? '').map((t, i) => ({
    position: i + 1,
    slug: fold(t.normalized).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    name: t.raw,
    tags: [],
  }))

const described = (p: Candidate) => ({ name: p.name ?? '', category: p.category })

function ticksOf(p: Candidate, needs: readonly Need[], list: readonly Ing[]): Ticks {
  const ticks: Ticks = {}
  for (const n of needs) {
    const level = levelOf(n.look, described(p), list)
    if (level > 0) ticks[n.key] = level
  }
  return ticks
}

/** Un objectif de plus compte plus que tout ; deux coches, un peu plus qu'une. */
const worth = (ticks: Ticks): number => Object.values(ticks).reduce<number>((sum, l) => sum + (l === 2 ? 38 : 30), 0)

/** Une marque qu'elle connaît, une photo nette, un produit vendu ici : elle le trouvera. */
const appeal = (p: Pick<Candidate, 'ean' | 'brand' | 'imageUrl'>): number =>
  (isFamousBrand(p.brand) ? 20 : 8) + (hasCleanPhoto(p.imageUrl) ? 12 : 0) + (isFrenchEan(p.ean) ? 8 : 0)

const RETINOL = /^retin|retinoate$/
const hasRetinol = (list: readonly Ing[]): boolean =>
  list.some((i) => RETINOID_SLUGS.includes(i.slug ?? '') || RETINOL.test(i.slug ?? '') || i.tags.includes('retinoides'))

/** Les premiers, avec au plus `each` produits d'une même maison : cinq pots d'une gamme ne font pas cinq pistes. */
function spread<T extends { p: Candidate }>(rows: readonly T[], each: number, max: number): T[] {
  const houses = new Map<string, number>()
  const out: T[] = []
  for (const row of rows) {
    const house = brandHouse(row.p.brand)
    const n = (houses.get(house) ?? 0) + 1
    if (n > each) continue
    houses.set(house, n)
    out.push(row)
    if (out.length >= max) break
  }
  return out
}

export interface Shortlist {
  use: Use
  toRead: Candidate[]
  /** Cochent beaucoup, et contiennent ce qu'elle évite. */
  toFlag: Candidate[]
  /** Produits faits pour ça dont la liste a été lue, et parmi eux ceux qui contiennent ce qu'elle évite. */
  looked: number
  avoided: number
}

/** Les listes à lire vraiment. `rows` : tout ce que ses rayons ont donné, avec le nom de référence du leur. */
export function shortlistFor(
  use: Use,
  rows: readonly { p: Candidate; like: string }[],
  wanted: Wanted,
  exclusion: ExclusionSet,
): Shortlist {
  const needs = needsOf(use, wanted.needs)
  const good: { p: Candidate; rank: number }[] = []
  const bad: { p: Candidate; rank: number; ticked: number }[] = []
  let looked = 0
  let avoided = 0
  for (const { p, like } of rows) {
    if (!isForHer(p, use, like, wanted)) continue
    looked++
    const contains = productMatchesExclusion(p.ingredientsText ?? '', exclusion)
    if (contains) avoided++
    const list = rough(p.ingredientsText)
    if (hasRetinol(list)) continue
    const ticks = ticksOf(p, needs, list)
    const ticked = Object.keys(ticks).length
    if (ticked === 0) continue
    const rank = worth(ticks) + (p.score ?? 0) * 2 + appeal(p)
    if (!contains) good.push({ p, rank })
    else if (isFamousBrand(p.brand)) bad.push({ p, rank, ticked })
  }
  const byRank = (a: { rank: number }, b: { rank: number }) => b.rank - a.rank
  // « Il coche beaucoup » : tout ce qu'elle cherche ici, ou presque.
  const many = Math.max(1, needs.length - 1)
  return {
    use,
    // Deux par marque : le deuxième prend la place du premier quand sa liste, vraiment lue, ne va pas.
    toRead: spread(good.sort(byRank), 2, READ_MAX).map(({ p }) => p),
    toFlag: spread(bad.filter((b) => b.ticked >= many).sort(byRank), 1, FLAG_READ).map(({ p }) => p),
    looked,
    avoided,
  }
}

// ── Deuxième lecture, ingrédient par ingrédient ──────────────────────────

const KIND: Record<string, string> = {
  'apres-shampooing': 'Après-shampooing',
  shampooing: 'Shampooing',
  serum: 'Sérum',
  masque: 'Masque',
  baume: 'Baume',
  huile: 'Huile',
  lait: 'Lait',
}
const KIND_OF_USE: Record<Use, string> = {
  creme: 'Crème',
  cible: 'Soin',
  shampooing: 'Shampooing',
  cheveux: 'Soin',
  corps: 'Soin',
  soleil: 'Solaire',
}
export const kindLabel = (name: string, use: Use): string =>
  use === 'soleil' || use === 'shampooing' ? KIND_OF_USE[use] : (KIND[kindOf(name) ?? ''] ?? KIND_OF_USE[use])

/**
 * `null` : rien à en dire (liste illisible, sans note, qui ne coche rien une fois vraiment
 * lue, ou dont la vérification pourrait donner un autre score que celui-ci).
 */
function judge(p: Candidate, use: Use, needs: readonly Need[], draft: OnboardingDraft, read: IngredientRead | null) {
  if (!read?.ok || bannedIn(read.list) || hasRetinol(read.list)) return null
  const ticks = ticksOf(p, needs, read.list)
  if (Object.keys(ticks).length === 0) return null
  const compat = compatFor(draft, { name: p.name ?? '', score: p.score, category: p.category }, read)
  if (!compat?.personal || !compat.sure) return null
  const pick: GoalPick = {
    ean: p.ean,
    brand: p.brand?.trim() || null,
    name: p.name?.trim() ?? '',
    imageUrl: p.imageUrl,
    note: compat.note,
    score: compat.score,
    kind: kindLabel(p.name ?? '', use),
    use,
    ticks,
    ingredientsText: p.ingredientsText,
  }
  return { p, pick, compat, clean: !containsAvoided(read.matches, draft) && !compat.badPoints.some(saysAvoided) }
}

export interface Judged {
  group: GoalGroup | null
  flagged: FlaggedPick[]
}

/** `read` : chaque liste, telle que la base l'a lue. `draftFor` : ses réponses, pour ce produit. */
export function judgeUse(
  short: Shortlist,
  wanted: Wanted,
  draftFor: (p: Candidate) => OnboardingDraft,
  read: (p: Candidate) => IngredientRead | null,
): Judged {
  const { use } = short
  const needs = needsOf(use, wanted.needs)
  const look = (p: Candidate) => judge(p, use, needs, draftFor(p), read(p))
  const known = <T>(v: T | null): v is T => v !== null

  const good = short.toRead
    .map(look)
    .filter(known)
    .filter((j) => j.clean && j.pick.score >= GOOD_FOR_YOU && (j.pick.note ?? 0) >= MIN_NOTE)
    .map((j) => ({ ...j, rank: worth(j.pick.ticks) + j.pick.score + appeal(j.p) }))
    .sort((a, b) => b.rank - a.rank)
  const picks = spread(good, 1, PICKS_MAX).map((g) => g.pick)

  const flagged = short.toFlag
    .map(look)
    .filter(known)
    // Le texte a cru en voir, la lecture dit que non : rien à signaler.
    .filter((j) => !j.clean && j.compat.badPoints.some(saysAvoided))
    .map((j) => ({ ...j.pick, why: j.compat.badPoints.find(saysAvoided) as string }))
    .sort((a, b) => Object.keys(b.ticks).length - Object.keys(a.ticks).length)

  return { group: picks.length > 0 ? { use, needs: needs.map((n) => n.key), picks } : null, flagged }
}

// ── Par lesquels commencer ───────────────────────────────────────────────

/** Toutes les façons d'en prendre `k`, dans l'ordre. */
function* combos<T>(items: readonly T[], k: number, from = 0): Generator<T[]> {
  if (k === 0) {
    yield []
    return
  }
  for (let i = from; i <= items.length - k; i++) for (const rest of combos(items, k - 1, i + 1)) yield [items[i], ...rest]
}

/**
 * Le plus petit nombre de produits qui coche le plus d'objectifs, zone par zone. À nombre
 * égal, ceux qui sont le plus haut dans leur comparaison, et pas deux qui servent pareil.
 */
export function smallestSet(groups: readonly GoalGroup[], needs: readonly Need[]): GoalPick[] {
  const out: GoalPick[] = []
  for (const zone of [...new Set(groups.map((g) => USES[g.use].zone))]) {
    const rows = groups.filter((g) => USES[g.use].zone === zone).flatMap((g) => g.picks.map((pick, at) => ({ pick, at })))
    const reachable = needs.filter((n) => n.zone === zone && rows.some((r) => r.pick.ticks[n.key]))
    const covers = (set: readonly { pick: GoalPick }[]) => reachable.every((n) => set.some((r) => r.pick.ticks[n.key]))
    const cost = (set: readonly { pick: GoalPick; at: number }[]) =>
      set.reduce((sum, r) => sum + r.at, 0) + (new Set(set.map((r) => r.pick.use)).size < set.length ? PICKS_MAX : 0)
    for (let k = 1; k <= Math.min(rows.length, reachable.length); k++) {
      const best = [...combos(rows, k)].filter(covers).sort((a, b) => cost(a) - cost(b))[0]
      if (!best) continue
      out.push(...best.map((r) => r.pick))
      break
    }
  }
  return out
}
