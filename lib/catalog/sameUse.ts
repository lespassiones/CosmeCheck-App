/**
 * Deux produits servent-ils à la même chose ? Lu dans leur nom, leur rayon et leur
 * liste d'ingrédients. Pur, testé dans `lib/__tests__/sameUse.test.ts`.
 *
 * Pourquoi (01/01/2027) : un même rayon du catalogue mélange un savon solide et une
 * huile de douche, un gommage et une crème douce, une recharge et un flacon. Le
 * premier remplaçant montré à la place d'une douche était un savon solide à 100 % :
 * la note était juste, la proposition ne l'était pas.
 */
import { normalizeToken } from '@/lib/analysis/alternativesFilter'

export interface Described {
  name: string | null
  ingredientsText: string | null
  /** Rayon du catalogue. Quand il dit déjà le geste (« soin-des-mains »), le nom n'a pas à le dire. */
  category?: string | null
}

const CHILD = /\b(bebes?|baby|babies|kids?|enfants?|juniors?|ados?|peques)\b/
/** Fait pour quelqu'un d'autre : écarté, sauf si le sien l'est aussi. */
const AUDIENCES: readonly RegExp[] = [
  CHILD,
  /\b(hommes?|men|man)\b/,
]

/** Protéger du soleil. « Après-solaire » n'en est pas : ça répare, ça ne protège pas. */
const SUN = /\b(solaires?|(spf|fps|ip|lsf) ?\d*|sunscreen|sun (cream|milk|lotion)|anthelios|photoderm)\b/
const AFTER_SUN = /\b(apres|after)[ -]?(soleil|solaires?|sun)\b/
/** « Eau solaire rafraîchissante sans SPF », « huile de bronzage sans facteur de protection ». */
const NO_FILTER = /\b(sans|without|no) (spf|fps|filtres?|facteur|indice|protection)\b/
/** Un rayon de protection : les autobronzants et les après-soleil sont rangés à côté. */
const SUN_SHELF = /^produit-solaire\/(?!apres-soleil|autobronzant|preparateur|huile-de-bronzage|graisse)/

const protectsFromSun = (name: string): boolean => !NO_FILTER.test(name) && SUN.test(name.replace(AFTER_SUN, ' '))
/** L'indice écrit dans le nom : « SPF 50 », ou « 50+ » seul. Zéro : il ne le dit pas. */
const sunIndex = (name: string): number => {
  const [, said, alone] = /\b(?:spf|fps|ip|lsf) ?(\d+)|\b(\d{2}) ?\+/.exec(name) ?? []
  return Number(said ?? alone ?? 0)
}
/** Le sien ne dit pas son indice : on ne propose jamais moins de 30, la protection conseillée. */
const SAFE_INDEX = 30
/** Un solaire pour quelques-uns : la couleur d'une peau (« 04 Brune »), ou la kératose, qui se suit chez le médecin. */
const SUN_FOR_SOME = /\b(ak[ -]?nmsc|tint|beige|ivoire|ivory|nude|brune?|brown|doree?|gold(en)?|moyenne|medium)\b/

/**
 * Un geste précis. Écarté si le sien ne le sert pas ; et si le sien en sert un, son
 * remplaçant aussi : un gommage ne se remplace pas par un gel douche.
 */
const GESTURES: readonly RegExp[] = [
  /\b(yeux|eyes?|cils|sourcils|regard)\b/,
  /\b(levres?|lips?|labial)\b/,
  /\b(mains?|hands?)\b/,
  /\b(pieds?|foot|feet|jambes?|legs?)\b/,
  /\b(vergetures?|cellulite|minceur|seins?|buste)\b/,
  /\b(bain moussant|sels? de bain|bombes? de bain|bubble bath|bath (salts?|bombs?|soak))\b/,
  SUN,
  AFTER_SUN,
  /\b(autobronzant\w*|bronz\w*|self-?tan\w*)\b/,
  /\b(barbe|beard|rasage|shave|shaving)\b/,
  /\b(intim[eo]s?|intimate)\b/,
  /\b(tattoo|tatouages?)\b/,
  /\bcroutes? de lait\b/,
  /\b(change|fessier|diaper|nappy|wundschutz\w*)\b/,
  /\b(dent\w*|gencives?|toothpaste|mouthwash|anti-?plaque)\b/,
  /\b(arnica|coups|bleus|ecchymoses?)\b/,
  /\b(teintee?s?|tinted|bb|cc)\b/,
  /\b(peelings?|exfoliant\w*|exfoliat\w*|gommages?|gommant\w*|scrubs?|aha|bha|retinol|retinal|acide (citrique|glycolique|salicylique|lactique|mandelique|azelaique))\b/,
]

/** Un soin des cheveux n'est pas un soin de la peau. Un gel « corps et cheveux », lui, lave le corps. */
const HAIR = /\b(cheveux|cheveu|chevelu|hair|scalp|shampo\w*|capillaires?|boucles?)\b/
const SKIN = /\b(peaux?|visage|corps|skin|face|facial|body)\b/
/** Un nom de soin de la peau, dans un rayon pour les cheveux : la fiche est mal rangée. */
const isSkinAmongHair = (name: string, shelf: string): boolean => /^coiffure/.test(shelf) && SKIN.test(name) && !HAIR.test(name)

/** Éclaircir la peau n'est pas un soin. Pour les dents, c'est une promesse ordinaire. */
const LIGHTENING = /\b(eclaircissant\w*|lightening|whitening|blanchissant\w*)\b/

/** Ce qui ne s'achète pas à la place d'un flacon : coffrets, lots, recharges, bases à mélanger soi-même. */
const BUNDLE =
  /\b(coffrets?|kits?|lots?|duos?|trios?|sets?|(eco-?)?recharges?|refills?|tensio-?actif|sur mesure|base (micellaire|shampo\w*|lavante|neutre))\b|\b[2-9] ?x ?\d+|\bx ?[2-9]\b/

/** Le rayon en mots : « soin-des-mains/creme-pour-les-mains » dit « mains ». */
const shelfWords = (category: string | null | undefined): string => normalizeToken((category ?? '').replace(/[-/]/g, ' '))

/** Vrai si ce produit vise un public ou un geste que le sien ne vise pas, ou l'inverse. */
export function isForSomethingElse(name: string | null, mine: string, category: string | null = null): boolean {
  const his = normalizeToken(name ?? '')
  const own = normalizeToken(mine)
  const shelf = shelfWords(category)
  if (BUNDLE.test(his)) return true
  if (LIGHTENING.test(his) && !/dentaire/.test(shelf)) return true
  if (AUDIENCES.some((re) => re.test(his) && !re.test(own) && !re.test(shelf))) return true
  if (HAIR.test(his) && !HAIR.test(own) && !/^coiffure/.test(shelf)) return true
  if (isSkinAmongHair(his, shelf)) return true
  // Le sien protège du soleil : le nom du remplaçant doit le dire aussi, avec un indice au
  // moins égal. Le rayon ne suffit pas : une crème de change et un dentifrice y sont rangés.
  if (protectsFromSun(own) || SUN_SHELF.test(category ?? '')) {
    if (!protectsFromSun(his) || sunIndex(his) < (sunIndex(own) || SAFE_INDEX)) return true
    if (SUN_FOR_SOME.test(his) && !SUN_FOR_SOME.test(own)) return true
  }
  // Un geste à lui, que ni le sien ni le rayon ne disent.
  if (GESTURES.some((re) => re.test(his) && !re.test(own) && !re.test(shelf))) return true
  // Un geste à elle, que le rayon ne dit pas : il faut que le remplaçant en partage un.
  const needed = GESTURES.filter((re) => re.test(own))
  return needed.length > 0 && !needed.some((re) => re.test(shelf) || re.test(his))
}

/** Ce qu'est le produit, lu dans son nom (français ou anglais), et le geste qu'il sert. */
const KINDS: readonly [kind: string, use: string, re: RegExp][] = [
  ['apres-shampooing', 'demeler', /\b(apres-? ?shampo\w*|conditioner|demelante?)\b/],
  ['shampooing', 'laver-cheveux', /\bshampo\w*/],
  ['huile-douche', 'laver', /\b(huile|oil)\b.*\b(douche|shower|lavante)\b|\b(douche|shower)\b.*\b(huile|oil)\b/],
  ['huile-nettoyante', 'laver-a-l-huile', /\b(huile|oil)\b.*\b(micella\w*|nettoyant\w*|demaquillant\w*|cleans\w*)\b/],
  ['micellaire', 'laver', /\bmicella\w*/],
  ['serum', 'serum', /\b(serum|concentre)\b/],
  ['masque', 'masque', /\b(masque|mask)\b/],
  ['deodorant', 'deodorant', /\bdeodorant/],
  ['dentifrice', 'dentifrice', /\b(dentifrice|toothpaste)\b/],
  ['nettoyant', 'laver', /\b(nettoyant\w*|lavant\w*|douche|shower|wash|cleanser|cleansing|savon|soap|mousse|syndet)\b/],
  ['demaquillant', 'laver', /\b(demaquillant\w*|make-?up remover)\b/],
  ['baume', 'hydrater', /\b(baume|balm)\b/],
  ['huile', 'huiler', /\b(huile|oil)\b/],
  // « Lotion purifiante » ou « astringente » : un tonique, pas un lait pour le corps.
  ['tonique', 'tonifier', /\b(toniques?|toner|brume|mist|eaux? florales?|hydrolat)\b|\blotion\b.*\b(astringent\w*|purifiant\w*|(anti-?)?imperfections?)\b/],
  ['lait', 'hydrater', /\b(lait|milk|lotion)\b/],
  ['creme', 'hydrater', /\b(creme|cream|soin|hydratant\w*|moisturi[sz]er)\b/],
  // En dernier : « Crème à l'eau thermale » reste une crème. Seule, elle n'a presque que
  // de l'eau, donc « 100 % » pour tout le monde : elle ne remplace pas un baume.
  ['tonique', 'tonifier', /\b(eaux? (thermale|pure)s?|thermal( spring)? water)\b/],
]

const kindRow = (name: string | null) => {
  const n = normalizeToken(name ?? '')
  return KINDS.find(([, , re]) => re.test(n)) ?? null
}
export const kindOf = (name: string | null): string | null => kindRow(name)?.[0] ?? null

/**
 * Un vrai savon : des corps gras transformés par la soude ou la potasse, lus dans
 * la liste. Ce n'est pas « mieux » pour qui se lave avec un gel ou une huile.
 */
const TRUE_SOAP = /\b(sodium|potassium)[ -](palmate|palm[ -]kernelate|cocoate|tallowate|olivate)\b/
export const isTrueSoap = (ingredientsText: string | null): boolean =>
  TRUE_SOAP.test(normalizeToken(ingredientsText ?? ''))

const SOLID = /\b(solides?|solid|pains?|bar|barre|galets?|savonnettes?)\b/
const SOAP_NAME = /\b(savons?|soaps?)\b/
const POURED = /\b(liquides?|liquid|gel|creme|cream|mousse|huile|oil|douche|shower|lotion|lait)\b|\b\d+ ?(ml|cl)\b/

/** Un pain à faire mousser dans la main : un autre geste qu'un gel, qu'on ne remplace pas par lui. */
export function isBar(p: Pick<Described, 'name' | 'ingredientsText'>): boolean {
  const n = normalizeToken(p.name ?? '')
  if (SOLID.test(n)) return true
  return !POURED.test(n) && (SOAP_NAME.test(n) || isTrueSoap(p.ingredientsText))
}

const FOR_OILY_SKIN =
  /\b(grasses?|oily|matifi\w*|purifi\w*|anti-?brillance|anti-?acne|acne|(anti-?)?imperfections?|cleanance|effaclar|sebiaclear|hyseac|normaderm|keracnyl|sebium)\b/
const FOR_DRY_SKIN = /\b(seches?|dry|atopi\w*|eczema|xeracalm|lipikar|atoderm|exomega|stelatria)\b/

/** Vrai si son nom s'adresse à l'autre peau : « peaux grasses » pour une peau sèche, et l'inverse. */
export function isForOtherSkin(name: string | null, skin: 'seche' | 'grasse' | null): boolean {
  if (!skin) return false
  return (skin === 'seche' ? FOR_OILY_SKIN : FOR_DRY_SKIN).test(normalizeToken(name ?? ''))
}

/** Un produit pour un enfant : son rayon ou son nom le dit. */
export const isForChild = (p: Pick<Described, 'name' | 'category'>): boolean =>
  /^soin-et-hygiene-bebe/.test(p.category ?? '') || CHILD.test(normalizeToken(p.name ?? ''))

/** Un solaire, et rien d'autre : ni un stick à lèvres, ni une crème teintée. */
export function isSunscreen(name: string | null): boolean {
  const n = normalizeToken(name ?? '')
  return protectsFromSun(n) && GESTURES.every((re) => re === SUN || !re.test(n))
}

/**
 * Vrai si son nom dit qu'il sert à la même chose (ou si le sien ne dit rien). Demandé
 * au produit montré en entier. Pour un enfant, son nom doit le dire aussi.
 */
export function saysSameUse(name: string | null, mine: Pick<Described, 'name' | 'category'>): boolean {
  if (isForChild(mine) && !CHILD.test(normalizeToken(name ?? ''))) return false
  if (isSunscreen(mine.name)) return isSunscreen(name)
  const own = kindRow(mine.name)
  return !own || kindRow(name)?.[1] === own[1]
}

/** Son nom dit « visage », son rayon dit « shampooing » : on ne sait pas par quoi le remplacer. */
export const isMisfiled = (p: Pick<Described, 'name' | 'category'>): boolean =>
  isSkinAmongHair(normalizeToken(p.name ?? ''), shelfWords(p.category))

/** Le même geste que le sien. Un nom qui ne dit rien ne prouve pas le contraire : le rayon décide. */
export function isSameUse(p: Described, mine: Described): boolean {
  if (isForSomethingElse(p.name, mine.name ?? '', mine.category)) return false
  // Un solaire se choisit pour sa protection (vérifiée juste au-dessus), pas pour sa texture.
  if (isSunscreen(mine.name) && isSunscreen(p.name)) return true
  if (isBar(p) !== isBar(mine)) return false
  if (isTrueSoap(p.ingredientsText) && !isTrueSoap(mine.ingredientsText)) return false
  const a = kindRow(p.name)
  const b = kindRow(mine.name)
  return !a || !b || a[1] === b[1]
}
