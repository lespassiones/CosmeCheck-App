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
 * inventé, et un ingrédient déjà cité ne revient pas sous une autre forme.
 *
 * Fonction PURE, testée (`lib/__tests__/onboardingCompat.test.ts`).
 */

import {
  buildCompatLines,
  composeCompatScore,
  type CompatTone,
} from '../../supabase/functions/personal-insights/compat'
import {
  GOAL_SECTIONS,
  RESTRICTION_OPTIONS,
  SKIN_TYPE_SHORT,
  skinRevealFor,
  withoutLabel,
  type RestrictionKey,
  type WatchItem,
} from '@/lib/onboarding/content'
import {
  colorKey,
  findPositives,
  matchedName,
  prettyInci,
  type MatchedIngredient,
  type VerdictInput,
} from '@/lib/onboarding/verdict'
import type { ProfileGoal } from '@/lib/skin/profile'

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

/** Sigles INCI que `prettyInci` passe en minuscules (« Bht ») : on les rend. */
const ACRONYMS = /\b(Bht|Bha|Edta|Ppg|Mea|Dea|Mipa|Tipa|Pca|Pvp|Ci|Dmdm)\b/g

/** Nom affiché d'un ingrédient : « METHYLISOTHIAZOLINONE » → « Methylisothiazolinone », « BHT » reste « BHT ». */
function inciLabel(name: string): string {
  return prettyInci(name).replace(ACRONYMS, (s) => s.toUpperCase())
}

const nameOf = (m: MatchedIngredient): string => inciLabel(m.name ?? m.input_token)
const keyOf = (m: MatchedIngredient): string => m.slug ?? matchedName(m)
const unique = (items: string[]): string[] => [...new Set(items)]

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

// ── Ce qui ne va pas pour elle ───────────────────────────────────────────

function buildBadPoints(ctx: {
  matches: readonly MatchedIngredient[]
  personal: boolean
  restrictions: readonly RestrictionKey[]
  avoidIngredients: readonly { slug: string; name: string }[]
  watch: readonly WatchItem[]
  skinWord: string | null
}): string[] {
  const ordered = [...ctx.matches].sort((a, b) => a.position_idx - b.position_idx)
  // Un ingrédient cité une fois ne revient pas sous une autre forme.
  const cited = new Set<string>()
  const cite = (ms: readonly MatchedIngredient[]) => ms.forEach((m) => cited.add(keyOf(m)))
  const fresh = (m: MatchedIngredient) => !cited.has(keyOf(m))
  const lines: string[] = []

  if (ctx.personal) {
    // 1. Les ingrédients qu'elle a nommés elle-même : le plus personnel.
    const named: MatchedIngredient[] = []
    for (const avoid of ctx.avoidIngredients) {
      const hit = ordered.find((m) => m.slug === avoid.slug)
      if (hit && !named.includes(hit)) named.push(hit)
    }
    if (named.length > 0) {
      const names = unique(named.map(nameOf))
      const more = names.length - 2
      const shown = more > 0 ? [...names.slice(0, 2), `${more} autre${more > 1 ? 's' : ''}`] : names
      lines.push(`Contient ${joinFr(shown)}, que tu veux éviter`)
      cite(named)
    }

    // 2. Les familles qu'elle a cochées, en une seule ligne.
    const families: { alert: string; short: string; hits: MatchedIngredient[] }[] = []
    for (const key of ctx.restrictions) {
      const opt = RESTRICTION_OPTIONS.find((o) => o.key === key)
      if (!opt) continue
      const hits = ordered.filter((m) => fresh(m) && (m.tags ?? []).some((t) => opt.families.includes(t)))
      if (hits.length > 0) families.push({ alert: opt.alert, short: opt.short, hits })
    }
    if (families.length === 1) {
      const f = families[0]
      // « du parfum » se suffit quand « Parfum » est dans la liste ; sinon on
      // nomme l'ingrédient, que personne ne reconnaît (Linalool, Dimethicone).
      const self = f.hits.some((m) => fold(nameOf(m)) === fold(f.short))
      lines.push(`Contient ${f.alert}${self ? '' : ` (${nameOf(f.hits[0])})`}, que tu veux éviter`)
    } else if (families.length > 1) {
      lines.push(`Contient ${joinFr(families.map((f) => f.alert))}, que tu veux éviter`)
    }
    families.forEach((f) => cite(f.hits))

    // 3. Ce que je surveille pour sa peau (écran « Ce que ça dit de ta peau »).
    for (const w of ctx.watch) {
      const hits = ordered.filter((m) => w.match.test(matchedName(m)))
      const first = hits.find(fresh)
      if (!first) continue
      lines.push(`${nameOf(first)} : ${watchReason(w, ctx.skinWord)}`)
      cite(hits)
    }
  }

  // 4. Ce que la base note rouge, puis orange : des faits sur le produit, avec
  // ou sans profil. Le compte est complet ; les noms pas encore cités d'abord.
  for (const tone of ['rouge', 'orange'] as const) {
    const hits = ordered.filter((m) => colorKey(m.color_rating) === tone)
    if (!hits.some(fresh)) continue
    const names = unique([...hits.filter(fresh), ...hits.filter((m) => !fresh(m))].map(nameOf))
    const s = hits.length > 1 ? 's' : ''
    lines.push(
      `${hits.length} ingrédient${s} noté${s} ${tone} : ${names.slice(0, 2).join(', ')}${names.length > 2 ? '…' : ''}`,
    )
    cite(hits)
  }

  return lines.slice(0, MAX_BAD)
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

  // Actifs appréciés (bonus) et ingrédients à surveiller pour sa peau (malus).
  const positives = findPositives(input.matches, 10)
  const watch = personal && input.skin ? skinRevealFor(input.skin, input.sensitive).watch : []
  const watchHits = watch.filter((w) => input.matches.some((m) => w.match.test(matchedName(m))))
  const against = watchHits.map((w) => ({
    name: w.inci,
    need: skinWord ? `ta peau ${skinWord}` : 'ta peau',
  }))

  // Ce qu'elle a dit vouloir éviter : familles cochées et ingrédients précis.
  const restrictionLabels: string[] = []
  const respected: string[] = []
  if (personal) {
    for (const key of input.restrictions) {
      const opt = RESTRICTION_OPTIONS.find((o) => o.key === key)
      if (!opt) continue
      const hit = input.matches.some((m) => (m.tags ?? []).some((t) => opt.families.includes(t)))
      if (hit) restrictionLabels.push(opt.label)
      else respected.push(opt.short)
    }
    for (const avoid of input.avoidIngredients ?? []) {
      if (input.matches.some((m) => m.slug === avoid.slug)) restrictionLabels.push(prettyInci(avoid.name))
      else respected.push(prettyInci(avoid.name))
    }
  }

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
    watch,
    skinWord,
  })

  // Bons points, du plus personnel au plus général.
  const points: string[] = []
  const goals = input.goals ?? []
  for (const p of positives) {
    const goal = personal ? (DOES_TO_GOALS[p.does] ?? []).find((g) => goals.includes(g)) : undefined
    const label = goal ? goalLabel(goal) : null
    if (label) points.push(`${p.fr}, pour ton objectif « ${label.toLowerCase()} »`)
    else points.push(`${p.fr}, pour ${p.does} ${personal && skinWord ? `ta peau ${skinWord}` : 'la peau'}`)
    if (points.length >= 2) break
  }
  const without = withoutLabel(respected)
  if (without) points.push(`${without}, comme tu l'as demandé`)
  if (watch.length > 0 && watchHits.length === 0 && skinWord) {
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
