/**
 * Ce qu'elle veut obtenir, ramené à ce qu'une liste d'ingrédients peut dire
 * (`OBJECTIFS.md`, 01/01/2027).
 *
 * Deux sources. Ses objectifs, quand elle les a choisis (`chosen`). Sinon ses soucis :
 * depuis le 31/12/2026 l'inscription ne demande plus les objectifs, elle les devine. On
 * cherche alors la même chose, mais rien ne dit « tes objectifs » : on reprend ses mots,
 * « pour tes boutons et tes taches ».
 *
 * « Autre » compte vraiment : ses mots sont lus (`readWords`). Ce qu'on ne sait pas
 * chercher n'est jamais caché (`unsure`, `unread`) : l'écran le dit.
 *
 * Sans accord santé, aucune réponse n'est lue. Pur, essayé dans
 * `lib/__tests__/goalNeeds.test.ts`.
 */
import { CONCERN_OPTIONS, GOAL_SECTIONS, preselectedGoals } from '@/lib/onboarding/content'
import {
  readSkinProfile,
  type HairConcern,
  type ProfileGoal,
  type SkinConcern,
  type SkinProfile,
} from '@/lib/skin/profile'
import { capital } from '@/lib/utils/capital'

export type GoalZone = 'visage' | 'cheveux' | 'corps' | 'soleil'

/** Ce qu'on cherche sur un produit (`lib/goals/proof.ts`). */
export type Look =
  | 'imperfections'
  | 'eclat'
  | 'age'
  | 'apaise'
  | 'hydrate'
  | 'nourrit'
  | 'brillance'
  | 'boucles'
  | 'cuir'
  | 'pellicules'
  | 'gras'
  | 'soleil'

/** Une ligne de la comparaison : « Moins de boutons », ou « Pour tes boutons ». */
export interface Need {
  key: string
  zone: GoalZone
  look: Look
  /** Le même souhait se lit aussi comme ça : « Un cuir chevelu sain », quand elle a des pellicules. */
  also?: Look
  label: string
  /** « tes boutons » : de quoi le dire quand elle n'a pas choisi. Vide sinon. */
  mine: readonly string[]
}

/** Son « Autre » qu'on ne sait pas chercher. `doctor` : ça ne se règle pas avec un cosmétique. */
export interface Unread {
  words: string
  doctor: boolean
}

export interface GoalNeeds {
  list: Need[]
  /** Elle a donné ses objectifs. Sinon ils viennent de ses soucis, et on ne dit jamais « tes objectifs ». */
  chosen: boolean
  /** Demandé, et on ne connaît aucun ingrédient assez sûr : « Moins de chute ». */
  unsure: string[]
  unread: Unread[]
  /** Une routine simple, des formules mieux notées : c'est le choix entier qui y répond. */
  fewer: boolean
  clean: boolean
}

const fold = (s: string): string =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’]/g, "'")

/** « A », « A et B », « A, B et C ». */
export const joinFr = (items: readonly string[]): string =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`

// ── Ses objectifs ────────────────────────────────────────────────────────

const FROM_GOAL: Partial<Record<ProfileGoal, { zone: GoalZone; look: Look }>> = {
  attenuer_boutons: { zone: 'visage', look: 'imperfections' },
  teint_uniforme: { zone: 'visage', look: 'eclat' },
  reduire_taches: { zone: 'visage', look: 'eclat' },
  calmer_rougeurs: { zone: 'visage', look: 'apaise' },
  reduire_rides: { zone: 'visage', look: 'age' },
  hydrater_profondeur: { zone: 'visage', look: 'hydrate' },
  peau_douce: { zone: 'visage', look: 'nourrit' },
  renforcer_barriere: { zone: 'visage', look: 'apaise' },
  cuir_chevelu_sain: { zone: 'cheveux', look: 'cuir' },
  cheveux_brillants: { zone: 'cheveux', look: 'brillance' },
  renforcer_cheveux: { zone: 'cheveux', look: 'nourrit' },
  definir_boucles: { zone: 'cheveux', look: 'boucles' },
  adoucir_corps: { zone: 'corps', look: 'nourrit' },
  proteger_soleil: { zone: 'soleil', look: 'soleil' },
}

/**
 * Ce qu'on ne promet pas. La chute se voit avec un médecin, et on ne connaît pas
 * d'ingrédient assez sûr contre les vergetures ni les cernes : mêmes silences que le
 * verdict (`PROMISE_OPTIONS`, `CONCERN_LOOKS_FOR`).
 */
const UNSURE_GOAL: readonly ProfileGoal[] = ['reduire_chute', 'reduire_vergetures']

const SHORT_LABEL = new Map(GOAL_SECTIONS.flatMap((s) => s.goals.map((g) => [g.key, g.label] as const)))

/** Son nom en quelques mots, le même que dans le parcours. */
export const goalName = (goal: ProfileGoal): string => SHORT_LABEL.get(goal) ?? goal

/** Dans l'ordre de la comparaison : le visage, les cheveux, le corps, le soleil. */
const GOAL_ORDER = Object.keys(FROM_GOAL) as ProfileGoal[]

function fromGoals(goals: readonly ProfileGoal[], hair: readonly HairConcern[]): Need[] {
  return GOAL_ORDER.filter((g) => goals.includes(g)).map((g) => {
    const { zone, look } = FROM_GOAL[g] as { zone: GoalZone; look: Look }
    const need: Need = { key: g, zone, look, label: goalName(g), mine: [] }
    // Un cuir chevelu sain, pour qui a des pellicules : ce qui agit sur elles compte aussi.
    return look === 'cuir' && hair.includes('pellicules') ? { ...need, also: 'pellicules' } : need
  })
}

// ── Ses soucis, quand elle n'a pas choisi ────────────────────────────────

const FROM_CONCERN: Partial<Record<SkinConcern, Look>> = {
  acne: 'imperfections',
  pores_dilates: 'imperfections',
  exces_sebum: 'imperfections',
  taches: 'eclat',
  rides: 'age',
  rougeurs: 'apaise',
  sensibilite: 'apaise',
  secheresse: 'hydrate',
}
const UNSURE_CONCERN: Partial<Record<SkinConcern, string>> = {
  cernes_poches: 'Moins de cernes',
  vergetures_cellulite: 'Moins de vergetures',
}

const concernWord = (c: SkinConcern): string | null => CONCERN_OPTIONS.find((o) => o.key === c)?.mine ?? null

/** Deux soucis que les mêmes ingrédients aident ne font qu'une ligne : « Pour tes boutons et ta brillance ». */
function fromConcerns(skin: SkinProfile): Need[] {
  const hair = skin.hairConcerns ?? []
  const asked: { zone: GoalZone; look: Look; words: string[]; label?: string }[] = []
  const add = (zone: GoalZone, look: Look, word: string) => {
    const same = asked.find((a) => a.zone === zone && a.look === look)
    if (same) same.words.push(word)
    else asked.push({ zone, look, words: [word] })
  }
  for (const c of skin.concerns ?? []) {
    const look = FROM_CONCERN[c]
    const word = concernWord(c)
    if (look && word) add('visage', look, word)
  }
  if (hair.includes('pellicules')) add('cheveux', 'pellicules', 'tes pellicules')
  if (hair.includes('cuir_chevelu_sensible')) add('cheveux', 'cuir', 'ton cuir chevelu')
  if (hair.includes('gras')) add('cheveux', 'gras', 'tes cheveux gras')
  const weak = [hair.includes('secs') ? 'secs' : null, hair.includes('ternes_cassants') ? 'cassants' : null].filter(Boolean)
  if (weak.length > 0) add('cheveux', 'nourrit', `tes cheveux ${joinFr(weak as string[])}`)
  if (hair.includes('ternes_cassants')) add('cheveux', 'brillance', 'tes cheveux ternes')
  if (skin.skinTypeBody === 'seche' || skin.skinTypeBody === 'tres_seche') {
    asked.push({ zone: 'corps', look: 'nourrit', words: ['ta peau sèche'], label: 'Pour la peau sèche de ton corps' })
  }
  return asked.map((a) => ({
    key: `${a.zone}:${a.look}`,
    zone: a.zone,
    look: a.look,
    label: a.label ?? `Pour ${joinFr(a.words)}`,
    mine: a.words,
  }))
}

const isHairWord = (w: string): boolean => w.startsWith('tes cheveux')

/** « tes boutons », « tes taches » : ses mots, chacun une fois. */
export function mineOf(needs: readonly Need[]): string[] {
  const words = needs.flatMap((n) => n.mine)
  // « tes cheveux secs » et « tes cheveux ternes » se disent une fois : « tes cheveux ».
  const hair = words.filter(isHairWord).length > 1
  return [...new Set(words.map((w) => (hair && isHairWord(w) ? 'tes cheveux' : w)))].filter(
    // « ta sécheresse » dit déjà « ta peau sèche ».
    (w) => w !== 'ta peau sèche' || !words.includes('ta sécheresse'),
  )
}

// ── « Autre », avec ses mots ─────────────────────────────────────────────

const LABEL: Record<Exclude<GoalZone, 'soleil'>, Partial<Record<Look, string>>> = {
  visage: {
    imperfections: 'Moins de boutons',
    eclat: 'Un teint uniforme',
    age: 'Moins de rides',
    apaise: 'Une peau plus calme',
    hydrate: 'Une peau bien hydratée',
    nourrit: 'Une peau plus douce',
  },
  cheveux: {
    brillance: 'Des cheveux brillants',
    nourrit: 'Des cheveux plus forts',
    boucles: 'Des boucles définies',
    cuir: 'Un cuir chevelu sain',
    pellicules: 'Moins de pellicules',
    gras: 'Des cheveux moins gras',
  },
  corps: { nourrit: 'Une peau du corps plus douce' },
}

/** Aucun de nos rayons ne le sert, ou personne ne peut le lire dans une liste d'ingrédients. */
const NOT_HERE =
  /\b(cernes?|poches?|yeux|oeil|regard|cils?|sourcils?|levres?|dents?|ongles?|mains?|pieds?|talons?|poils?|barbe|moustaches?|aisselles?|transpir\w*|odeurs?|cellulite|vergetures?|minc\w*|maigr\w*|ventre|seins?|fesses?|cicatrices?|pouss\w*|repouss\w*|chutes?|tomb\w*|densite|volume|epais\w*|blancs?|gris|couleurs?|coloration|bronz\w*|eclairci\w*|blanchi\w*|maquill\w*)\b/
const DOCTOR =
  /eczema|psoria|rosacee|couperose|mycose|champignon|dermatite|melasma|vitiligo|infect|plaie|kyste|verrue|herpes|urticaire|pelade|teigne|alopecie|melanome|cancer/
/** Ce n'est pas un souhait : rien à chercher, rien à dire. */
const NOTHING = /^(rien|aucun|aucune|non|nan|ras|aucune idee|je ne sais pas|je sais pas|jsp|idk|ok|oui|[\W_]*)$/

const SUN = /\b(soleil|uv|spf|solaires?)\b/
const SAID: Record<Exclude<GoalZone, 'soleil'>, readonly [Look, RegExp][]> = {
  visage: [
    ['imperfections', /bouton|imperfection|acne|points? noirs?|comedon|\bpores?\b|\bgras|sebum|brill|luis/],
    ['eclat', /\btaches?\b|\bterne|eclat|lumin|unifi|uniforme|\bmarques?\b/],
    ['age', /\brid(e|ule)s?\b|ferme|\bage\b|vieilli|relach|elasti|matur/],
    ['apaise', /roug|apais|calm|sensib|reacti|reagi|irrit|gratte|demange|pique|picot|chauff|resist/],
    ['hydrate', /hydrat|\bsec(he|hes|s)?\b|dessech|secheresse|tiraill/],
    ['nourrit', /\bdou(x|ce|ces)\b|douceur|nourri|rugueu|\blisse|confort/],
  ],
  cheveux: [
    ['boucles', /boucl|\bfris(e|es|er)\b|crepu|ondul|\bcurl/],
    ['pellicules', /pellicul/],
    ['cuir', /cuir chevelu|gratte|demange|irrit/],
    ['gras', /\bgras/],
    ['brillance', /brill|\bterne|eclat|\blisse|frisott/],
    ['nourrit', /cass|abim|\bfort|renforc|repar|\bsecs?\b|seche|nourri|hydrat|pointes?|fourch|\bdou(x|ce|ces)\b|demel/],
  ],
  corps: [['nourrit', /\bdou(x|ce|ces)\b|douceur|rugueu|\bsec(he|hes|s)?\b|hydrat|nourri|tiraill|gratte|demange|\blisse/]],
}

/** La zone dont parle un texte que rien ne range : « des longueurs qui cassent » parle des cheveux. */
function zoneOf(text: string): Exclude<GoalZone, 'soleil'> {
  if (/cheveu|chevelu|boucl|frisott|crepu|pellicul|pointes?\b|longueurs?|racines?|meches?|locks|tresses?/.test(text)) return 'cheveux'
  return /\b(corps|coudes?|genoux?|jambes?|bras|dos|cuisses?|epaules?)\b/.test(text) ? 'corps' : 'visage'
}

/** Une étiquette tient sur deux lignes : au-delà, on garde le mot simple de ce qu'on cherche. */
const WORDS_MAX = 40

/** Ses mots ramenés à ce qu'on sait chercher. `null` : on ne sait pas, et on le dira. */
export function readWords(words: string, zone: Exclude<GoalZone, 'soleil'>): Omit<Need, 'key' | 'mine'>[] | null {
  const text = fold(words)
  if (DOCTOR.test(text) || NOT_HERE.test(text)) return null
  if (SUN.test(text)) return [{ zone: 'soleil', look: 'soleil', label: capital(words) }]
  const looks = SAID[zone].filter(([, re]) => re.test(text)).map(([look]) => look)
  if (looks.length === 0) return null
  // Un seul souhait garde ses mots. Plusieurs dans la même phrase : une ligne pour chacun.
  const own = looks.length === 1 && words.length <= WORDS_MAX
  return looks.map((look) => ({ zone, look, label: own ? capital(words) : (LABEL[zone][look] ?? capital(words)) }))
}

const OWN_FIELDS: readonly [keyof SkinProfile, Exclude<GoalZone, 'soleil'> | null][] = [
  ['otherGoalsFace', 'visage'],
  ['otherGoalsHair', 'cheveux'],
  ['otherGoalsBody', 'corps'],
  ['otherGoals', null],
]

const phrases = (text: string | undefined): string[] =>
  (text ?? '')
    .split(/[,;.\n]+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 1 && !NOTHING.test(fold(p)))

const FEWER = /\b(moins|simpl\w*|rapide\w*|vite|court\w*|minutes?|peu|essentiel|minimal\w*)\b/

/** Ses « Autre » d'objectif. Rien n'est perdu : ce qui n'est pas lu est rendu à part. */
function fromOwnWords(skin: SkinProfile): { list: Need[]; unread: Unread[]; fewer: boolean } {
  const list: Need[] = []
  const unread: Unread[] = []
  let fewer = false
  for (const [field, zone] of OWN_FIELDS) {
    let simple = false
    for (const words of phrases(skin[field] as string | undefined)) {
      // La suite de la même phrase : « …, mais les bons ».
      if (simple && /^(mais|et|pas)\b.*\b(bons?|bonnes?|plus|mieux)$/.test(fold(words))) continue
      const read = readWords(words, zone ?? zoneOf(fold(words)))
      // « Moins de produits, mais les bons » : elle peut l'écrire sous n'importe quel groupe.
      if ((zone === null || !read) && /\b(routine|produits?|etapes?)\b/.test(fold(words)) && FEWER.test(fold(words))) {
        fewer = simple = true
        if (!read) continue
      }
      if (read) list.push(...read.map((n, i) => ({ ...n, key: `own:${list.length + i}`, mine: [] })))
      else unread.push({ words, doctor: DOCTOR.test(fold(words)) })
    }
  }
  const routine = skin.otherGoalsRoutine?.trim() ?? ''
  if (routine && FEWER.test(fold(routine))) fewer = true
  else unread.push(...phrases(routine).map((words) => ({ words, doctor: false })))
  return { list, unread, fewer }
}

// ── Tout ensemble ────────────────────────────────────────────────────────

/** Objectifs d'une très ancienne inscription, qui ne disent rien d'un produit. */
const CARE: ReadonlySet<ProfileGoal> = new Set([...GOAL_ORDER, ...UNSURE_GOAL, 'simplifier_routine', 'decouvrir_clean'])

const same = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x) => b.includes(x))

/** `null` : pas d'accord santé, on ne lit rien. */
export function readNeeds(preferences: unknown): GoalNeeds | null {
  const prefs = (preferences && typeof preferences === 'object' ? preferences : {}) as Record<string, unknown>
  if ((prefs.data_consent as { granted?: unknown } | null | undefined)?.granted !== true) return null
  const skin = readSkinProfile(prefs)
  const goals = (skin.goals ?? []).filter((g) => CARE.has(g))
  const own = fromOwnWords(skin)
  const guessed = same(goals, preselectedGoals(skin.concerns ?? []))
  const chosen = own.list.length + own.unread.length > 0 || own.fewer || (goals.length > 0 && !guessed)
  const hair = skin.hairConcerns ?? []

  if (!chosen) {
    const unsure = (skin.concerns ?? []).flatMap((c) => UNSURE_CONCERN[c] ?? [])
    if (hair.includes('chute')) unsure.push(goalName('reduire_chute'))
    return { list: fromConcerns(skin), chosen: false, unsure, unread: [], fewer: false, clean: false }
  }
  return {
    list: [...fromGoals(goals, hair), ...own.list],
    chosen: true,
    unsure: UNSURE_GOAL.filter((g) => goals.includes(g)).map(goalName),
    unread: own.unread,
    fewer: own.fewer || goals.includes('simplifier_routine'),
    clean: goals.includes('decouvrir_clean'),
  }
}

/** A-t-elle écrit autre chose que « moins de produits » ? Ça, on ne le cherche pas seul. */
export function writesWish(skin: SkinProfile): boolean {
  const { list, unread } = fromOwnWords(skin)
  return list.length + unread.length > 0
}

/** Combien d'objectifs elle a donnés, ceux qu'on ne sait pas servir compris. */
export const goalsAsked = (n: GoalNeeds): number =>
  n.list.length + n.unsure.length + n.unread.length + (n.fewer ? 1 : 0) + (n.clean ? 1 : 0)

/**
 * Ce que montre le choix des objectifs quand elle l'ouvre : les siens, sinon ce qu'on a
 * compris de ses réponses, cheveux et corps compris. Elle corrige, elle ne recommence pas.
 */
export function goalsToStart(preferences: unknown): ProfileGoal[] {
  const prefs = (preferences && typeof preferences === 'object' ? preferences : {}) as Record<string, unknown>
  const skin = readSkinProfile(prefs)
  const needs = readNeeds(prefs)
  if (!needs || needs.chosen) return skin.goals ?? []
  // Le visage vient de ses soucis, par la même règle que l'inscription.
  const face = skin.goals ?? preselectedGoals(skin.concerns ?? [])
  const rest = GOAL_ORDER.filter((g) => {
    const at = FROM_GOAL[g]
    if (!at || at.zone === 'visage') return false
    return needs.list.some((n) => n.zone === at.zone && (n.look === at.look || (at.look === 'cuir' && n.look === 'pellicules')))
  })
  const unsure = UNSURE_GOAL.filter((g) => needs.unsure.includes(goalName(g)))
  return [...new Set([...face, ...rest, ...unsure])]
}
