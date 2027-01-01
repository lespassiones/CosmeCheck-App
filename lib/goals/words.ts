/**
 * Les phrases des objectifs, à UN SEUL endroit (`OBJECTIFS.md`, 9.3). Un nombre y est
 * toujours compté sur ce qui s'ouvre. « tes objectifs » seulement quand elle les a choisis.
 *
 * Pur, essayé dans `lib/__tests__/goalWords.test.ts`.
 */
import type { Said } from '@/lib/goals/contract'
import type { GoalZone } from '@/lib/goals/needs'

export const GOALS = {
  page: 'Pour toi',
  change: 'Changer',
  edit: {
    page: 'Tes objectifs',
    intro: 'On cherche des produits pour ça, et qui te vont.',
    /** Elle n'a coché que la routine : rien ne se cherche avec ça seul. */
    hint: 'Ajoute ce que tu veux pour ta peau ou tes cheveux.',
    button: 'Trouver mes produits',
  },
  waiting: 'On cherche les produits qui te vont…',
  searching: "On lit les listes d'ingrédients…",
  failed: { text: "On n'a pas pu chercher. Vérifie ta connexion, puis réessaie.", button: 'Réessayer' },
  empty: {
    title: "On n'a rien trouvé d'assez bon pour toi.",
    text: 'On préfère te le dire plutôt que te proposer un produit qui ne te va pas.',
    button: 'Changer mes objectifs',
  },
  noConsent: {
    text: 'Cette page se sert de tes réponses. Tu peux donner ton accord dans ton profil.',
    button: 'Ouvrir mon profil',
  },
  mine: 'Le tien',
  compare: 'Compare-les',
  composition: 'Sa composition',
  legend: "Une coche : il a un bon ingrédient pour ça. Deux : c'est un de ses ingrédients principaux, ou il est fait pour ça.",
  notPromise: "Cocher, c'est avoir un ingrédient connu pour ça. Ce n'est pas une promesse de résultat.",
  sheet: 'Voir sa fiche',
  add: 'Ajouter à ma routine',
  added: 'Dans ta routine',
  addFailed: "Je n'ai pas pu l'ajouter. Réessaie.",
  next: (n: number): string => (n > 1 ? `Voir les ${n} suivants` : 'Voir le suivant'),
  first: 'Revenir aux premiers',
}

// ── Les phrases qui comptent (`OBJECTIFS.md`, 9.3) ───────────────────────
// `n` : tous les produits trouvés. `s` : ceux par lesquels commencer. `ticked` sur `asked` :
// objectifs cochés sur donnés. Elles reçoivent des nombres et des mots, jamais son profil.

/** Espace insécable : un nombre ne quitte pas son mot. */
const NB = String.fromCharCode(0xa0)
const TITLE_MAX = 54
const SUB_MAX = 70

const et = (items: readonly string[]): string =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`
const quoted = (words: string): string => `«${NB}${words}${NB}»`
const said = (before: string, strong: string, after: string): Said => ({ text: `${before}${strong}${after}`, strong })

const productsOf = (n: number): string => (n > 1 ? `${n}${NB}produits` : 'un produit')
const objectives = (n: number): string => `${n}${NB}objectifs`

/** « 6 produits » */
export const countLabel = (n: number): string => `${n}${NB}produit${n > 1 ? 's' : ''}`

interface Ticked {
  /** Elle a choisi ses objectifs. Sinon ils sont devinés, et le mot « objectif » ne s'écrit pas. */
  chosen: boolean
  ticked: number
  asked: number
}

/** « tes 5 objectifs », « 4 de tes 5 objectifs », « ton objectif ». */
const ofHers = ({ ticked, asked }: Ticked): string =>
  asked === 1 ? 'ton objectif' : ticked >= asked ? `tes ${objectives(asked)}` : `${ticked} de tes ${objectives(asked)}`

/** « ta peau et tes cheveux » */
function partsOf(zones: readonly GoalZone[]): string {
  return et([...(zones.some((z) => z !== 'cheveux') ? ['ta peau'] : []), ...(zones.includes('cheveux') ? ['tes cheveux'] : [])])
}

/** `mine`, `zones` : ceux pour lesquels il y a au moins un produit. */
export function foundTitle(f: Ticked & { n: number; mine: readonly string[]; zones: readonly GoalZone[] }): Said {
  const strong = productsOf(f.n)
  const found = (rest: string) => said('On a trouvé ', strong, ` pour ${rest}`)
  if (f.chosen) return found(ofHers(f))
  const words = et(f.mine)
  const whole = found(words)
  if (words && whole.text.length <= TITLE_MAX) return whole
  const start = f.n > 1 ? strong : 'Un produit'
  const short = said('', start, ` pour ${words}`)
  return words && short.text.length <= TITLE_MAX ? short : found(partsOf(f.zones))
}

export function coveredTitle(f: { chosen: boolean; asked: number; mine: readonly string[] }): Said {
  if (f.chosen) return said('Ta routine coche ', `déjà ${f.asked === 1 ? 'ton objectif' : `tes ${objectives(f.asked)}`}`, '')
  const line = (who: string) => said('Ta routine a ', 'déjà de bons ingrédients', ` pour ${who}`)
  const whole = line(et(f.mine))
  return f.mine.length > 0 && whole.text.length <= TITLE_MAX ? whole : line('toi')
}

export const chooseTitle = (): Said => said('Que veux-tu pour ', 'ta peau et tes cheveux', `${NB}?`)

/** Ce que la carte dit sous son titre, et sur son bouton, quand elle n'a rien trouvé à montrer. */
export const GOAL_CARD = {
  choose: { sub: 'Choisis tes objectifs, on cherche les produits qui te vont.', button: 'Choisir mes objectifs' },
  covered: { sub: 'Rien à acheter : garde tes produits.', button: 'Voir ma routine' },
}

/** « sans parfum ni alcool ». Vide : trop long à citer. `null` : elle n'évite rien. */
const without = (avoided: readonly string[] | null): string | null =>
  avoided === null
    ? null
    : avoided.length === 1
      ? `sans ${avoided[0]}`
      : avoided.length === 2
        ? `sans ${avoided[0]} ni ${avoided[1]}`
        : 'sans ce que tu évites'

/** « Sans parfum ni alcool » : la ligne de la comparaison. */
export function withoutLabel(avoided: readonly string[] | null): string | null {
  const words = without(avoided)
  return words && `S${words.slice(1)}`
}

/** « Ils vont à ta peau mixte, sans parfum ni alcool. » `skin` : « ta peau mixte ». `null` : pas dite. */
export function suitsLine(f: { n: number; skin: string | null; zones: readonly GoalZone[]; avoided: readonly string[] | null }): string {
  const many = f.n > 1
  const words = without(f.avoided)
  const end = words ? `, ${words}.` : '.'
  const hasSkin = f.zones.some((z) => z !== 'cheveux')
  const parts = [...(hasSkin && f.skin ? [`à ${f.skin}`] : []), ...(f.zones.includes('cheveux') ? ['à tes cheveux'] : [])]
  const line = `${many ? 'Ils vont' : 'Il va'} ${et(parts)}${end}`
  return parts.length > 0 && (!hasSkin || f.skin) && line.length <= SUB_MAX ? line : `${many ? 'Ils te vont' : 'Il te va'}${end}`
}

/** Sous les photos : « 2 suffisent pour tout cocher. » `null` : il les faut tous. */
export function enoughLine(f: Ticked & { n: number; s: number }): string | null {
  if (f.s === f.n || f.s < 1) return null
  const enough = f.s > 1 ? `${f.s} suffisent` : 'Un seul suffit'
  if (f.ticked === 1) return `${enough}.`
  return f.chosen && f.ticked < f.asked ? `${enough} pour ces ${f.ticked}.` : `${enough} pour tout cocher.`
}

export function cardButton(n: number, premium: boolean): string {
  if (premium) return n > 1 ? 'Les comparer' : 'Le voir'
  return n > 1 ? 'Voir lesquels' : 'Voir lequel'
}

/** « 472 listes d'ingrédients lues : 312 contiennent ce que tu évites. » */
export function proofLine(looked: number, avoided: number): string {
  const lists = looked > 1 ? `${looked} listes d'ingrédients lues` : "1 liste d'ingrédients lue"
  return avoided > 0 ? `${lists} : ${avoided} ${avoided > 1 ? 'contiennent' : 'contient'} ce que tu évites.` : `${lists} pour toi.`
}

export const wantsTitle = (chosen: boolean): string => (chosen ? 'Tes objectifs' : "Ce qu'on a compris de toi")
export const WANTS = { fewer: 'Une routine simple', clean: 'Des produits bien notés' }

export const startTitle = (s: number): string => (s > 1 ? `Commence par ces ${s}` : 'Commence par celui-là')

/** Une phrase par ligne, trois au plus. `simple` : elle veut une routine simple, et ils sont assez peu. */
export function startLines(f: Ticked & { s: number; clean: boolean; simple: boolean }): string[] {
  const many = f.s > 1
  const who = many ? `À eux ${f.s}, ils cochent` : 'À lui seul, il coche'
  const all = f.ticked >= f.asked
  const lines: string[] = []
  if (f.ticked > 1 && f.chosen) lines.push(`${who} ${ofHers(f)}.`)
  else if (f.ticked > 1 && all) lines.push(`${who} tout.`)
  if (f.clean) lines.push(many ? `Tous ont 4${NB}étoiles ou plus.` : `Il a 4${NB}étoiles ou plus.`)
  if (f.simple) lines.push(many ? `${countLabel(f.s)}, pas plus : ta routine reste simple.` : 'Un seul produit : ta routine reste simple.')
  return lines
}

export const flaggedTitle = (n: number): string =>
  `${n > 1 ? 'Ils cochent' : 'Il coche'} beaucoup, mais pas pour toi`

/** « Coche 3 de tes 5 objectifs ». Devinés : « A un bon ingrédient pour tes boutons et tes taches ». */
export const flaggedSaid = (f: Ticked & { mine: readonly string[] }): string =>
  f.chosen ? `Coche ${ofHers(f)}` : `A un bon ingrédient pour ${f.mine.length > 0 ? et(f.mine.slice(0, 2)) : 'toi'}`

/** Le bouton du bas, en gratuit. `n` : ce qui est fermé. `others` : elle en voit déjà un. */
export function openButton(n: number, others: boolean): string {
  if (others) return n > 1 ? `Voir les ${n}${NB}autres` : "Voir l'autre"
  return n > 1 ? `Voir mes ${productsOf(n)}` : 'Voir mon produit'
}

export const HONEST_TITLE = "Ce qu'on ne te promet pas"

/** Une ligne par cas, aucun oublié. `notFound` : demandé, cherché, et rien qui lui va. */
export function honestLines(f: {
  unsure: readonly string[]
  unread: readonly { words: string; doctor: boolean }[]
  notFound: readonly string[]
}): string[] {
  return [
    ...f.unsure.map((name) => {
      const line = `${name} : on ne connaît pas d'ingrédient assez sûr.`
      return /chute/.test(name) ? `${line} Si elle dure, parles-en à un médecin.` : line
    }),
    ...f.unread.map(({ words, doctor }) =>
      doctor
        ? `${quoted(words)} : demande plutôt à un médecin ou à un pharmacien.`
        : `${quoted(words)} : ça ne se lit pas dans une liste d'ingrédients.`,
    ),
    ...f.notFound.map((label) => `${label} : on n'a rien trouvé qui te va pour l'instant.`),
  ]
}
