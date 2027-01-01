/**
 * « Pourquoi 39 % ? » : les vraies raisons d'un score, en points rouges et verts (Brian,
 * 01/01/2027). Remplace « Le calcul de ton score », ses flèches et ses mots de chimiste.
 *
 * Tout vient des lignes du calcul (`personal-insights/compat.ts`) : rien n'est ajouté, et
 * aucune IA n'est appelée. Ce module les redit en mots de tous les jours, réunit celles qui
 * disent la même chose, et garde les noms d'étiquette à part (`names`), pour qui veut voir.
 *
 * Ce qui le défavorise d'abord quand le score est bas, ce qui le favorise d'abord quand il
 * est bon. Pur, essayé dans `lib/__tests__/whyScore.test.ts`.
 */
import { LEXIQUE, motsDits, motsTrouves } from '../../supabase/functions/_shared/motsEvites'

import type { CompatBreakdown, CompatLine } from '@/lib/analysis/personalBlocks'
import { FAMILY_WORDS, KINDS, OIL, PLAIN, ROLES } from '@/lib/analysis/whyWords'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { prettyInci } from '@/lib/onboarding/verdict'
import type { IngredientFamily } from '@/lib/restrictions/check'
import { capital } from '@/lib/utils/capital'

export interface WhyReason {
  good: boolean
  text: string
  /** Les noms exacts, tels que sur l'étiquette quand on les y trouve. Vide : rien de plus à dire. */
  names: string[]
}

export interface WhyScore {
  title: string
  reasons: WhyReason[]
  /** Sous les points, quand sa peau n'a pas compté. */
  note: string | null
}

interface Item {
  position: number
  name?: string | null
  input?: string
  tags?: readonly string[] | null
  colorRating?: string | null
}

export interface WhyFacts {
  score: number
  /** Sa note sur 20, celle des étoiles de la fiche. `null` : pas de note. */
  note: number | null
  relevance: 'personal' | 'product_only'
  breakdown: CompatBreakdown
  hair: boolean
  /** Produit pour le corps, et sa peau n'y est pas la même que sur le visage : on le précise. */
  body: boolean
  items: readonly Item[]
  families: readonly IngredientFamily[]
}

const NB = '\u00a0'
const PERFUME = 'Parfum (synthèse)'
const ALLERGENS = ['Allergènes parfumants', 'Allergènes réglementés']
/** Au-delà, les points ne se lisent plus d'un coup d'œil : le reste est compté. */
const REDS = 6
const GREENS = 3

const plain = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/’/g, "'")
    .trim()
const nameOf = (i: Item): string => (i.name ?? i.input ?? '').trim()
/** Un nom du calcul : « LANOLIN » devient « Lanolin », « Huile de sésame » reste comme il est. */
const tidy = (said: string): string => (said === said.toUpperCase() ? prettyInci(said) : capital(said))
const unique = (list: readonly string[]): string[] => [...new Map(list.filter(Boolean).map((n) => [plain(n), n])).values()]
const count = (n: number, one: string, many: string): string => (n > 1 ? `${n}${NB}${many}` : one)

/** Les lignes du calcul, triées par sorte. */
function read(lines: readonly CompatLine[]) {
  const out = {
    useful: [] as string[],
    usefulCount: 0,
    chosen: [] as string[],
    sensed: [] as string[],
    against: [] as { name: string; need: string }[],
    cap: null as { n: number; color: 'rouge' | 'orange' } | null,
  }
  for (const { label } of lines) {
    const useful = /^(\d+) actifs? utiles? à ton profil : (.+)$/.exec(label)
    const against = /^(.+?) : à éviter pour (.+)$/.exec(label)
    const chosen = /^(.+) : ta restriction$/.exec(label)
    const sensed = /^(.+) : sensibilité de ton profil$/.exec(label)
    const cap = /^Plafond : (\d+) ingrédients? (rouge|orange)/.exec(label)
    if (useful) {
      out.usefulCount += Number(useful[1])
      out.useful.push(...useful[2].replace(/…$/, '').split(', ').map((n) => n.trim()).filter(Boolean))
    } else if (chosen) out.chosen.push(chosen[1])
    else if (sensed) out.sensed.push(sensed[1])
    else if (cap) out.cap = { n: Number(cap[1]), color: cap[2] as 'rouge' | 'orange' }
    else if (against) out.against.push({ name: against[1], need: against[2] })
  }
  return out
}

const DRYING = /^alco(ol|hol)|alcohol denat/
const PERFUME_NAME = /\b(parfum|fragrance)\b/
const PERFUME_ALLERGEN =
  /limonene|linalool|citronell|geraniol|\bcitral\b|coumarin|eugenol|cinnam|benzyl (salicylate|benzoate|alcohol)|isomethyl ionone|farnesol|anise alcohol|butylphenyl|evernia|allergene/
const CLOGS =
  /cocos nucifera|coconut|huile de coco|cacao|cocoa|isopropyl|myristyl myristate|triticum|germe de ble|wheat germ|linum|linseed|huile de lin|laureth-4|oleth-3|lanolin|butyl stearate|decyl oleate|cetyl acetate/
const GREASY = /huile|beurre|\boil\b|butter|\bcire\b|\bwax\b/
/** Ses boutons, ses pores, son gras : là, un corps gras est de trop. */
const OILY_NEED = /grasse|imperfection|bouton|pore|points? noirs?|acne|sebum|brillance/

export function whyScore(f: WhyFacts): WhyScore {
  const calc = read(f.breakdown.lines)
  const mine = f.hair ? 'tes cheveux' : 'ta peau'
  /** « ta peau sèche » ne dit pas laquelle quand son visage et son corps sont différents. */
  const need = (said: string): string => (f.body ? said.replace(/^ta peau (.+)$/, 'la peau $1 de ton corps') : said)

  const labelled = (test: (i: Item) => boolean): string[] => unique(f.items.filter(test).map((i) => prettyInci(nameOf(i))))
  const tagOf = (label: string) => f.families.find((x) => x.name === label)?.tagSlug
  const inFamily = (label: string): string[] => {
    const tag = tagOf(label)
    if (tag) return labelled((i) => Boolean(i.tags?.includes(tag)))
    const word = LEXIQUE.find((m) => m.nom === label)
    const here = word ? motsTrouves(f.items.map((i) => ({ ...i, input: i.input ?? '' })), [word]) : []
    return unique(here.map((m) => prettyInci(m.inciName)))
  }

  /** « des silicones », « du parfum ». `null` : un nom d'étiquette, qui ne se dit pas avec un article. */
  const words = (label: string): string | null => {
    const word = FAMILY_WORDS[label] ?? LEXIQUE.find((m) => m.nom === label)?.phrase
    if (word) return word
    const family = f.families.some((x) => x.name === label)
    return family && /^\S+s\b/.test(label) ? `des ${label.charAt(0).toLowerCase()}${label.slice(1)}` : null
  }

  const reds: WhyReason[] = []
  const red = (text: string, names: readonly string[] = []) => void reds.push({ good: false, text, names: unique(names) })

  // ── Une allergie qu'elle a écrite : avant tout le reste ──
  const allergy = calc.against.filter((a) => a.need.startsWith('ton allergie'))
  const allergyWords = new Map<string, string[]>()
  for (const a of allergy) {
    const said = /\((.+)\)/.exec(a.need)?.[1] ?? a.name
    allergyWords.set(said, [...(allergyWords.get(said) ?? []), a.name])
  }
  for (const [said, names] of allergyWords) {
    const word = motsDits(`allergie ${said}`)[0]?.phrase
    red(word ? `Contient ${word}, et tu y es allergique` : `Contient ce qui te donne une allergie : ${said}`, names.map(tidy))
  }

  // ── Ce qu'elle évite, puis ce que son profil demande d'éviter ──
  const avoided = [
    ...calc.chosen.map((label) => ({ label, after: ', que tu évites' })),
    ...calc.sensed.map((label) => ({ label, after: `, à éviter pour ${mine}` })),
  ]
  const perfume = avoided.find((a) => a.label === PERFUME || a.label === 'Parfum')
  const allergens = avoided.filter((a) => ALLERGENS.includes(a.label))
  const others = avoided.filter((a) => a !== perfume && !allergens.includes(a))
  const say = ({ label, after }: (typeof avoided)[number]) => {
    const word = words(label)
    if (word) red(`Contient ${word}${after}`, inFamily(label))
    else if (calc.chosen.includes(label)) red(`Contient ce que tu évites : ${tidy(label)}`)
    else red(`Un ingrédient à éviter pour ${mine}`, [tidy(label)])
  }
  if (perfume) say(perfume)
  // Le parfum est déjà dit : ses allergènes sont la même histoire, en plus court.
  if (allergens.length > 0) {
    red(`Contient des allergènes du parfum${perfume ? '' : allergens[0].after}`, allergens.flatMap((a) => inFamily(a.label)))
  }
  others.forEach(say)

  // ── Ce qui ne va pas à sa peau ou à ses cheveux, réuni par raison ──
  const groups = new Map<string, string[]>()
  const put = (text: string, name: string) => groups.set(text, [...(groups.get(text) ?? []), name])
  const unknown = new Map<string, string[]>()
  for (const a of calc.against) {
    if (a.need.startsWith('ton allergie')) continue
    const name = plain(a.name)
    const label = tidy(/\((.+)\)/.exec(a.name)?.[1] ?? a.name)
    const whose = need(a.need)
    const word = (PLAIN.find((p) => p.match.test(name)) ?? KINDS.find((k) => k.match.test(name)))?.what
    if (/sulfat/.test(name)) put(`Lave trop fort pour ${whose}`, label)
    else if (DRYING.test(name)) put(`Contient de l'alcool, qui assèche ${mine}`, label)
    else if (PERFUME_NAME.test(name)) put(`Contient du parfum, à éviter pour ${whose}`, label)
    else if (PERFUME_ALLERGEN.test(name)) put(`Contient des allergènes du parfum${perfume ? '' : `, à éviter pour ${whose}`}`, label)
    else if (OILY_NEED.test(plain(a.need)) && CLOGS.test(name)) put('Peut boucher tes pores', label)
    else if (OILY_NEED.test(plain(a.need)) && GREASY.test(name)) put(`Trop gras pour ${whose}`, label)
    else if (word) put(`Contient ${word}, à éviter pour ${whose}`, label)
    else unknown.set(whose, [...(unknown.get(whose) ?? []), label])
  }
  for (const [text, names] of groups) {
    const same = reds.find((r) => r.text === text)
    if (same) same.names = unique([...same.names, ...names])
    else red(text, names)
  }
  for (const [whose, names] of unknown) {
    red(`${count(names.length, 'Un ingrédient', 'ingrédients')} à éviter pour ${whose}`, names)
  }

  // ── Ses ingrédients mal notés, quand ils retirent des points et que rien ne l'a encore dit ──
  if (calc.cap) {
    const { n, color } = calc.cap
    const names = labelled((i) => i.colorRating?.toLowerCase() === color)
    const said = new Set(reds.flatMap((r) => r.names.map(plain)))
    if (names.length === 0 || names.some((x) => !said.has(plain(x)))) {
      red(`Contient ${count(n, `un ingrédient noté ${color}`, `ingrédients notés ${color}${color === 'rouge' ? 's' : ''}`)}`, names)
    }
  }

  // ── Sa composition : d'où part le score. Les mots de ses étoiles ──
  const greens: WhyReason[] = []
  const rating = f.note ?? f.breakdown.base / 5
  if (rating >= 13) greens.push({ good: true, text: `${rating >= 17 ? 'Très bonne' : 'Bonne'} composition au départ`, names: [] })
  else if (rating >= 9) red('Composition moyenne au départ')
  // La vraie cause : elle passe devant.
  else reds.unshift({ good: false, text: 'Composition mal notée au départ', names: [] })

  // ── Ce qui l'aide ──
  const kinds = new Map<string, { text: string; does: string; names: string[] }>()
  const more: string[] = []
  for (const said of unique(calc.useful)) {
    const name = plain(said)
    const known = PLAIN.find((p) => p.match.test(name))
    const role = known ? undefined : ROLES.find((r) => r.match.test(name))
    const match = known?.match ?? role?.match
    if (known && match) {
      const does = f.hair && known.hair !== undefined ? known.hair : known.does
      const text = `Contient ${known.what}, ${does}`
      if (does) kinds.set(text, { text, does, names: labelled((i) => match.test(plain(nameOf(i)))) })
      else more.push(said)
    } else if (role && match) {
      const text = role.text(mine)
      kinds.set(text, { text, does: text, names: labelled((i) => match.test(plain(nameOf(i)))) })
    } else if (OIL.test(name)) {
      const oil = `${name.startsWith('huile') ? "de l'" : 'du '}${said.toLowerCase()}`
      kinds.set(oil, { text: `Contient ${oil}, qui nourrit`, does: 'qui nourrit', names: [] })
    } else more.push(said)
  }
  // Un bienfait différent à chaque ligne : « hydrate », « nourrit », « apaise ».
  const all = [...kinds.values()]
  const first = all.filter((k, i) => all.findIndex((o) => o.does === k.does) === i)
  const inOrder = [...first, ...all.filter((k) => !first.includes(k))]
  const left = Math.max(0, calc.usefulCount - unique(calc.useful).length) + more.length
  const room = GREENS - (inOrder.length > GREENS || left > 0 ? 1 : 0)
  for (const k of inOrder.slice(0, room)) greens.push({ good: true, text: k.text, names: k.names })
  const rest = inOrder.slice(room)
  const n = left + rest.length
  if (n > 0) {
    const other = inOrder.length > 0
    greens.push({
      good: true,
      text: `${count(n, `Un ${other ? 'autre ' : ''}ingrédient utile`, `${other ? 'autres ' : ''}ingrédients utiles`)} pour ${mine}`,
      names: unique([...rest.flatMap((k) => k.names), ...more.map(tidy)]),
    })
  }

  const shown = reds.length > REDS ? [...reds.slice(0, REDS - 1), together(reds.slice(REDS - 1))] : reds
  return {
    title: `Pourquoi ${Math.round(f.score)}${NB}%${NB}?`,
    reasons: f.score < GOOD_FOR_YOU ? [...shown, ...greens] : [...greens, ...shown],
    note:
      f.relevance === 'product_only'
        ? 'Pour ce produit, on regarde sa composition et ce que tu évites.'
        : f.breakdown.lines.length === 0
          ? `Rien dedans n'aide ni ne gêne ${mine}.`
          : null,
  }
}

const together = (reds: readonly WhyReason[]): WhyReason => ({
  good: false,
  text: `${reds.length}${NB}autres points contre lui`,
  names: unique(reds.flatMap((r) => (r.names.length > 0 ? r.names : [r.text]))),
})
