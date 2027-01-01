/**
 * La recherche entière (`OBJECTIFS.md`) : ses réponses, les rayons, les listes, le choix.
 *
 *   1. `readNeeds`  : ce qu'elle veut. Sans accord santé, rien ne part ;
 *   2. les rayons qui peuvent y répondre, et eux seuls (`lib/goals/uses.ts`) ;
 *   3. première lecture sur le texte : on écarte ce qu'elle évite, et on le compte ;
 *   4. deuxième lecture, ingrédient par ingrédient, pour une centaine au plus ;
 *   5. sa fiche, pour ceux qui sont déjà analysés et dont l'emballage ne suffit pas à être sûr ;
 *   6. son score sur chacun, les coches, la comparaison, et par lesquels commencer.
 *
 * Ce qui est annoncé est ce qui s'ouvre : `countOf` compte la comparaison, rien d'autre.
 */
import { buildExclusionSet } from '@/lib/analysis/alternativesFilter'
import { avoidFor } from '@/lib/analysis/refusedWords'
import { catalogSource, type Candidate, type GoalSource } from '@/lib/goals/candidates'
import { goalsAsked, readNeeds, type GoalNeeds } from '@/lib/goals/needs'
import { newPace } from '@/lib/goals/pace'
import {
  isAvoided,
  judgeOne,
  judgeUse,
  pickFlagged,
  shortlistFor,
  smallestSet,
  sortOne,
  type FlaggedPick,
  type GoalGroup,
  type GoalPick,
  type Judgement,
  type Shortlist,
  type Sorted,
  type Wanted,
} from '@/lib/goals/pick'
import { aislesOf, USE_ORDER } from '@/lib/goals/uses'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { draftFromProfile } from '@/lib/offer/profileDraft'
import { accessCode } from '@/lib/offer/replacementAccess'
import type { OnboardingDraft } from '@/lib/onboarding/draft'
import { draftRestrictionFamilies } from '@/lib/onboarding/buildPreferences'
import type { IngredientRead } from '@/lib/onboarding/productLookup'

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

  const pace = newPace()
  const short: Shortlist[] = []
  for (const [i, { use, aisles }] of uses.entries()) {
    const seen = new Set<string>()
    const sorted: (Sorted | null)[] = []
    for (const [at, { like }] of aisles.entries()) {
      for (const p of shelves[i][at] ?? []) {
        if (seen.has(p.ean)) continue
        seen.add(p.ean)
        sorted.push(sortOne(use, p, like, wanted, exclusion))
        if (pace.due()) await pace.rest()
      }
    }
    short.push(shortlistFor(use, sorted, wanted))
  }

  const toRead = short.flatMap((s) => [...s.toRead, ...s.toFlag])
  const reads = await source.read(toRead.map((p) => p.ingredientsText ?? ''))
  const byEan = new Map(toRead.map((p, i) => [p.ean, reads[i]]))
  if (toRead.length > 0 && reads.every((r) => r === null)) throw new Error('objectifs : aucune liste lue')

  const verdicts = new Map<string, Judgement>()
  /** Juge chacun, et rend ceux dont l'emballage ne suffit pas à être sûr. */
  const judgeAll = async (readOf: (p: Candidate) => IngredientRead | null, only?: ReadonlySet<Candidate>): Promise<Candidate[]> => {
    const unsure: Candidate[] = []
    for (const { use, toRead: a, toFlag: b } of short) {
      for (const p of [...a, ...b]) {
        if (only && !only.has(p)) continue
        const verdict = judgeOne(p, use, wanted, draftFromProfile(preferences, asProduct(p)), readOf(p))
        if (verdict === 'unsure') unsure.push(p)
        else if (verdict) verdicts.set(p.ean, verdict)
        if (pace.due()) await pace.rest()
      }
    }
    return unsure
  }
  let missed = false
  const unsure = await judgeAll((p) => byEan.get(p.ean) ?? null)
  if (unsure.length > 0) {
    // Pas lues : ces produits restent « pas sûrs », donc pas proposés, et on recherchera plus tôt.
    const sheets = await source.sheets(unsure)
    if (!sheets) missed = true
    else await judgeAll((p) => sheets.get(p.ean) ?? null, new Set(unsure))
  }
  const judged = short.map((s) => judgeUse(s.use, wanted, [...s.toRead, ...s.toFlag].flatMap((p) => verdicts.get(p.ean) ?? [])))
  const groups = judged.flatMap((j) => j.group ?? [])
  return {
    needs,
    groups,
    start: smallestSet(groups, needs.list).map((p) => p.ean),
    flagged: pickFlagged(judged.map((j) => j.flagged)),
    looked: short.reduce((n, s) => n + s.looked, 0),
    avoided: short.reduce((n, s) => n + s.avoided, 0),
    partial: missed || answered.some((rows) => rows === null) || reads.some((r) => r === null),
  }
}

const nothing = (needs: GoalNeeds): GoalPicks => ({ needs, groups: [], start: [], flagged: [], looked: 0, avoided: 0, partial: false })

/** La même recherche, qui ne dure jamais plus que `TIMEOUT_MS`. */
export function findGoalPicks(preferences: unknown, source?: GoalSource): Promise<GoalPicks | null> {
  let timer: ReturnType<typeof setTimeout>
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('objectifs : trop long')), TIMEOUT_MS)
  })
  return Promise.race([searchGoals(preferences, source), late]).finally(() => clearTimeout(timer))
}

/**
 * Un produit qu'elle a déjà vérifié porte le score de sa fiche, pas un calcul refait (même
 * règle que `withChecked`). Sous 70 il sort, et on recompte tout : appliqué avant la carte et
 * l'écran, le nombre annoncé reste le même partout.
 */
export function withKnownScores(found: GoalPicks, checked: ReadonlyMap<string, number>): GoalPicks {
  const known = (p: GoalPick) => checked.get(accessCode(p.ean, '')) ?? p.score
  if ([...allPicks(found), ...found.flagged].every((p) => known(p) === p.score)) return found
  const groups = found.groups.flatMap((g) => {
    const picks = g.picks.map((p) => ({ ...p, score: known(p) })).filter((p) => p.score >= GOOD_FOR_YOU)
    return picks.length > 0 ? [{ ...g, picks }] : []
  })
  const flagged = found.flagged.map((p) => ({ ...p, score: known(p) })).filter((p) => isAvoided(p) || p.score < GOOD_FOR_YOU)
  return { ...found, groups, flagged, start: smallestSet(groups, found.needs.list).map((p) => p.ean) }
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
export const FEW = 3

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
