/**
 * Score de compatibilité de l'onboarding, calculé SANS compte et sans IA.
 *
 * Dans l'app, le score vient de l'Edge Function `personal-insights` (session et
 * crédit exigés). Avant l'inscription, on applique le MÊME moteur additif
 * (`composeCompatScore`, partagé avec l'edge) à des lignes déterministes :
 *   - base : la note du catalogue (/20 → 0-100) ;
 *   - +2 par actif apprécié réellement présent (liste du verdict) ;
 *   - -5 par ingrédient à surveiller pour son type de peau, présent ;
 *   - plafond couleurs (oranges / rouges) ;
 *   - -8 par ingrédient qu'elle a dit vouloir éviter, présent.
 * Sans consentement, le score est celui de la formule seule (`productOnly`).
 *
 * Ce que l'écran raconte (décision du 12/12/2026, qui remplace « bons points
 * seulement » du 24/10/2026) : avec le paywall ferme qui suit, la personne doit
 * voir ce qui ne va pas POUR ELLE, pas seulement ce qui va. Deux listes :
 *   - `badPoints` (3 max), du plus personnel au plus général : ingrédients
 *     qu'elle a nommés, familles qu'elle évite, ce que je surveille pour sa
 *     peau, puis ce que la base note rouge et orange. Sans consentement,
 *     seulement ces deux derniers (des faits sur le produit, pas sur elle) ;
 *   - `goodPoints` (3 max, 5 lignes en tout pour tenir sans défiler).
 * Chaque ligne cite un fait vérifié dans la liste du produit : rien n'est
 * inventé, et un ingrédient déjà cité ne revient pas sous une autre forme. Il se dit
 * en français d'abord, le nom de l'emballage entre parenthèses (01/01/2027).
 *
 * Ce que le verdict vient de dire ne s'oublie pas (01/01/2027) : « Il lave avec un
 * sulfate » revient en tête pour une peau sèche ou sensible, sans toucher au score.
 *
 * Fonction PURE, testée (`lib/__tests__/onboardingCompat.test.ts`).
 */

import {
  buildCompatLines,
  composeCompatScore,
  type CompatTone,
} from '../../supabase/functions/personal-insights/compat'
import { chosenName, inciLabel, nameLine, shownName } from '@/lib/inci/displayName'
import { capital } from '@/lib/utils/capital'
import {
  GOAL_SECTIONS,
  RESTRICTION_OPTIONS,
  SKIN_TYPE_SHORT,
  skinRevealFor,
  withoutLabel,
  type RestrictionKey,
  type WatchItem,
} from '@/lib/onboarding/content'
import type { HarshWash } from '@/lib/onboarding/promise'
import {
  colorKey,
  findPositives,
  matchedName,
  namedOf,
  type MatchedIngredient,
  type VerdictInput,
} from '@/lib/onboarding/verdict'
import type { ProfileGoal } from '@/lib/skin/profile'

import { estCeMot, type MotEvite } from '../../supabase/functions/_shared/motsEvites'

export interface OnboardingCompat {
  score: number
  label: string
  tone: CompatTone
  /** Calculé sur le profil (consentement donné), sinon sur la formule seule. */
  personal: boolean
  /** Ce qui ne va pas pour la personne, du plus personnel au plus général (3 max). */
  badPoints: string[]
  /** Bons points, du plus personnel au plus général. */
  goodPoints: string[]
}

export interface CompatInput extends VerdictInput {
  goals?: readonly ProfileGoal[]
  /** Ce qui lave fort, quand le verdict vient de le dire. */
  wash?: HarshWash | null
  /** Ce qu'elle refuse avec ses mots : compte comme une case cochée, si la liste en contient. */
  avoidWords?: readonly MotEvite[]
}

/** Ce qu'un actif apprécié sert, côté objectifs (`does` de la liste du verdict). */
const DOES_TO_GOALS: Record<string, ProfileGoal[]> = {
  hydrater: ['hydrater_profondeur'],
  apaiser: ['calmer_rougeurs', 'renforcer_barriere'],
  renforcer: ['renforcer_barriere'],
  nourrir: ['peau_douce', 'adoucir_corps'],
  'réguler la brillance de': ['teint_uniforme'],
}

function goalLabel(key: ProfileGoal): string | null {
  for (const s of GOAL_SECTIONS) {
    const g = s.goals.find((o) => o.key === key)
    if (g) return g.label
  }
  return null
}

const MAX_BAD = 3
const MAX_GOOD = 3
/** Lignes en tout (à surveiller + bons points) : l'écran tient sans défiler. */
const MAX_LINES = 5

// ── Mise en forme ────────────────────────────────────────────────────────

const inciOf = (m: MatchedIngredient): string => inciLabel(m.name ?? m.input_token)
const keyOf = (m: MatchedIngredient): string => m.slug ?? matchedName(m)
const unique = (items: string[]): string[] => [...new Set(items)]

/**
 * « sulfate lavant (Sodium Laureth Sulfate), émulsifiant (PEG-7 Glyceryl Cocoate)… » :
 * deux noms au plus. Trois parabènes ne font qu'un nom, avec deux d'entre eux.
 */
function namesOf(matches: readonly MatchedIngredient[]): string {
  const groups = new Map<string, string[]>()
  for (const m of matches) {
    const { main, inci } = shownName(namedOf(m))
    const same = groups.get(main) ?? []
    if (inci && !same.includes(inci)) same.push(inci)
    groups.set(main, same)
  }
  const each = groups.size > 1 ? 1 : 2
  const shown = [...groups].slice(0, 2)
  const more = groups.size > 2 || shown.some(([, same]) => same.length > each)
  return (
    shown.map(([main, same]) => nameLine({ main, inci: same.slice(0, each).join(', ') || null })).join(', ') +
    (more ? '…' : '')
  )
}

/** Sans casse ni accents, pour comparer un nom d'ingrédient à une famille. */
const fold = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()

/** « A », « A et B », « A, B et C ». */
function joinFr(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`
}

/**
 * La raison de l'écran « Ce que ça dit de ta peau » (`WatchItem.why`), dite
 * pour elle. Une raison absente d'ici (texte modifié) reste lisible telle quelle.
 */
const WHY_FOR_YOU: Record<string, (skin: string) => string> = {
  'Peut boucher les pores': (s) => `peut boucher les pores de ta peau ${s}`,
  'Peut relancer la brillance': (s) => `peut relancer la brillance de ta peau ${s}`,
  'Assèche les joues': () => 'peut assécher tes joues',
  'Décape trop fort': (s) => `peut décaper trop fort ta peau ${s}`,
  "L'assèche encore plus": (s) => `peut assécher encore plus ta peau ${s}`,
  'Abîme sa barrière': (s) => `peut abîmer la barrière de ta peau ${s}`,
  "Cause fréquente d'allergie": () => "cause fréquente d'allergie, et ta peau réagit vite",
  'Conservateur très allergisant': () => 'conservateur très allergisant, et ta peau réagit vite',
  'Inutile pour ta peau': (s) => `inutile pour ta peau ${s}`,
  'Asséchant à la longue': () => 'peut assécher ta peau à la longue',
}

function watchReason(w: WatchItem, skinWord: string | null): string {
  const say = WHY_FOR_YOU[w.why]
  if (say && skinWord) return say(skinWord)
  return w.why.charAt(0).toLowerCase() + w.why.slice(1)
}

function watchLine(m: MatchedIngredient, w: WatchItem, skinWord: string | null): string {
  const name = shownName(namedOf(m))
  const reason = watchReason(w, skinWord)
  if (!reason.startsWith(`${name.main} `)) return `${capital(nameLine(name))} : ${reason}`
  // « Conservateur : conservateur très allergisant » : le mot ne se dit qu'une fois.
  const [head, ...rest] = reason.split(', ')
  return [capital(nameLine({ main: head, inci: name.inci })), ...rest].join(', ')
}

// ── Ce qui ne va pas pour elle ───────────────────────────────────────────

/** Les mots d'une ligne sur ce qu'elle a demandé d'éviter. */
const AVOIDED = 'tu veux éviter'
export const saysAvoided = (line: string): boolean => line.includes(AVOIDED)

/** Ce que le parcours garde du calcul, pour les écrans d'après. */
export const compatSummaryOf = (c: Pick<OnboardingCompat, 'score' | 'label' | 'badPoints'>) => ({
  score: c.score,
  label: c.label,
  watch: c.badPoints.length,
  avoids: c.badPoints.some(saysAvoided),
})

const has = (word: MotEvite, m: MatchedIngredient): boolean => estCeMot(word, m.name, m.input_token)

function buildBadPoints(ctx: {
  matches: readonly MatchedIngredient[]
  personal: boolean
  restrictions: readonly RestrictionKey[]
  avoidIngredients: readonly { slug: string; name: string }[]
  avoidWords: readonly MotEvite[]
  watch: readonly WatchItem[]
  skinWord: string | null
  /** Ligne déjà écrite sur ce qui lave fort, et l'ingrédient dont elle parle. */
  wash: { line: string; slug: string } | null
}): string[] {
  const ordered = [...ctx.matches].sort((a, b) => a.position_idx - b.position_idx)
  // Un ingrédient cité une fois ne revient pas sous une autre forme.
  const cited = new Set<string>()
  const cite = (ms: readonly MatchedIngredient[]) => ms.forEach((m) => cited.add(keyOf(m)))
  const fresh = (m: MatchedIngredient) => !cited.has(keyOf(m))
  const lines: string[] = []

  if (ctx.wash) {
    lines.push(ctx.wash.line)
    cited.add(ctx.wash.slug)
  }

  if (ctx.personal) {
    // 1. Les ingrédients qu'elle a nommés elle-même : le plus personnel.
    const named: MatchedIngredient[] = []
    for (const avoid of ctx.avoidIngredients) {
      const hit = ordered.find((m) => m.slug === avoid.slug)
      if (hit && !named.includes(hit)) named.push(hit)
    }
    if (named.length > 0) {
      const names = unique(named.map((m) => nameLine(chosenName(namedOf(m)))))
      const more = names.length - 2
      const shown = more > 0 ? [...names.slice(0, 2), `${more} autre${more > 1 ? 's' : ''}`] : names
      lines.push(`Contient ce que ${AVOIDED} : ${joinFr(shown)}`)
      cite(named)
    }

    // 2. Les familles qu'elle a cochées, en une seule ligne.
    const families: { alert: string; short: string; hits: MatchedIngredient[] }[] = []
    for (const key of ctx.restrictions) {
      const opt = RESTRICTION_OPTIONS.find((o) => o.key === key)
      if (!opt) continue
      const hits = ordered.filter((m) => fresh(m) && (m.tags ?? []).some((t) => opt.families.includes(t)))
      if (hits.length === 0) continue
      // Benzyl Alcohol seul (un conservateur, le plus souvent) n'est pas « du parfum ».
      const allergenOnly = key === 'parfum' && !hits.some((m) => (m.tags ?? []).includes('parfum-synthese'))
      families.push({ alert: allergenOnly ? 'un allergène de parfum' : opt.alert, short: opt.short, hits })
    }
    for (const word of ctx.avoidWords) {
      const hits = ordered.filter((m) => has(word, m))
      families.push({ alert: word.phrase, short: word.nom, hits })
    }
    if (families.length === 1) {
      const f = families[0]
      // « du parfum » se suffit quand « Parfum » est dans la liste ; sinon on
      // nomme l'ingrédient, que personne ne reconnaît (Linalool, Dimethicone).
      const self = f.hits.some((m) => fold(inciOf(m)) === fold(f.short))
      lines.push(`Contient ${f.alert}${self ? '' : ` (${inciOf(f.hits[0])})`}, que ${AVOIDED}`)
    } else if (families.length > 1) {
      lines.push(`Contient ${joinFr(families.map((f) => f.alert))}, que ${AVOIDED}`)
    }
    families.forEach((f) => cite(f.hits))

    // 3. Ce que je surveille pour sa peau (écran « Ce que ça dit de ta peau »).
    for (const w of ctx.watch) {
      const hits = ordered.filter((m) => w.match.test(matchedName(m)))
      const first = hits.find(fresh)
      if (!first) continue
      lines.push(watchLine(first, w, ctx.skinWord))
      cite(hits)
    }
  }

  // 4. Ce que la base note rouge, puis orange : des faits sur le produit, avec
  // ou sans profil. Le compte est complet ; les noms pas encore cités d'abord.
  for (const tone of ['rouge', 'orange'] as const) {
    const hits = ordered.filter((m) => colorKey(m.color_rating) === tone)
    if (!hits.some(fresh)) continue
    const s = hits.length > 1 ? 's' : ''
    const names = namesOf([...hits.filter(fresh), ...hits.filter((m) => !fresh(m))])
    lines.push(`${hits.length} ingrédient${s} noté${s} ${tone} : ${names}`)
    cite(hits)
  }

  return lines.slice(0, MAX_BAD)
}

/**
 * « Un sulfate : il lave fort pour ta peau sèche ». Rien si sa peau n'a
 * pas de raison d'en souffrir, ni si elle évite déjà cet ingrédient (c'est alors dit).
 */
function washLine(input: CompatInput): { line: string; slug: string } | null {
  const { wash, skin, sensitive } = input
  if (!wash || !input.personalized) return null
  const word = skin === 'seche' ? 'sèche' : skin === 'sensible' || sensitive ? 'sensible' : null
  const avoided =
    (wash.kind === 'sulfate' && input.restrictions.includes('sulfates')) ||
    (input.avoidWords ?? []).some((w) => input.matches.some((m) => m.slug === wash.slug && has(w, m))) ||
    (input.avoidIngredients ?? []).some((i) => i.slug === wash.slug)
  if (!word || avoided) return null
  const what = wash.kind === 'sulfate' ? 'Un sulfate' : 'Un vrai savon'
  return { line: `${what} : il lave fort pour ta peau ${word}`, slug: wash.slug }
}

// ── Score ────────────────────────────────────────────────────────────────

export function buildOnboardingCompat(input: CompatInput): OnboardingCompat | null {
  const raw = typeof input.score === 'number' && Number.isFinite(input.score) ? input.score : null
  if (raw === null) return null

  let orange = 0
  let red = 0
  let green = 0
  for (const m of input.matches) {
    const k = colorKey(m.color_rating)
    if (k === 'orange') orange += 1
    else if (k === 'rouge') red += 1
    else if (k === 'vert') green += 1
  }
  const total = Math.max(input.ingredientCount, input.matches.length)
  const personal = input.personalized
  const skinWord = input.skin && input.skin !== 'inconnu' ? SKIN_TYPE_SHORT[input.skin] : null

  // Ingrédients à surveiller pour sa peau (malus).
  const watch = personal && input.skin ? skinRevealFor(input.skin, input.sensitive).watch : []
  const watchHits = watch.filter((w) => input.matches.some((m) => w.match.test(matchedName(m))))
  const against = watchHits.map((w) => ({
    name: w.inci,
    need: skinWord ? `ta peau ${skinWord}` : 'ta peau',
  }))

  // Ce qu'elle a dit vouloir éviter : familles cochées et ingrédients précis.
  const restrictionLabels: string[] = []
  const respected: string[] = []
  const avoided = new Set<MatchedIngredient>()
  const foundWords: MotEvite[] = []
  if (personal) {
    for (const key of input.restrictions) {
      const opt = RESTRICTION_OPTIONS.find((o) => o.key === key)
      if (!opt) continue
      const hits = input.matches.filter((m) => (m.tags ?? []).some((t) => opt.families.includes(t)))
      hits.forEach((m) => avoided.add(m))
      if (hits.length > 0) restrictionLabels.push(opt.label)
      else respected.push(opt.short)
    }
    for (const avoid of input.avoidIngredients ?? []) {
      const { main } = chosenName(avoid)
      const hits = input.matches.filter((m) => m.slug === avoid.slug)
      hits.forEach((m) => avoided.add(m))
      if (hits.length > 0) restrictionLabels.push(main)
      else respected.push(main)
    }
    // Ses mots, sans compter deux fois ce qu'une case a déjà trouvé.
    for (const word of input.avoidWords ?? []) {
      const hits = input.matches.filter((m) => has(word, m))
      if (hits.some((m) => avoided.has(m))) continue
      hits.forEach((m) => avoided.add(m))
      const said = word.nom.charAt(0).toLowerCase() + word.nom.slice(1)
      if (hits.length > 0) {
        restrictionLabels.push(word.nom)
        foundWords.push(word)
      } else if (!respected.includes(said)) respected.push(said)
    }
  }

  // Actifs appréciés (bonus). Ce qu'elle évite n'est jamais un bon point pour elle.
  const positives = findPositives(input.matches.filter((m) => !avoided.has(m)), 10)

  const result = composeCompatScore({
    scoreOver20: raw,
    orange,
    red,
    iaLines: buildCompatLines({ contributors: positives.map((p) => ({ name: p.fr })), against }),
    restrictionLabels,
    productOnly: !personal,
  })

  const badPoints = buildBadPoints({
    matches: input.matches,
    personal,
    restrictions: input.restrictions,
    avoidIngredients: input.avoidIngredients ?? [],
    avoidWords: foundWords,
    watch,
    skinWord,
    wash: washLine(input),
  })

  // Bons points, du plus personnel au plus général.
  const points: string[] = []
  const goals = input.goals ?? []
  for (const p of positives) {
    // Une peau sèche ne brille pas : ce n'est pas un bon point pour elle.
    if (personal && input.skin === 'seche' && p.does === 'réguler la brillance de') continue
    const goal = personal ? (DOES_TO_GOALS[p.does] ?? []).find((g) => goals.includes(g)) : undefined
    const label = goal ? goalLabel(goal) : null
    if (label) points.push(`${p.fr}, pour ton objectif « ${label.toLowerCase()} »`)
    else points.push(`${p.fr}, pour ${p.does} ${personal && skinWord ? `ta peau ${skinWord}` : 'la peau'}`)
    if (points.length >= 2) break
  }
  const without = withoutLabel(respected)
  if (without) points.push(`${without}, comme tu l'as demandé`)
  // « Rien à surveiller » ne se dit pas d'un produit dont on vient de dire qu'il lave fort.
  if (watch.length > 0 && watchHits.length === 0 && skinWord && !input.wash) {
    points.push(`Rien de ce que je surveille pour ta peau ${skinWord}`)
  }
  if (red === 0 && orange === 0 && input.matches.length > 0) points.push('Aucun ingrédient noté orange ou rouge')
  else if (red === 0 && input.matches.length > 0) points.push('Aucun ingrédient noté rouge')
  if (total > 0 && green / total >= 0.5) points.push(`${green} ingrédients sur ${total} notés vert`)

  return {
    score: result.score,
    label: result.label,
    tone: result.tone,
    personal,
    badPoints,
    goodPoints: points.slice(0, Math.min(MAX_GOOD, MAX_LINES - badPoints.length)),
  }
}
