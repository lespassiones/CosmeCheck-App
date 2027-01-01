/**
 * Ce que dit la liste d'ingrédients d'un produit, chaque chose UNE fois (01/01/2027).
 *
 * L'analyse complète tenait en cinq cartes où la même chose revenait : les couleurs quatre
 * fois, les allergènes de parfum quatre fois aussi, et des noms de code tels quels
 * (« huile-esterifiee », « peg-ppg »). Il reste deux questions :
 *   - qu'est-ce qu'il y a le plus dedans, et c'est noté comment ? (`mainIngredients`,
 *     `inTraces`, et la bande) ;
 *   - qu'est-ce qu'on y trouve, et qu'est-ce qui n'y est pas ? (`contentsOf`).
 *
 * Tolère les vieilles analyses : statut inconnu, `items` qui n'est pas une liste,
 * ingrédient écrit en simple texte. Pur, essayé dans `lib/__tests__/composition.test.ts`.
 */
import { familyLabelForTag } from '@/lib/essentiel/engine'
import { getEuFragranceAllergen } from '@/lib/euAllergens'
import { normalizeColor, type AnalyseItem, type AnalyseResponse, type ColorRating, type Observation } from '@/lib/analysis/types'

/** Sa couleur, ou celle de l'ingrédient dont il est le plus proche. `null` : pas reconnu. */
export const colorOf = (i: Pick<AnalyseItem, 'colorRating' | 'dbColorRating'>): ColorRating | null =>
  normalizeColor((i.colorRating ?? i.dbColorRating) as string | null)

export type ColorCounts = Record<ColorRating | 'unknown', number>

/** Compté sur les ingrédients affichés : le nombre et la couleur ne se contredisent jamais. */
export function colorCounts(items: readonly AnalyseItem[]): ColorCounts {
  const counts: ColorCounts = { vert: 0, jaune: 0, orange: 0, rouge: 0, unknown: 0 }
  for (const item of items) counts[colorOf(item) ?? 'unknown'] += 1
  return counts
}

/** Dans l'ordre de l'étiquette, comme la bande. */
export const inOrder = (items: readonly AnalyseItem[]): AnalyseItem[] => [...items].sort((a, b) => a.position - b.position)
const nameOf = (i: Pick<AnalyseItem, 'name' | 'input'>): string => i.name || i.input || ''

// ── Ce qu'il y a le plus ─────────────────────────────────────────────────

/** La liste commence par ce qu'il y a le plus : ces cinq-là font presque tout le produit. */
const MAIN = 5
/** « AQUA », « Aqua / Water », « EAU (WATER) ». */
const WATER = /^(aqua|water|eau)\s*([/(,].*)?$/i

export interface MainIngredients {
  /** Combien on en regarde : cinq, ou moins dans une liste très courte. */
  total: number
  /** Leur nom, quand ils sont notés orange ou rouge. */
  bad: string[]
  /** Un rouge parmi eux. */
  red: boolean
  /** Tous verts. */
  clean: boolean
  /** Le tout premier est de l'eau. */
  water: boolean
}

export function mainIngredients(items: readonly AnalyseItem[]): MainIngredients {
  const main = inOrder(items).slice(0, MAIN)
  const tones = main.map(colorOf)
  return {
    total: main.length,
    bad: main.filter((_, i) => tones[i] === 'orange' || tones[i] === 'rouge').map(nameOf),
    red: tones.includes('rouge'),
    clean: main.length > 0 && tones.every((tone) => tone === 'vert'),
    water: main.length > 0 && WATER.test(nameOf(main[0]).trim()),
  }
}

/** Écrit après le parfum ou le conservateur : en toute petite quantité, moins de 1 %. */
export const isTrace = (i: Pick<AnalyseItem, 'thresholdContext'>): boolean =>
  i.thresholdContext === 'after_fragrance' || i.thresholdContext === 'after_preservative'

/** Ceux qui ne sont pas verts, et combien d'entre eux sont en toute petite quantité. */
export function inTraces(items: readonly AnalyseItem[]): { traces: number; total: number } {
  const noted = items.filter((i) => {
    const color = colorOf(i)
    return color !== null && color !== 'vert'
  })
  return { traces: noted.filter(isTrace).length, total: noted.length }
}

// ── Ce qu'on y trouve, ce qui n'y est pas ────────────────────────────────

export interface FoundIngredient {
  name: string
  slug: string | null
  color: ColorRating | null
}
export interface Found {
  key: string
  label: string
  ingredients: FoundIngredient[]
  /** Leur nombre, même quand une vieille analyse n'a pas gardé leurs noms. */
  count: number
}
export interface Contents {
  /** Le moins bien noté d'abord. */
  found: Found[]
  /** « parabens », « silicones »… du plus connu au moins connu. */
  without: string[]
}

/** Ces trois-là disaient la même chose : une seule ligne. */
const PERFUME = 'allergene-parfumant'
const PERFUME_TAGS = new Set([PERFUME, 'eu-fragrance-allergens'])
const REGULATED = 'allergene-reglemente'
/** Dit par la bande et ses phrases, ou sans rien apprendre à personne. */
const SAID_ELSEWHERE = new Set(['water-based', 'coverage', 'top-list-warning', 'after-fragrance'])

/** « Sans… », dans cet ordre. */
const WITHOUT: Record<string, string> = {
  paraben: 'parabens',
  silicone: 'silicones',
  sulfate: 'sulfates',
  'huile-minerale': 'huiles minérales',
  'parfum-synthese': 'parfums de synthèse',
  [PERFUME]: 'allergènes de parfum',
  'colorant-synthese': 'colorants de synthèse',
  conservateur: 'conservateurs',
  'filtre-uv': 'filtres UV',
  'ammonium-quaternaire': 'ammoniums quaternaires',
  ethoxyle: 'composés éthoxylés',
  propoxyle: 'composés propoxylés',
  [REGULATED]: 'allergènes réglementés',
  'huile-essentielle': 'huiles essentielles',
  cmr: 'substances classées CMR',
  ogm: 'OGM',
}
const RANK = Object.keys(WITHOUT)

const WORSE: Record<ColorRating, number> = { rouge: 0, orange: 1, jaune: 2, vert: 3 }
const worst = (f: Found): number => Math.min(4, ...f.ingredients.map((i) => (i.color ? WORSE[i.color] : 4)))

const key = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]/g, '')

/** Le nom d'une famille, jamais son nom de code. */
function labelOf(o: Observation): string {
  if (o.tag === 'cmr') return 'Substances classées CMR'
  if (o.label && o.label !== o.tag) return o.label
  const known = familyLabelForTag(o.tag)
  if (known) return known
  const words = o.tag.replace(/-/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function contentsOf(result: Pick<AnalyseResponse, 'items' | 'observations' | 'euFragranceAllergens'>): Contents {
  const byName = new Map<string, AnalyseItem>()
  for (const item of inOrder(result.items).reverse()) {
    for (const n of [item.input, item.name]) if (n) byName.set(key(n), item)
  }
  const read = (name: string, slug?: string | null, color?: string | null): FoundIngredient => {
    const item = byName.get(key(name))
    return { name, slug: slug ?? item?.slug ?? null, color: item ? colorOf(item) : normalizeColor(color ?? null) }
  }
  const ingredientsOf = (o: Observation): FoundIngredient[] =>
    (Array.isArray(o.items) ? o.items : [])
      .map((raw) => (typeof raw === 'string' ? read(raw) : read(raw?.name ?? '', raw?.slug, raw?.colorRating)))
      .filter((i) => i.name)

  const observations = Array.isArray(result.observations) ? result.observations : []
  const found: Found[] = []
  const without = new Map<string, string>()

  for (const o of observations) {
    if (SAID_ELSEWHERE.has(o.tag) || PERFUME_TAGS.has(o.tag)) continue
    if (o.count > 0) found.push({ key: o.tag, label: labelOf(o), ingredients: ingredientsOf(o), count: o.count })
    else without.set(o.tag, WITHOUT[o.tag] ?? labelOf(o).toLowerCase())
  }

  // Les allergènes de parfum : la famille de la base, et les 26 que l'Europe fait écrire.
  const perfume: FoundIngredient[] = []
  const add = (i: FoundIngredient) => {
    if (i.name && !perfume.some((p) => key(p.name) === key(i.name))) perfume.push(i)
  }
  const tagged = observations.filter((o) => o.tag === PERFUME)
  tagged.flatMap(ingredientsOf).forEach(add)
  for (const item of inOrder(result.items)) {
    const known = [item.name, item.input].map((n) => (n ? getEuFragranceAllergen(n) : null)).find(Boolean)
    if (known) add(read(nameOf(item), item.slug))
  }
  const perfumeCount = Math.max(perfume.length, ...tagged.map((o) => o.count), result.euFragranceAllergens?.detected?.length ?? 0)
  if (perfumeCount > 0) found.push({ key: PERFUME, label: 'Allergènes de parfum', ingredients: perfume, count: perfumeCount })
  else without.set(PERFUME, WITHOUT[PERFUME])

  // « Réglementés » reprenait les mêmes noms : il n'en reste que les autres.
  const regulated = found.find((f) => f.key === REGULATED)
  if (regulated && perfumeCount > 0 && regulated.ingredients.length > 0) {
    regulated.ingredients = regulated.ingredients.filter((i) => !perfume.some((p) => key(p.name) === key(i.name)))
    regulated.count = regulated.ingredients.length
    regulated.label = 'Autres allergènes réglementés'
  }

  return {
    found: found.filter((f) => f.count > 0).sort((a, b) => worst(a) - worst(b) || b.count - a.count),
    without: [...without]
      .sort(([a], [b]) => (RANK.includes(a) ? RANK.indexOf(a) : RANK.length) - (RANK.includes(b) ? RANK.indexOf(b) : RANK.length))
      .map(([, name]) => name),
  }
}
