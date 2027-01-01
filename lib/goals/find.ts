/**
 * La recherche entière (`OBJECTIFS.md`) : ses réponses, les rayons, les listes, le choix.
 *
 *   1. `readNeeds`  : ce qu'elle veut. Sans accord santé, rien ne part ;
 *   2. les rayons qui peuvent y répondre, et eux seuls (`lib/goals/uses.ts`) ;
 *   3. première lecture sur le texte : on écarte ce qu'elle évite, et on le compte ;
 *   4. deuxième lecture, ingrédient par ingrédient, pour une centaine au plus ;
 *   5. son score sur chacun, les coches, la comparaison, et par lesquels commencer.
 *
 * Ce qui est annoncé est ce qui s'ouvre : `countOf` compte la comparaison, rien d'autre.
 */
import { buildExclusionSet } from '@/lib/analysis/alternativesFilter'
import { avoidFor } from '@/lib/analysis/refusedWords'
import { catalogSource, type Candidate, type GoalSource } from '@/lib/goals/candidates'
import { goalsAsked, readNeeds, type GoalNeeds } from '@/lib/goals/needs'
import { FLAG_MAX, judgeUse, shortlistFor, smallestSet, type FlaggedPick, type GoalGroup, type GoalPick, type Shortlist, type Wanted } from '@/lib/goals/pick'
import { aislesOf, USE_ORDER, type Use } from '@/lib/goals/uses'
import { draftFromProfile } from '@/lib/offer/profileDraft'
import type { OnboardingDraft } from '@/lib/onboarding/draft'
import { draftRestrictionFamilies } from '@/lib/onboarding/buildPreferences'

export interface GoalPicks {
  needs: GoalNeeds
  groups: GoalGroup[]
  /** Par lesquels commencer, dans l'ordre : leurs codes. */
  start: string[]
  flagged: FlaggedPick[]
  looked: number
  avoided: number
  /** Un rayon n'a pas répondu : tout ce qui est là est vrai, mais on recherchera plus tôt. */
  partial: boolean
}

/** Au-delà, on n'attend plus : la carte se tait, l'écran propose de réessayer. */
const TIMEOUT_MS = 20_000
/** Entre deux paquets, l'appli reprend la main : rien ne se fige pendant la recherche. */
const BATCH = 25
const breathe = (): Promise<void> => new Promise((done) => setTimeout(done, 0))

const SPOTS = ['acne', 'exces_sebum', 'pores_dilates']

/** La peau de son visage, pour ne pas lui proposer un « peaux grasses » quand la sienne est sèche. */
function skinSide(draft: OnboardingDraft): Wanted['skin'] {
  if (draft.concerns.some((c) => SPOTS.includes(c)) || draft.skinTest === 'grasse' || draft.skinTest === 'mixte') return 'grasse'
  return draft.skinTest === 'seche' ? 'seche' : null
}

const asProduct = (p: Candidate) => ({
  ean: p.ean,
  brand: p.brand,
  name: p.name ?? '',
  imageUrl: p.imageUrl,
  ingredientsText: p.ingredientsText ?? '',
  score: p.score,
  scoreLabel: p.scoreLabel,
  category: p.category,
})

/** `null` : rien à chercher (pas d'accord santé, aucun objectif). Lève si aucun rayon n'a répondu. */
export async function searchGoals(preferences: unknown, source: GoalSource = catalogSource): Promise<GoalPicks | null> {
  const needs = readNeeds(preferences)
  if (!needs || needs.list.length === 0) return needs && goalsAsked(needs) > 0 ? nothing(needs) : null

  const empty = draftFromProfile(preferences, asProduct({ name: 'Crème', category: '' } as Candidate))
  const families = draftRestrictionFamilies(empty)
  const uses = USE_ORDER.map((use) => ({ use, aisles: aislesOf(use, needs.list) })).filter((u) => u.aisles.length > 0)
  const [names, shelves] = await Promise.all([
    families.length > 0 ? source.familyNames(families) : Promise.resolve([]),
    Promise.all(uses.map((u) => Promise.all(u.aisles.map((a) => source.shelf(a.shelf))))),
  ])
  const answered = shelves.flat()
  if (answered.every((rows) => rows === null)) throw new Error('objectifs : aucun rayon lu')

  const exclusion = buildExclusionSet({
    restrictions: { families, ingredients: empty.restrictionIngredients },
    familyIngredientNames: names,
    allergiesFreeform: avoidFor(preferences),
  })
  const wanted: Wanted = { needs: needs.list, skin: skinSide(empty) }

  const short: Shortlist[] = []
  for (const [i, { use, aisles }] of uses.entries()) {
    const seen = new Set<string>()
    const rows = aisles.flatMap((a, at) => (shelves[i][at] ?? []).map((p) => ({ p, like: a.like })))
    short.push(await inBatches(use, rows.filter(({ p }) => !seen.has(p.ean) && seen.add(p.ean)), wanted, exclusion))
  }

  const toRead = short.flatMap((s) => [...s.toRead, ...s.toFlag])
  const reads = await source.read(toRead.map((p) => p.ingredientsText ?? ''))
  const byEan = new Map(toRead.map((p, i) => [p.ean, reads[i]]))
  if (toRead.length > 0 && reads.every((r) => r === null)) throw new Error('objectifs : aucune liste lue')
  await breathe()

  const judged = short.map((s) =>
    judgeUse(s, wanted, (p) => draftFromProfile(preferences, asProduct(p)), (p) => byEan.get(p.ean) ?? null),
  )
  const groups = judged.flatMap((j) => j.group ?? [])
  return {
    needs,
    groups,
    start: smallestSet(groups, needs.list).map((p) => p.ean),
    flagged: pickFlagged(judged.map((j) => j.flagged)),
    looked: short.reduce((n, s) => n + s.looked, 0),
    avoided: short.reduce((n, s) => n + s.avoided, 0),
    partial: answered.some((rows) => rows === null) || reads.some((r) => r === null),
  }
}

const nothing = (needs: GoalNeeds): GoalPicks => ({ needs, groups: [], start: [], flagged: [], looked: 0, avoided: 0, partial: false })

/** Par paquets, puis rassemblés : un rayon de quatre cents listes ne fige pas l'écran. */
async function inBatches(
  use: Use,
  rows: readonly { p: Candidate; like: string }[],
  wanted: Wanted,
  exclusion: Parameters<typeof shortlistFor>[3],
): Promise<Shortlist> {
  const keep = new Set<string>()
  let looked = 0
  let avoided = 0
  for (let i = 0; i < rows.length; i += BATCH) {
    const part = shortlistFor(use, rows.slice(i, i + BATCH), wanted, exclusion)
    looked += part.looked
    avoided += part.avoided
    for (const p of [...part.toRead, ...part.toFlag]) keep.add(p.ean)
    await breathe()
  }
  const last = shortlistFor(use, rows.filter(({ p }) => keep.has(p.ean)), wanted, exclusion)
  return { ...last, looked, avoided }
}

/** Un de chaque usage d'abord : deux crèmes au parfum n'apprennent rien de plus qu'une. */
function pickFlagged(byUse: readonly FlaggedPick[][]): FlaggedPick[] {
  const firsts = byUse.flatMap((list) => list.slice(0, 1))
  const rest = byUse.flatMap((list) => list.slice(1))
  return [...firsts, ...rest].slice(0, FLAG_MAX)
}

/** La même recherche, qui ne dure jamais plus que `TIMEOUT_MS`. */
export function findGoalPicks(preferences: unknown, source?: GoalSource): Promise<GoalPicks | null> {
  let timer: ReturnType<typeof setTimeout>
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('objectifs : trop long')), TIMEOUT_MS)
  })
  return Promise.race([searchGoals(preferences, source), late]).finally(() => clearTimeout(timer))
}

// ── Ce qu'on en compte ───────────────────────────────────────────────────

export const allPicks = (found: GoalPicks): GoalPick[] => found.groups.flatMap((g) => g.picks)

/** Ce que Premium ouvre, compté. */
export const countOf = (found: GoalPicks): number => allPicks(found).length

/** Les produits par lesquels commencer, dans l'ordre. */
export function startPicks(found: GoalPicks): GoalPick[] {
  const picks = allPicks(found)
  return found.start.flatMap((ean) => picks.find((p) => p.ean === ean) ?? [])
}

/** Assez peu pour dire que sa routine reste simple. */
const FEW = 3

/** Les objectifs que ces produits cochent à eux seuls, et combien elle en a donnés. */
export function goalsTicked(found: GoalPicks): { ticked: number; asked: number } {
  const { needs } = found
  const start = startPicks(found)
  const covered = needs.list.filter((n) => start.some((p) => p.ticks[n.key])).length
  if (covered === 0) return { ticked: 0, asked: goalsAsked(needs) }
  // « Des produits plus clean » : ils ont tous quatre étoiles ou plus. « Simplifier » : ils sont trois au plus.
  return {
    ticked: covered + (needs.clean ? 1 : 0) + (needs.fewer && start.length <= FEW ? 1 : 0),
    asked: goalsAsked(needs),
  }
}
