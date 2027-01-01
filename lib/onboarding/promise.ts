/**
 * La promesse et la pépite (31/12/2026) : ce que dit le devant du flacon, ce que
 * dit la liste. Aucun import, aucune IA, aucun appel réseau, aucun crédit.
 *
 * Répond à deux questions sur le produit scanné, avec la lecture déjà faite au
 * verdict (`cosme_check_match_inci_batch`, colonnes slug, name, translation_fr,
 * tags) :
 *   1. `answerPromise` : ce produit a-t-il de quoi faire ce qu'il promet ?
 *   2. `gem`           : la phrase vraie et surprenante sur CE produit.
 *
 * Règles : on cite un ingrédient et sa QUANTITÉ en mots (`AMOUNT`), sa place
 * ensuite, jamais un pourcentage (sous 1 %, l'ordre est libre : règlement
 * 1223/2009, article 19). On ne dit jamais qu'un ingrédient est absent (la liste
 * peut être ancienne) ni qu'un produit « ne marche pas » : on dit ce qu'on a
 * reconnu. Chaque phrase est un constat sur la liste, jamais un avis sur la marque,
 * et la personne peut toujours lire d'où il vient (« Comment je le sais ? »,
 * `HOW_*`). C'est aussi ce qui a protégé Yuka en appel : des critères
 * « parfaitement explicités au consommateur » (cour d'appel d'Aix-en-Provence,
 * 08/12/2022, n° 21/14555).
 */

export interface Ing {
  /** Place dans la liste, à partir de 1. */
  position: number
  slug: string | null
  name: string
  fr?: string | null
  tags: readonly string[]
}

export type Family = 'soin' | 'lavant' | 'cheveux' | 'autre'

const fold = (s: string | null | undefined): string =>
  (s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’]/g, "'")

/** Rayon du catalogue (`l1/l2/l3`) et nom du produit. `autre` : la question ne se pose pas. */
export function familyOf(category: string | null, name: string): Family {
  const c = category ?? ''
  const n = fold(name)
  if (/^coiffure/.test(c) || /shamp|cheveu|capill|\bhair\b/.test(n)) return /coloration/.test(c) ? 'autre' : 'cheveux'
  if (/dentaire|^parfum|deodorant|rasage|solaire|maquillage\/(?!demaquillant)|intime/.test(c)) return 'autre'
  if (/\bspf ?\d|solaire|sunscreen|deodorant|parfum d|eau de (toilette|parfum)|dentifrice|mascara|rouge a levres|fond de teint|\bpatchs?\b/.test(n)) return 'autre'
  if (/produit-de-bain|nettoyant|demaquillant/.test(c) || /gel douche|nettoyant|micellaire|savon|cleans|demaquill/.test(n)) return 'lavant'
  return 'soin'
}

export type PromiseKey =
  | 'hydrate' | 'apaise' | 'imperfections' | 'eclat' | 'age' | 'nourrit' | 'doux' | 'brillance' | 'demele' | 'pellicules' | 'autre'

/**
 * Boutons de l'écran « Qu'est-ce qu'il te promet ? », dans l'ordre d'affichage.
 * Pas d'« antichute » : la chute des cheveux se voit avec un médecin, pas sur une
 * liste d'ingrédients. Elle répond « Rien de tout ça ».
 */
export const PROMISE_OPTIONS: Record<Exclude<Family, 'autre'>, { key: PromiseKey; label: string }[]> = {
  soin: [
    { key: 'hydrate', label: 'Hydrater' },
    { key: 'nourrit', label: 'Nourrir, réparer' },
    { key: 'apaise', label: 'Apaiser' },
    { key: 'imperfections', label: 'Anti-imperfections' },
    { key: 'eclat', label: 'Éclat, anti-taches' },
    { key: 'age', label: 'Anti-âge, fermeté' },
    { key: 'autre', label: 'Rien de tout ça' },
  ],
  lavant: [
    { key: 'doux', label: 'Nettoyer en douceur' },
    { key: 'hydrate', label: 'Hydrater' },
    { key: 'apaise', label: 'Apaiser' },
    { key: 'imperfections', label: 'Purifier, matifier' },
    { key: 'autre', label: 'Rien de tout ça' },
  ],
  cheveux: [
    { key: 'nourrit', label: 'Nourrir, réparer' },
    { key: 'hydrate', label: 'Hydrater' },
    { key: 'brillance', label: 'Brillance, anti-frisottis' },
    { key: 'demele', label: 'Démêler' },
    { key: 'pellicules', label: 'Antipelliculaire' },
    { key: 'autre', label: 'Rien de tout ça' },
  ],
}

/** Bloc « DEVANT » du verdict. */
export const PROMISE_SAYS: Record<Exclude<PromiseKey, 'autre'>, string> = {
  hydrate: "Il promet d'hydrater.",
  nourrit: 'Il promet de nourrir.',
  apaise: "Il promet d'apaiser.",
  imperfections: "Il promet moins d'imperfections.",
  eclat: "Il promet de l'éclat.",
  age: 'Il promet une peau plus ferme.',
  doux: 'Il promet de la douceur.',
  brillance: 'Il promet de la brillance.',
  demele: 'Il promet de démêler.',
  pellicules: 'Il promet moins de pellicules.',
}

/** Écran du remplaçant, seulement si `answerPromise` lui répond « oui » : « Pour hydrater, il a de quoi : … ». */
export const PROMISE_FOR: Record<Exclude<PromiseKey, 'autre'>, string> = {
  hydrate: 'Pour hydrater',
  nourrit: 'Pour nourrir',
  apaise: 'Pour apaiser',
  imperfections: 'Contre les imperfections',
  eclat: "Pour l'éclat",
  age: 'Pour la fermeté',
  doux: 'Pour laver en douceur',
  brillance: 'Pour la brillance',
  demele: 'Pour démêler',
  pellicules: 'Contre les pellicules',
}

/** Mots du nom du produit qui cochent la réponse d'avance (la personne peut changer). */
const NAME_HINTS: { key: PromiseKey; re: RegExp }[] = [
  { key: 'pellicules', re: /pellicul/ },
  { key: 'imperfections', re: /imperfection|acne|purifi|matifi|anti-?brillance|sebo|sebia/ },
  { key: 'eclat', re: /eclairc|anti-?taches?|eclat|glow|bright|unifiant/ },
  { key: 'age', re: /anti-?(age|rides?)|raffermi|fermete|lift/ },
  { key: 'apaise', re: /apais|calm|sooth|\bcica/ },
  { key: 'demele', re: /demel|detangl/ },
  { key: 'brillance', re: /brillan|frisottis|frizz|lissant|gloss/ },
  { key: 'nourrit', re: /nourri|repar|repair|nutri/ },
  { key: 'hydrate', re: /hydrat|moistur/ },
  { key: 'doux', re: /\bdou(x|ce)\b|douceur|gentle/ },
]

/** Ce qu'on écrit soi-même, et qu'un nom de produit ne dit pas. */
const SAID_HINTS: typeof NAME_HINTS = [
  { key: 'imperfections', re: /bouton|points? noirs?|comedon/ },
  { key: 'age', re: /\brid(e|ule)s?\b/ },
  { key: 'eclat', re: /\btaches?\b|teint terne/ },
]

/** « Autre » : la promesse écrite avec ses mots, ramenée à une promesse connue. `autre` : aucune. */
export function writtenPromise(text: string, family: Exclude<Family, 'autre'>): PromiseKey {
  const n = fold(text)
  const said = SAID_HINTS.find((h) => h.re.test(n) && PROMISE_OPTIONS[family].some((o) => o.key === h.key))?.key
  return said ?? guessPromise(text, family) ?? 'autre'
}

/** Réponse cochée d'avance d'après le nom du produit, ou `null`. */
export function guessPromise(name: string, family: Exclude<Family, 'autre'>): PromiseKey | null {
  const n = fold(name)
  return NAME_HINTS.find((h) => h.re.test(n) && PROMISE_OPTIONS[family].some((o) => o.key === h.key))?.key ?? null
}

/**
 * Ingrédients connus pour chaque effet. `strong: false` = aide, sans être le
 * moteur. `tiny` = mis en petite quantité en général (l'acide salicylique : 2 %
 * au plus dans la plupart des produits, avis européen SCCS/1601/18) : être loin
 * dans la liste est normal.
 */
interface Known { re: RegExp; fr: string; strong: boolean; tiny?: boolean }
const k = (fr: string, re: RegExp, strong = true): Known => ({ fr, re, strong })
const tiny = (fr: string, re: RegExp): Known => ({ fr, re, strong: true, tiny: true })

const RETINOL = tiny('Rétinol', /^retin(ol|al|yl)/)
const SALICYLIC = tiny('Acide salicylique', /^salicylic-acid$/)
const HYALURONIC = tiny('Acide hyaluronique', /hyaluron/)
const PEPTIDES = tiny('Peptides', /peptide-\d|^palmitoyl-/)

const GLYCERIN = k('Glycérine', /^glycerine?$/)
const PANTHENOL = k('Panthénol', /^(d-)?panthenol$/)
const ALOE = k('Aloe vera', /^aloe-barbadensis/)
const NIACINAMIDE = k('Niacinamide', /^niacinamide$/)
const VIT_C = k('Vitamine C', /ascorbic-acid$|ascorbyl-(phosphate|glucoside)|tetrahexyldecyl-ascorbate/)
/** Efficaces contre la sécheresse, cités en dernier : ils viennent du pétrole. */
const OCCLUSIVES: Known[] = [
  k('Vaseline', /^petrolatum$/),
  k('Huile minérale', /^(paraffinum-liquidum|mineral-oil)$/),
  k('Diméthicone', /^dimethicone$/, false),
]
const OILS: Known[] = [
  k('Beurre de karité', /^butyrospermum-parkii/),
  k("Huile d'argan", /^argania-spinosa/),
  k('Huile de coco', /^cocos-nucifera-oil/),
  k("Huile d'amande douce", /^prunus-amygdalus-dulcis-oil/),
  k("Huile d'avocat", /^persea-gratissima-oil/),
  k('Huile de jojoba', /^simmondsia-chinensis/),
  k('Huile de ricin', /^ricinus-communis-seed-oil/),
  k('Huile de tournesol', /^helianthus-annuus-seed-oil/),
  k("Huile d'olive", /^olea-europaea-fruit-oil/),
  k('Squalane', /^squalane$/),
  k('Céramides', /^ceramide-/),
  k('Lanoline', /^lanolin$/),
]

const KNOWN: Record<Exclude<PromiseKey, 'autre' | 'doux'>, { soin: Known[]; cheveux?: Known[] }> = {
  hydrate: {
    soin: [GLYCERIN, HYALURONIC, k('Urée', /^urea$/), PANTHENOL, ALOE, k('Bétaïne', /^betaine$/), k('Sodium PCA', /^sodium-pca$/), k('Miel', /^mel$|^honey/), k('Propanediol', /^propanediol$/, false), ...OILS.map((o) => ({ ...o, strong: false })), ...OCCLUSIVES],
  },
  nourrit: {
    soin: [...OILS, PANTHENOL, ...OCCLUSIVES],
    cheveux: [...OILS, k('Kératine', /^hydrolyzed-keratin|^keratin/), k('Protéines', /^hydrolyzed-.*protein/), PANTHENOL, k('Amodiméthicone', /^amodimethicone$/, false)],
  },
  apaise: {
    soin: [PANTHENOL, k('Centella', /^centella-asiatica|^madecass|^asiatic/), ALOE, k('Allantoïne', /^allantoin$/), k('Bisabolol', /bisabolol$/), NIACINAMIDE, k('Avoine', /^avena-sativa/), k('Camomille', /^chamomilla|^anthemis/), k('Calendula', /^calendula/, false), k('Réglisse', /glycyrrhi/), k('Eau thermale', /thermal/)],
  },
  imperfections: {
    soin: [SALICYLIC, NIACINAMIDE, k('Zinc', /^zinc-(pca|gluconate)$/, false), k('Acide azélaïque', /azel/), k('Peroxyde de benzoyle', /^benzoyl-peroxide$/), RETINOL, k('Soufre', /^sulfur$/), k('Piroctone olamine', /^piroctone-olamine$/, false), k('Acide succinique', /^succinic-acid$/, false), k('Tea tree', /^melaleuca-alternifolia/, false), k('Acide glycolique', /^glycolic-acid$/, false), k('Gluconolactone', /^gluconolactone$/, false), k('Mangoustan', /^garcinia-mangostana/, false), k('Argile', /^kaolin$|^bentonite$/, false)],
  },
  eclat: {
    soin: [NIACINAMIDE, VIT_C, RETINOL, k('Acide azélaïque', /azel/), k('Acide tranexamique', /^tranexamic-acid$/), k('Alpha-arbutine', /arbutin$/), k('Acide kojique', /^kojic/), k('Acide glycolique', /^glycolic-acid$/), k('Acide lactique', /^lactic-acid$/, false), k('Réglisse', /glycyrrhi/, false), k('Busserole', /^arctostaphylos/, false)],
  },
  age: {
    soin: [RETINOL, k('Bakuchiol', /^bakuchiol$/, false), VIT_C, NIACINAMIDE, PEPTIDES, k('Coenzyme Q10', /^ubiquinone$/, false), k('Vitamine E', /^tocopher/, false), k('Acide hyaluronique', /hyaluron/, false), k('Centella', /^centella-asiatica/, false)],
  },
  brillance: {
    soin: [],
    cheveux: [k('Diméthicone', /^dimethicon/), k('Amodiméthicone', /^amodimethicone$/), k('Cyclopentasiloxane', /^cyclopentasiloxane$/), k("Huile d'argan", /^argania-spinosa/), k('Huile de coco', /^cocos-nucifera-oil/, false), k('Behentrimonium', /^behentrimonium/), k('Stéaramidopropyl', /^stearamidopropyl-dimethylamine$/, false), k('Huile végétale', /-(seed|fruit|kernel)-oil$/, false)],
  },
  demele: {
    soin: [],
    cheveux: [k('Behentrimonium', /^behentrimonium/), k('Cetrimonium', /^cetrimonium/), k('Stéaramidopropyl', /^stearamidopropyl-dimethylamine$|^behenamidopropyl/), k('Amodiméthicone', /^amodimethicone$/), k('Polyquaternium', /^polyquaternium/), k('Alcool gras', /^(cetearyl|cetyl|behenyl)-alcohol$/, false), k('Diméthicone', /^dimethicon/, false)],
  },
  pellicules: {
    soin: [],
    cheveux: [k('Piroctone olamine', /^piroctone-olamine$/), k('Climbazole', /^climbazole$/), k('Sulfure de sélénium', /^selenium/), k('Soufre', /^sulfur$/), SALICYLIC, k('Zinc pyrithione', /^zinc-pyrithione$/), k('Tea tree', /^melaleuca-alternifolia/, false)],
  },
}

const FRAGRANCE = /^(parfum|fragrance|aroma|flavor)$/
const isFragrance = (i: Ing): boolean => FRAGRANCE.test(fold(i.name).trim()) || i.tags.includes('parfum-synthese')
const fragranceAt = (l: readonly Ing[]): number => l.find(isFragrance)?.position ?? 0

/**
 * À partir de quelle place un ingrédient est sûrement en petite quantité : après
 * le parfum, sinon après le premier conservateur (même repère que l'analyseur),
 * et de toute façon dans le dernier tiers d'une longue liste.
 */
function lateFrom(l: readonly Ing[]): number {
  const mark = fragranceAt(l) || (l.find((i) => i.tags.includes('conservateur'))?.position ?? Infinity)
  return Math.min(mark, Math.max(11, Math.ceil((l.length * 2) / 3) + 1))
}

/**
 * Interdits dans les soins de la peau en Europe et encore trouvés dans des produits
 * éclaircissants (https://www.sante.fr/produits-visee-eclaircissante). Ce n'est
 * jamais caché, ni derrière l'accord santé, ni derrière l'abonnement.
 */
const BANNED: { label: string; inci: RegExp }[] = [
  { label: "de l'hydroquinone", inci: /^hydroquinone$/ },
  { label: 'du mercure', inci: /^(mercur|calomel)/ },
]

export const bannedIn = (list: readonly Ing[]): string | null =>
  BANNED.find((b) => list.some((i) => b.inci.test(i.slug ?? '')))?.label ?? null

/** Titre et suite de l'écran quand `gem` rend `interdit`. */
export const BANNED_TITLE = 'Arrête-toi sur celui-là.'
export const BANNED_ADVICE = "Demande l'avis d'un pharmacien ou d'un médecin avant de continuer à l'utiliser."

// ── « Comment je le sais ? » : la feuille sous le verdict ────────────────

export const HOW_LINK = 'Comment je le sais ?'
export const HOW_LIST =
  "Je lis la liste d'ingrédients de l'emballage. Elle commence par ce qu'il y a le plus : c'est la loi. Plus un ingrédient est loin, moins il y en a. Tout au bout de la liste, l'ordre est libre : je ne te donne donc jamais de dose."
export const HOW_KNOWN =
  "Ensuite, je cherche les ingrédients connus pour sa promesse. Si je n'en reconnais aucun, ça ne veut pas dire qu'il ne marche pas. Je te dis ce que je lis, pas ce que je pense de la marque."
export const HOW_DATE = 'Une liste peut changer : celle de ton emballage fait foi.'

const DRY_SKIN = { label: 'Académie américaine de dermatologie, conseils contre la peau sèche', url: 'https://www.aad.org/public/everyday-care/skin-care-basics/dry/dermatologists-tips-relieve-dry-skin' }
const COSING = { label: 'CosIng, la base européenne des ingrédients cosmétiques', url: 'https://single-market-economy.ec.europa.eu/sectors/cosmetics/cosmetic-ingredient-database_en' }

/** Ligne « Source : … » de la feuille, selon la promesse choisie. Lues le 31/12/2026. */
export const HOW_SOURCE: Record<Exclude<PromiseKey, 'autre'>, { label: string; url: string }> = {
  hydrate: DRY_SKIN,
  nourrit: DRY_SKIN,
  apaise: { label: 'Les actifs des soins pour peau sensible, étude de 2021', url: 'https://pubmed.ncbi.nlm.nih.gov/34813665/' },
  imperfections: { label: "Académie américaine de dermatologie, recommandations sur l'acné", url: 'https://www.aad.org/news/updated-guidelines-acne-management' },
  eclat: { label: 'Académie américaine de dermatologie, conseils contre les taches', url: 'https://www.aad.org/public/everyday-care/skin-care-secrets/routine/fade-dark-spots' },
  age: { label: 'Revue des études sur les actifs antirides, 2024', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11175953/' },
  doux: { label: 'Les nettoyants qui respectent la peau, revue de 2012', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3425021/' },
  brillance: COSING,
  demele: COSING,
  pellicules: { label: 'Académie américaine de dermatologie, conseils contre les pellicules', url: 'https://www.aad.org/public/diseases/hair-and-scalp-problems/dandruff-how-to-treat' },
}
/** Cheveux : « nourrir » et « hydrater » s'appuient sur les fonctions officielles, pas sur des conseils pour la peau. */
export const howSource = (key: Exclude<PromiseKey, 'autre'>, family: Exclude<Family, 'autre'>) =>
  family === 'cheveux' && (key === 'nourrit' || key === 'hydrate') ? COSING : HOW_SOURCE[key]

export type PromiseLevel = 'oui' | 'moyen' | 'rien'
export interface PromiseAnswer {
  key: PromiseKey
  level: PromiseLevel
  title: string
  detail: string
  /** L'ingrédient dont parle la phrase, s'il y en a un. */
  cites: { label: string; place: number; main: boolean } | null
}
const YES = "D'après sa liste, il a de quoi tenir sa promesse."
const SOME = "D'après sa liste, un petit peu."
const NONE = "Dans sa liste, je n'ai rien reconnu pour ça."

/** « 1er », « 2e », « 17e ». */
export const rank = (n: number): string => (n === 1 ? '1er' : `${n}e`)

/**
 * Ce que la place dit de la quantité (consigne de Brian, 01/01/2027). « 15e sur 18 »
 * ne parlait à personne : presque personne ne sait que plus un ingrédient est loin,
 * moins il y en a. On dit donc la quantité d'abord, la place ensuite, et seulement
 * ce qui est sûr :
 *   - dans les cinq premiers, avant `lateFrom` : un des ingrédients principaux ;
 *   - à partir de `lateFrom` : il y en a très peu ;
 *   - après le dixième : il y en a peu (la liste descend : un onzième ingrédient ne
 *     peut pas faire plus d'un onzième du produit) ;
 *   - entre les deux : ni quantité, ni place.
 */
export const AMOUNT = {
  main: 'un des ingrédients principaux',
  little: 'il y en a peu',
  tiny: 'il y en a très peu',
} as const
const MAIN_UP_TO = 5

const onList = (position: number): string => `(${rank(position)} sur la liste)`

const HARSH = /^sodium-(lauryl|laureth)-sulfate$|^ammonium-(lauryl|laureth)-sulfate$/
const MILD = /glucoside$|^cocamidopropyl-betaine$|^coco-betaine$|isethionate$|glutamate$|sarcosinate$|taurate$|amphoacetate$|^poloxamer|^peg-\d+-glyceryl-|^polyglyceryl-\d+-/
/** Un vrai savon : corps gras transformés par la soude. */
const SOAP = /^(sodium|potassium)-(palmate|palm-kernelate|cocoate|tallowate|olivate|stearate|oleate|laurate)$/

export interface HarshWash {
  kind: 'sulfate' | 'savon'
  slug: string
  position: number
}

/** Ce qui lave fort dans cette liste : un sulfate en tête, ou un vrai savon. */
export function harshWash(list: readonly Ing[]): HarshWash | null {
  const found = (kind: HarshWash['kind'], before: number, re: RegExp): HarshWash | null => {
    const hit = list.find((i) => i.position <= before && re.test(i.slug ?? ''))
    return hit?.slug ? { kind, slug: hit.slug, position: hit.position } : null
  }
  return found('sulfate', 6, HARSH) ?? found('savon', 4, SOAP)
}

export function answerPromise(key: PromiseKey, family: Exclude<Family, 'autre'>, list: readonly Ing[]): PromiseAnswer | null {
  if (key === 'autre' || list.length < 3 || bannedIn(list)) return null
  const late = lateFrom(list)
  const isMain = (position: number): boolean => position <= MAIN_UP_TO && position < late
  if (key === 'doux') {
    const harsh = harshWash(list)
    if (harsh?.kind === 'sulfate') {
      const main = isMain(harsh.position)
      const much = main ? `C'est ${AMOUNT.main} ${onList(harsh.position)}. ` : ''
      return {
        key,
        level: 'moyen',
        title: 'Il lave avec un sulfate.',
        detail: `${much}Il mousse et il lave fort. Il existe plus doux.`,
        cites: { label: 'Sulfate', place: harsh.position, main },
      }
    }
    if (harsh) {
      return { key, level: 'moyen', title: "C'est un vrai savon.", detail: 'Il lave bien. Un pain ou un gel sans savon respecte mieux la peau.', cites: null }
    }
    const mild = list.find((i) => MILD.test(i.slug ?? ''))
    return mild
      ? { key, level: 'oui', title: YES, detail: 'Pas de sulfate parmi les ingrédients principaux.', cites: null }
      : { key, level: 'rien', title: "Dans sa liste, je n'ai pas reconnu ce qui lave.", detail: "Je ne peux donc pas te dire s'il est doux.", cites: null }
  }
  const known = KNOWN[key]
  const table = family === 'cheveux' && known.cheveux ? known.cheveux : known.soin
  const hits = list
    .map((i) => ({ i, k: table.find((t) => t.re.test(i.slug ?? '')) }))
    .filter((h): h is { i: Ing; k: Known } => Boolean(h.k))
  const cite = (h: { i: Ing; k: Known }) => ({ label: h.k.fr, place: h.i.position, main: isMain(h.i.position) })
  const early = hits.filter((h) => h.i.position < late)
  const yes = { key, level: 'oui' as const, title: YES }
  const oil = (h: { k: Known }): boolean => OCCLUSIVES.includes(h.k)
  const best = early.find((h) => h.k.strong && !oil(h)) ?? early.find((h) => h.k.strong) ?? early[0]
  // Un seul ingrédient d'appoint ne suffit pas à dire « oui ».
  if (best && (best.k.strong || early.length >= 2)) {
    const cites = cite(best)
    return {
      ...yes,
      detail: cites.main
        ? `${cites.label} : ${AMOUNT.main} ${onList(cites.place)}. Il est connu pour ça.`
        : `${cites.label} : un ingrédient connu pour ça.`,
      cites,
    }
  }
  // Un actif qui s'utilise à petite dose : en trouver peu est normal, on le dit.
  const small = hits.find((h) => h.k.tiny)
  if (small) {
    return { ...yes, detail: `${small.k.fr} : un ingrédient connu pour ça. Il y en a peu, c'est normal ${onList(small.i.position)}.`, cites: cite(small) }
  }
  const weak = best ?? hits.find((h) => h.k.strong) ?? hits[0]
  if (weak) {
    const { position } = weak.i
    return {
      key,
      level: 'moyen',
      title: SOME,
      detail: position >= late ? `${weak.k.fr} : ${AMOUNT.tiny} ${onList(position)}.` : `${weak.k.fr} : ça aide un peu.`,
      cites: cite(weak),
    }
  }
  return { key, level: 'rien', title: NONE, detail: "Ça ne veut pas dire qu'il ne marche pas. Je te dis seulement ce que je lis.", cites: null }
}

// ── La phrase qui surprend ───────────────────────────────────────────────

/**
 * Ingrédients écrits devant, dont la PLACE veut dire quelque chose. Jamais ceux
 * qui agissent à toute petite dose (rétinol, acide salicylique, acide
 * hyaluronique, peptides, céramides) : leur place loin est normale. Jamais les
 * mots qui désignent souvent une odeur (vanille, rose, monoï, menthe, citron).
 */
const STARS: { re: RegExp; label: string; inci: RegExp }[] = [
  { re: /\bargan\b/, label: "L'argan", inci: /^argania-spinosa/ },
  { re: /\bkarite\b|\bshea\b/, label: 'Le karité', inci: /^butyrospermum-parkii/ },
  { re: /\baloe\b/, label: "L'aloe vera", inci: /^aloe-/ },
  { re: /\bcoco\b|\bcoconut\b/, label: 'La noix de coco', inci: /^cocos-nucifera/ },
  { re: /\bmiel\b|\bhoney\b/, label: 'Le miel', inci: /^mel(-|$)|^honey/ },
  { re: /\bamandes?\b|\balmond\b/, label: "L'amande", inci: /^prunus-amygdalus-dulcis/ },
  { re: /\bavocat\b|\bavocado\b/, label: "L'avocat", inci: /^persea-gratissima/ },
  { re: /\bjojoba\b/, label: 'Le jojoba', inci: /^simmondsia/ },
  { re: /\bricin\b|\bcastor\b/, label: 'Le ricin', inci: /^ricinus-communis/ },
  { re: /\bolive\b/, label: "L'olive", inci: /^olea-europaea/ },
  { re: /\bmangue\b|\bmango\b/, label: 'La mangue', inci: /^mangifera/ },
  { re: /\bcacao\b|\bcocoa\b/, label: 'Le cacao', inci: /^theobroma/ },
  { re: /\babricots?\b/, label: "L'abricot", inci: /^prunus-armeniaca/ },
  { re: /\bavoine\b|\boat\b/, label: "L'avoine", inci: /^avena/ },
  { re: /\briz\b|\brice\b/, label: 'Le riz', inci: /^oryza|^hydrolyzed-rice/ },
  { re: /\bcamomille\b|\bchamomile\b/, label: 'La camomille', inci: /^chamomilla|^anthemis/ },
  { re: /\bcalendula\b/, label: 'Le calendula', inci: /^calendula/ },
  { re: /\bconcombre\b|\bcucumber\b/, label: 'Le concombre', inci: /^cucumis/ },
  { re: /\bromarin\b|\brosemary\b/, label: 'Le romarin', inci: /^rosmarinus/ },
  { re: /\bthe vert\b|\bgreen tea\b/, label: 'Le thé vert', inci: /^camellia-sinensis/ },
  { re: /\bglycolic|\bglycolique/, label: "L'acide glycolique", inci: /^glycolic-acid$/ },
  { re: /\bniacinamide\b/, label: 'La niacinamide', inci: /^niacinamide$/ },
  { re: /\buree\b|\burea\b/, label: "L'urée", inci: /^urea$/ },
  { re: /\bglycerine?\b/, label: 'La glycérine', inci: /^glycerin$/ },
  { re: /\bargile\b|\bclay\b/, label: "L'argile", inci: /^kaolin$|^bentonite$|^montmorillonite$|^illite$/ },
]

/** Actifs appréciés que le nom du produit ne dit pas toujours. */
const HIDDEN: { label: string; said: RegExp; inci: RegExp }[] = [
  { label: 'de la niacinamide', said: /niacinamide|vitamine? b3/, inci: /^niacinamide$/ },
  { label: 'du panthénol', said: /panthenol|\bb5\b/, inci: /^(d-)?panthenol$/ },
  { label: 'de la centella', said: /centella|\bcica/, inci: /^centella-asiatica|^madecass/ },
  { label: 'du squalane', said: /squalane/, inci: /^squalane$/ },
  { label: 'des céramides', said: /ceramid/, inci: /^ceramide-/ },
  { label: 'du karité', said: /karite|shea/, inci: /^butyrospermum-parkii-butter/ },
  { label: "de l'aloe vera", said: /aloe/, inci: /^aloe-barbadensis/ },
  { label: "de l'urée", said: /\buree?a?\b/, inci: /^urea$/ },
  { label: "de l'huile d'argan", said: /argan/, inci: /^argania-spinosa/ },
  { label: 'de la vitamine C', said: /vitamine? ?c\b|ascorb/, inci: /ascorbic-acid$|ascorbyl-(phosphate|glucoside)/ },
]

/** Seulement ce que le parfum contredit vraiment. « Doux » n'y est pas : c'est souvent une gamme. */
const GENTLE: { said: string; re: RegExp }[] = [
  { said: 'sans parfum', re: /sans parfum|fragrance[- ]free/ },
  { said: 'peaux sensibles', re: /peaux? sensibles?|sensitive/ },
  { said: 'hypoallergénique', re: /hypoallerg/ },
  { said: 'bébé', re: /\bbebes?\b|\bbaby\b/ },
  { said: 'apaisant', re: /apais|calmant/ },
]
const DRY_ALCOHOL = /^(alcohol-denat|alcohol|ethanol|sd-alcohol.*)$/
const PETROLEUM: { inci: RegExp; label: string }[] = [
  { inci: /^(paraffinum-liquidum|mineral-oil)$/, label: 'une huile minérale, tirée du pétrole' },
  { inci: /^petrolatum$/, label: 'de la vaseline, tirée du pétrole' },
  { inci: /^cera-microcristallina$/, label: 'une cire tirée du pétrole' },
]
/** Médiane du catalogue (`INGREDIENTS_PER_PRODUCT`). */
const MEDIAN = 25
/** Dès cette note, on commence par la bonne nouvelle. */
const GOOD_SCORE = 14

export type GemKind =
  | 'interdit' | 'vedette-devant' | 'vedette-loin' | 'contredit' | 'alcool' | 'allergenes' | 'petrole' | 'cachee' | 'court' | 'premiers'
export interface Gem {
  kind: GemKind
  text: string
  /** `bon` : à annoncer comme une bonne nouvelle. */
  mood: 'bon' | 'surprise' | 'neutre'
  /** Place de l'ingrédient dont parle la phrase, pour le montrer sur la liste. */
  place: number | null
}

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/** « GLYCERIN » et « Glycérine / Glycérol » deviennent « glycérine ». */
const plain = (i: Ing): string => {
  if (/^(aqua|water|eau)$/.test(i.slug ?? '')) return 'eau'
  const raw = (i.fr ?? '').trim() || i.name
  return raw.split(' / ')[0].replace(/\s*\([^)]*\)/g, '').trim().toLowerCase()
}

export function gem(name: string, family: Family, score: number | null, list: readonly Ing[]): Gem | null {
  const total = list.length
  if (total === 0) return null
  const n = fold(name)
  const fragrance = fragranceAt(list)
  const slugOf = (i: Ing): string => i.slug ?? ''

  const banned = bannedIn(list)
  if (banned) return { kind: 'interdit', mood: 'surprise', text: `Sa liste contient ${banned}. C'est interdit dans les soins de la peau en Europe.`, place: null }
  if (total < 3) return { kind: 'court', mood: 'bon', text: `${total} ingrédient${total > 1 ? 's' : ''}, pas un de plus.`, place: null }
  const late = lateFrom(list)

  const star = (): Gem | null => {
    for (const s of STARS) {
      if (!s.re.test(n)) continue
      const hit = list.find((i) => s.inci.test(slugOf(i)))
      if (!hit) continue
      const place = hit.position
      const after = fragrance > 0 && place > fragrance
      if (place <= MAIN_UP_TO && !after) {
        return { kind: 'vedette-devant', mood: 'bon', text: `${s.label} est bien là, et c'est ${AMOUNT.main} ${onList(place)}.`, place }
      }
      if (place > 10 || after) {
        return { kind: 'vedette-loin', mood: 'surprise', text: `${s.label} est bien là, mais ${place >= late ? AMOUNT.tiny : AMOUNT.little} ${onList(place)}.`, place }
      }
    }
    return null
  }
  const contradiction = (): Gem | null => {
    if (!fragrance) return null
    const g = GENTLE.find((x) => x.re.test(n))
    return g ? { kind: 'contredit', mood: 'surprise', text: `Son nom dit « ${g.said} », mais sa liste contient du parfum.`, place: fragrance } : null
  }
  const alcohol = (): Gem | null => {
    const a = family === 'autre' ? undefined : list.find((i) => i.position <= MAIN_UP_TO && DRY_ALCOHOL.test(slugOf(i)))
    return a ? { kind: 'alcool', mood: 'surprise', text: `${capital(AMOUNT.main)} est de l'alcool, celui qui assèche ${onList(a.position)}.`, place: a.position } : null
  }
  const allergens = (): Gem | null => {
    const c = list.filter((i) => i.tags.includes('allergene-parfumant')).length
    return c >= 3 ? { kind: 'allergenes', mood: 'surprise', text: `Sa liste nomme ${c} allergènes de parfum. La loi oblige à les écrire.`, place: null } : null
  }
  const petroleum = (): Gem | null => {
    if (family === 'autre') return null
    for (const i of list.slice(0, 3)) {
      const o = PETROLEUM.find((x) => x.inci.test(slugOf(i)))
      if (o) return { kind: 'petrole', mood: 'surprise', text: `${capital(AMOUNT.main)} est ${o.label} ${onList(i.position)}.`, place: i.position }
    }
    return null
  }
  const hidden = (): Gem | null => {
    for (const h of HIDDEN) {
      const hit = list.find((i) => h.inci.test(slugOf(i)))
      if (!hit || hit.position > 10 || (fragrance > 0 && hit.position > fragrance) || h.said.test(n)) continue
      const place = hit.position
      const much = place <= MAIN_UP_TO && place < late ? `, et c'est ${AMOUNT.main} ${onList(place)}` : ' dedans'
      return { kind: 'cachee', mood: 'bon', text: `Son nom ne le dit pas : il y a ${h.label}${much}.`, place }
    }
    return null
  }
  const short = (): Gem | null =>
    total * 2 <= MEDIAN ? { kind: 'court', mood: 'bon', text: `${total} ingrédients seulement. La moitié des produits de notre base en ont ${MEDIAN} ou plus.`, place: null } : null
  const first = (): Gem => {
    const [a, b, c] = list.slice(0, 3).map(plain)
    return { kind: 'premiers', mood: 'neutre', text: `Ce qu'il y a le plus dedans : ${a}, ${b} et ${c}.`, place: null }
  }

  const good = score !== null && score >= GOOD_SCORE
  const order = good
    ? [star, hidden, short, contradiction, alcohol, allergens, petroleum]
    : [star, contradiction, alcohol, allergens, petroleum, hidden, short]
  for (const f of order) {
    const g = f()
    if (g) return g
  }
  return first()
}
