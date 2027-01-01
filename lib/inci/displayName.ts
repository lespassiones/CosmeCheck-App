/**
 * Le nom d'un ingrédient pour quelqu'un qui n'est pas chimiste : en français
 * d'abord, le nom de l'emballage (INCI) après, en petit. Pur, testé dans
 * `lib/__tests__/displayName.test.ts`.
 *
 * Pourquoi (01/01/2027) : « 1 ingrédient noté orange : PEG-40 Hydrogenated Castor
 * Oil » ne disait rien à personne, sur l'écran qui doit faire comprendre.
 *
 * Dans l'ordre : les mots de tous les jours ; sa famille, quand le nom français de sa
 * fiche reste un nom de laboratoire (« 4-Hydroxybenzoate de méthyle » : parabène) ; le
 * nom français de sa fiche ; à quoi il sert. Sinon l'INCI seul. Tout vient de la base
 * ou des tables ci-dessous : rien n'est deviné.
 */
import { commonNameForRaw } from '@/lib/inciCommonNames'

export interface NamedIngredient {
  /** Nom INCI, tel que la base l'écrit. */
  name: string
  slug?: string | null
  /** Nom français de la fiche ingrédient. */
  fr?: string | null
  tags?: readonly string[] | null
  /** À quoi il sert, en français, le rôle principal d'abord. */
  functions?: readonly string[] | null
}

export interface ShownName {
  /** En français, sans majuscule : « huile de ricin hydrogénée et éthoxylée ». */
  main: string
  /** Nom de l'emballage, quand il dit autre chose que `main`. */
  inci: string | null
}

// ── Nom INCI ─────────────────────────────────────────────────────────────

const ACRONYMS = /\b(Bht|Bha|Edta|Ppg|Mea|Dea|Mipa|Tipa|Pca|Pvp|Ptfe|Ci|Dmdm|Vp|Va)\b/g

/** « PEG-40 HYDROGENATED CASTOR OIL » devient « PEG-40 Hydrogenated Castor Oil » ; « BHT » reste « BHT ». */
export const inciLabel = (name: string): string =>
  name
    .toLowerCase()
    .replace(/(^|[\s(/-])([a-z])/g, (_m, before: string, letter: string) => before + letter.toUpperCase())
    .replace(/\bPeg\b/g, 'PEG')
    .replace(/\bDenat\b/g, 'denat')
    .replace(ACRONYMS, (s) => s.toUpperCase())

// ── Les mots de tous les jours ───────────────────────────────────────────

/** Les plus courants, quand la fiche donne un sigle, un nom de laboratoire ou rien. */
const EVERYDAY: Record<string, string> = {
  'alcohol-denat-': 'alcool dénaturé',
  'benzyl-alcohol': 'conservateur',
  bht: 'antioxydant de synthèse',
  bha: 'antioxydant de synthèse',
  triethanolamine: "régulateur d'acidité",
  'cocamide-dea': 'agent moussant',
  'cocamide-mea': 'agent moussant',
  'mineral-oil': 'huile minérale',
  'isopropyl-myristate': 'corps gras',
  'hydrogen-peroxide': 'eau oxygénée',
  'sodium-borate': 'borax',
  formaldehyde: 'formol',
  // Interdite dans les soins de la peau : elle garde son nom, on ne l'habille pas d'une fonction.
  hydroquinone: 'hydroquinone',
  polyethylene: 'plastique',
  'polyethylene-terephthalate': 'plastique',
  'polymethyl-methacrylate': 'plastique',
  'nylon-12': 'nylon',
  ptfe: 'téflon',
  hexamethylindanopyran: 'musc de synthèse',
  'zinc-pyrithione': 'antipelliculaire',
  climbazole: 'antipelliculaire',
}
const EVERYDAY_LIKE: readonly [RegExp, string][] = [
  [/^(sodium|ammonium|tea|magnesium|mipa)-(lauryl|laureth|myreth|coco)-sulfate$/, 'sulfate lavant'],
  [/trimonium-(chloride|bromide|methosulfate)$/, 'agent démêlant'],
]

type Words = readonly (readonly [string, string])[]

/** Familles plus parlantes que le nom de l'ingrédient. La première qui va gagne. */
const FAMILIES: Words = [
  ['paraben', 'parabène'],
  ['pfas', 'PFAS'],
  ['allergene-parfumant', 'allergène de parfum'],
  ['silicone', 'silicone'],
  ['sulfate', 'sulfate lavant'],
  ['sel-aluminium', "sel d'aluminium"],
  ['phtalate', 'phtalate'],
  ['colorant-capillaire', 'colorant pour cheveux'],
]
/** Les mêmes, mais un extrait de thé vert reste un extrait de thé vert, même rangé avec les filtres UV. */
const ROLES: Words = [
  ['filtre-uv', 'filtre solaire'],
  ['liberateur-formaldehyde', 'conservateur qui libère du formol'],
  ['conservateur', 'conservateur'],
  ['polymere-synthese', 'polymère de synthèse'],
]

/** À quoi il sert, quand son nom français n'apprend rien. Le plus clair gagne. */
const PURPOSES: Words = [
  ['Agent émulsifiant', 'émulsifiant'],
  ['Agent nettoyant', 'agent lavant'],
  ['Antioxydant', 'antioxydant'],
  ['Régulateur de pH', "régulateur d'acidité"],
  ['Humectant', 'hydratant'],
  ['Emollient', 'adoucissant'],
  ['Agent fixant', 'agent fixant'],
  ['Gélifiant', 'épaississant'],
  ['Tensioactif', 'émulsifiant'],
  ['Agent de contrôle de la viscosité', 'épaississant'],
  ['Solvant', 'solvant'],
]

// ── Le nom français de la fiche ──────────────────────────────────────────

const fold = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

/** « Vaseline (Gelée de pétrole) » et « Méthanal / Formol » : le premier nom suffit. Un sigle seul (« DLS ») ne dit rien. */
function cleanFrench(raw: string | null | undefined): string | null {
  const s = (raw ?? '')
    .replace(/\s*\([^)]*\)/g, '')
    .split(/\s+\/\s+|\s+ou\s+/)[0]
    .trim()
  if (!s || /^[A-Z]{2,5}$/.test(s)) return null
  // « Soude Caustique » s'écrit sans majuscules ; « EDTA » les garde.
  return s.replace(/\p{L}+/gu, (w) => (/^\p{Lu}\p{Ll}+$/u.test(w) ? w.toLowerCase() : w))
}

const LINK_WORDS = new Set(['de', 'd', 'du', 'des', 'et', 'la', 'le', 'l', 'and'])
const words = (s: string): string[] =>
  fold(s)
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !LINK_WORDS.has(w))
    .map((w) => w.replace(/ique$/, 'ic').replace(/es?$/, ''))
    .sort()

/** Égaux à une lettre près (« linalol » et « linalool »). */
function almost(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 5) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  let j = 0
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++
  return Math.max(a.length, b.length) - i - j <= 1
}

/** Le même nom écrit en français : « stéarate de PEG-100 » et « PEG-100 Stearate ». */
function sameName(a: string, b: string): boolean {
  const x = words(a)
  const y = words(b)
  return x.length === y.length && x.every((w, i) => almost(w, y[i]))
}

/** Une plante ou une matière de tous les jours : son nom dit tout. */
const NATURE = /^(huile|beurre|cire|extrait|eau|jus|gomme|poudre|vitamine|argile|miel|amidon|sel|colorant)\b/
/** D'autres mots qu'on connaît sans être chimiste, même quand l'INCI est le même. */
const KNOWN_WORD =
  /^(acide|alcool|vaseline|paraffine|parfum|arome|talc|mica|soufre|zinc|oxyde|glycerine|cafeine|menthol|camphre|uree|panthenol|retinol|niacinamide|allantoine|squalane|betaine)\b/

/** Le nom que la personne a choisi elle-même : celui de sa fiche, sans passer par la famille. */
export function chosenName(i: NamedIngredient): ShownName {
  return withLabel(commonNameForRaw(i.name) ?? cleanFrench(i.fr), i)
}

/** Le nom le plus parlant d'un ingrédient qu'on signale. */
export function shownName(i: NamedIngredient): ShownName {
  const slug = i.slug ?? ''
  const tags = i.tags ?? []
  const french = cleanFrench(i.fr)
  const plain = french ? fold(french) : ''
  const from = (table: Words, has: readonly string[]) => table.find(([key]) => has.includes(key))?.[1]
  const main =
    EVERYDAY[slug] ??
    EVERYDAY_LIKE.find(([re]) => re.test(slug))?.[1] ??
    commonNameForRaw(i.name) ??
    from(FAMILIES, tags) ??
    (NATURE.test(plain) ? french : null) ??
    from(ROLES, tags) ??
    (french && (!sameName(french, i.name) || KNOWN_WORD.test(plain)) ? french : null) ??
    from(PURPOSES, i.functions ?? []) ??
    french
  return withLabel(main, i)
}

function withLabel(found: string | null | undefined, i: NamedIngredient): ShownName {
  const label = inciLabel(i.name)
  const main = found?.replace(/\s*\([^)]*\)/g, '')
  if (!main) return { main: label, inci: null }
  return { main, inci: sameName(main, i.name) ? null : label }
}

export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/** « huile de ricin hydrogénée et éthoxylée (PEG-40 Hydrogenated Castor Oil) ». L'écran met la parenthèse en petit. */
export function nameLine({ main, inci }: ShownName): string {
  // Une parenthèse dans une parenthèse se lit mal : « CI 77891 (Titanium Dioxide) ».
  return inci ? `${main} (${inci.replace(/\s*\([^)]*\)/g, '')})` : main
}

/** Découpe une ligne pour l'écran : ce qui est entre parenthèses se dit en petit. */
export function splitSmall(line: string): { text: string; small: boolean }[] {
  return line
    .split(/(\([^()]*\))/)
    .filter((part) => part !== '')
    .map((part) => ({ text: part, small: part.startsWith('(') }))
}
