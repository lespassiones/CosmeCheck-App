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
import { needLevel, type Level } from '@/lib/goals/proof'
import { looksOf, needsOf, USES, type Use } from '@/lib/goals/uses'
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
const READ_MAX = 12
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
const SMALL: Partial<Record<Use, number>> = { creme: 20, cible: 15, corps: 50, shampooing: 75, cheveux: 30, soleil: 25 }
/** Au-dessus, c'est un pot pour le corps rangé au visage. */
const BIG: Partial<Record<Use, number>> = { creme: 100, cible: 100 }

/** Du rétinol, une maladie, un enfant : jamais proposé, quoi que dise sa note. */
const NEVER =
  /retr?in|keratose|actinique|eczema|psoria|dermatite|couperose|rosacee|mycose|cicatri|\bmed\b|\bkids?\b|\w+kids\b|\benfants?\b|\bbebes?\b|\bbaby\b|\bjunior\b|nourrisson|pediatr|\bmamans?\b/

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
const HAIR_NEVER = /chute|colore|blond|dejaun|\bgris\b|\bblancs\b|meches|\bcouleurs?\b|\bcolor\b|reflets?/

export interface Wanted {
  needs: readonly Need[]
  /** Sa peau, pour ne pas lui proposer celle de l'autre. */
  skin: 'seche' | 'grasse' | null
}

/** Une fiche qu'on peut lui montrer, qui sert à la même chose et ne s'adresse pas à quelqu'un d'autre. */
export function isForHer(p: Candidate, use: Use, like: string, wanted: Wanted): boolean {
  const name = fold(p.name ?? '')
  if (!isShowable(p) || (p.score ?? 0) < MIN_NOTE) return false
  if (FOREIGN.test(p.name ?? '') || !readsInFrench(p) || SEVERAL.test(name) || NEVER.test(name)) return false
  const size = Number(SIZE.exec(p.name ?? '')?.[1]?.replace(',', '.') ?? NaN)
  // Pas de taille dans le nom : il passe.
  if (size < (SMALL[use] ?? 0) || size > (BIG[use] ?? Infinity)) return false
  if (!isSameUse(p, { name: like, ingredientsText: null, category: p.category })) return false
  const { zone } = USES[use]
  const asked = wanted.needs.filter((n) => n.zone === zone).flatMap(looksOf)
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
    const level = needLevel(n, described(p), list)
    if (level > 0) ticks[n.key] = level
  }
  return ticks
}

/** Un objectif de plus compte plus que tout ; deux coches, un peu plus qu'une. */
const worth = (ticks: Ticks): number => Object.values(ticks).reduce<number>((sum, l) => sum + (l === 2 ? 38 : 30), 0)

/** Une marque qu'elle connaît, une photo nette, un produit vendu ici : elle le trouvera. */
const appeal = (p: Pick<Candidate, 'ean' | 'brand' | 'name' | 'imageUrl'>): number =>
  (isFamousBrand(p.brand) ? 20 : 8) + (hasCleanPhoto(p.imageUrl) ? 12 : 0) + (isFrenchEan(p.ean) ? 8 : 0) - (isEnglish(p.name) ? 15 : 0)

const ENGLISH = /\b(night|day|care|skin|face|cream|toner|moisturi[sz]er|spot|hair|scalp|with|and)\b/
const FRENCH =
  /\b(creme|soin|serum|gel|baume|lait|huile|shampo+ing|masque|apres|fluide|emulsion|peaux?|cheveux|visage|hydratante?|nuit|jour|eau|solaire)\b/
/** Vendu ici, mais son nom est tout en anglais : il passe après les autres. */
export const isEnglish = (name: string | null): boolean => ENGLISH.test(fold(name ?? '')) && !FRENCH.test(fold(name ?? ''))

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

/** Ce que la première lecture retient d'un produit. `null` : pas pour elle, il ne compte même pas. */
export interface Sorted {
  p: Candidate
  rank: number
  ticked: number
  /** Il contient ce qu'elle évite. */
  contains: boolean
}

export function sortOne(use: Use, p: Candidate, like: string, wanted: Wanted, exclusion: ExclusionSet): Sorted | null {
  if (!isForHer(p, use, like, wanted)) return null
  const contains = productMatchesExclusion(p.ingredientsText ?? '', exclusion)
  const list = rough(p.ingredientsText)
  const ticks = hasRetinol(list) ? {} : ticksOf(p, needsOf(use, wanted.needs), list)
  return { p, contains, ticked: Object.keys(ticks).length, rank: worth(ticks) + (p.score ?? 0) * 2 + appeal(p) }
}

/** « Il coche beaucoup » : tout ce qu'elle cherche ici, ou presque. Un sur deux, ce n'est pas beaucoup. */
const manyOf = (needs: readonly Need[]): number => (needs.length === 1 ? 1 : Math.max(2, needs.length - 1))

/** Les listes à lire vraiment. `rows` : tout ce que ses rayons ont donné, trié par `sortOne`. */
export function shortlistFor(use: Use, rows: readonly (Sorted | null)[], wanted: Wanted): Shortlist {
  const many = manyOf(needsOf(use, wanted.needs))
  const seen = rows.filter((r): r is Sorted => r !== null)
  const ranked = seen.filter((r) => r.ticked > 0).sort((a, b) => b.rank - a.rank)
  const good = ranked.filter((r) => !r.contains)
  const bad = ranked.filter((r) => r.contains && r.ticked >= many && isFamousBrand(r.p.brand))
  return {
    use,
    // Deux par marque : le deuxième prend la place du premier quand sa liste, vraiment lue, ne va pas.
    toRead: spread(good, 2, READ_MAX).map(({ p }) => p),
    toFlag: spread(bad, 1, FLAG_READ).map(({ p }) => p),
    looked: seen.length,
    avoided: seen.filter((r) => r.contains).length,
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

/** Un produit vraiment lu, et son score. */
export interface Judgement {
  p: Candidate
  pick: GoalPick
  clean: boolean
  badPoints: readonly string[]
}

/**
 * `null` : rien à en dire (liste illisible, sans note, qui ne coche rien une fois vraiment
 * lue). `'unsure'` : sa fiche pourrait donner un autre score que l'emballage. Si elle existe
 * déjà, on la lit ; sinon on ne l'annonce pas.
 */
export function judgeOne(
  p: Candidate,
  use: Use,
  wanted: Wanted,
  draft: OnboardingDraft,
  read: IngredientRead | null,
): Judgement | 'unsure' | null {
  if (!read?.ok || bannedIn(read.list) || hasRetinol(read.list)) return null
  const compat = compatFor(draft, { name: p.name ?? '', score: p.score, category: p.category }, read)
  if (!compat?.personal) return null
  if (!compat.sure) return 'unsure'
  const ticks = ticksOf(p, needsOf(use, wanted.needs), read.list)
  if (Object.keys(ticks).length === 0) return null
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
  const clean = !containsAvoided(read.matches, draft) && !compat.badPoints.some(saysAvoided)
  return { p, pick, clean, badPoints: compat.badPoints }
}

export interface Judged {
  group: GoalGroup | null
  flagged: FlaggedPick[]
}

/** Il contient ce qu'elle évite. Sinon, c'est son score qui ne va pas. */
export const isAvoided = (f: FlaggedPick): boolean => saysAvoided(f.why)

const avoidedFirst = (a: FlaggedPick, b: FlaggedPick): number => Number(isAvoided(b)) - Number(isAvoided(a))

/** La comparaison d'un usage, et ce qu'on y signale. */
export function judgeUse(use: Use, wanted: Wanted, read: readonly Judgement[]): Judged {
  const needs = needsOf(use, wanted.needs)
  const good = read
    .filter((j) => j.clean && j.pick.score >= GOOD_FOR_YOU && (j.pick.note ?? 0) >= MIN_NOTE)
    .map((j) => ({ ...j, rank: worth(j.pick.ticks) + j.pick.score + appeal(j.p) }))
    .sort((a, b) => b.rank - a.rank)
  const picks = spread(good, 1, PICKS_MAX).map((g) => g.pick)

  const ticked = (p: GoalPick) => Object.keys(p.ticks).length
  const flagged = read
    .filter((j) => isFamousBrand(j.p.brand) && ticked(j.pick) >= manyOf(needs))
    .flatMap((j): FlaggedPick[] => {
      const why = j.clean ? (j.pick.score < GOOD_FOR_YOU ? j.badPoints[0] : undefined) : j.badPoints.find(saysAvoided)
      return why ? [{ ...j.pick, why }] : []
    })
    .sort((a, b) => avoidedFirst(a, b) || ticked(b) - ticked(a))

  return { group: picks.length > 0 ? { use, needs: needs.map((n) => n.key), picks } : null, flagged }
}

/** Un de chaque usage d'abord : deux crèmes au parfum n'apprennent rien de plus qu'une. */
export function pickFlagged(byUse: readonly FlaggedPick[][]): FlaggedPick[] {
  const firsts = byUse.flatMap((list) => list.slice(0, 1))
  const rest = byUse.flatMap((list) => list.slice(1))
  return [...firsts, ...rest].sort(avoidedFirst).slice(0, FLAG_MAX)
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
