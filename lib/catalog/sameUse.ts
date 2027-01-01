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
/** « Effet peau de bébé » est une promesse, et un adolescent se lave comme un adulte. */
const childWords = (name: string | null): string => {
  const n = normalizeToken(name ?? '').replace(/\b(peau de bebe|ados?)\b/g, ' ')
  // « Bébés et adultes » : pour tout le monde. « Famille et bébé » reste à un bébé : on ne prend pas de risque.
  return /\badultes?\b/.test(n) ? '' : n
}
/** Fait pour quelqu'un d'autre : écarté, sauf si le sien l'est aussi. */
const AUDIENCES: readonly RegExp[] = [
  CHILD,
  /\b(hommes?|men|man)\b/,
]

/** Protéger du soleil. « Après-solaire » n'en est pas : ça répare, ça ne protège pas. */
const SUN = /\b(solaires?|(spf|sfp|fps|ip|lsf) ?\d*|sunscreen|sun (cream|milk|lotion)|anthelios|photoderm)\b/
const AFTER_SUN = /\b(apres|after)[ -]?(soleil|solaires?|sun)\b/
/** « Eau solaire rafraîchissante sans SPF », « huile de bronzage sans facteur de protection ». */
const NO_FILTER = /\b(sans|without|no) (spf|fps|filtres?|facteur|indice|protection)\b/
/** Un rayon de protection : les autobronzants et les après-soleil sont rangés à côté. */
const SUN_SHELF = /^produit-solaire\/(?!apres-soleil|autobronzant|preparateur|huile-de-bronzage|graisse)/

const protectsFromSun = (name: string): boolean => !NO_FILTER.test(name) && SUN.test(name.replace(AFTER_SUN, ' '))
/** « Protège & bronze 50 » : un indice, sans le mot. Ni « 50 ml », ni « 48 h ». */
const SAYS_INDEX = /\b(protege|protection|protect\w*|bronz\w*|indice|uv\w*)\b.*\b(15|20|25|30|50)\b(?! ?(ml|cl|g|gr|h|x|%|pieces?|unites?))/
/** L'indice écrit dans le nom : « SPF 50 », « 50+ » seul, ou « protège 50 ». Zéro : il ne le dit pas. */
const sunIndex = (name: string): number => {
  const [, said, alone] = /\b(?:spf|sfp|fps|ip|lsf) ?(\d+)|\b(\d{2}) ?\+/.exec(name) ?? []
  return Number(said ?? alone ?? SAYS_INDEX.exec(name)?.[2] ?? 0)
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
  /\b(levres?|lips?|labial|labios?|lippen\w*)\b/,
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
  /\b(dent\w*|gencives?|gengiv\w*|toothpaste|mouthwash|anti-?plaque)\b/,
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
  /\b(coffrets?|kits?|lots?|duos?|trios?|sets?|trousses?|geschenk\w*|\d ?tlg|(eco-?)?recharges?|refills?|tensio-?actif|sur mesure|base (micellaire|shampo\w*|lavante|neutre))\b|\b[2-9] ?x ?\d+|\bx ?[2-9]\b/

/** Le rayon en mots : « soin-des-mains/creme-pour-les-mains » dit « mains ». */
const shelfWords = (category: string | null | undefined): string => normalizeToken((category ?? '').replace(/[-/]/g, ' '))
/** « Crème Désincrustante + Gel Moussant » : deux produits vendus ensemble. */
const isPair = (name: string | null): boolean =>
  (name ?? '').split(' + ').filter((part) => kindOf(part) !== null || /\b(gel|stick|spray)\b/i.test(part)).length > 1

/** Vrai si ce produit vise un public ou un geste que le sien ne vise pas, ou l'inverse. */
export function isForSomethingElse(name: string | null, mine: string, category: string | null = null): boolean {
  const his = normalizeToken(name ?? '')
  const own = normalizeToken(mine)
  const shelf = shelfWords(category)
  if (BUNDLE.test(his) || isPair(name)) return true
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
  ['apres-shampooing', 'demeler', /\b(apres-? ?shampo\w*|conditioner|demelante?|detangl\w*|leave-?in)\b/],
  ['shampooing', 'laver-cheveux', /\bshampo\w*/],
  ['huile-douche', 'laver', /\b(huile|oil)\b.*\b(douche|shower|lavante)\b|\b(douche|shower)\b.*\b(huile|oil)\b/],
  ['huile-nettoyante', 'laver-a-l-huile', /\b(huile|oil)\b.*\b(micella\w*|nettoyant\w*|demaquillant\w*|cleans\w*)\b/],
  ['micellaire', 'laver', /\bmicella\w*/],
  ['serum', 'serum', /\b(serums?|concentre)\b/],
  ['masque', 'masque', /\b(masques?|mask)\b/],
  ['deodorant', 'deodorant', /\b(deodorant\w*|deos?|anti-? ?(transpirant|perspirant)s?)\b/],
  ['dentifrice', 'dentifrice', /\b(dentifrice|toothpaste)\b/],
  ['nettoyant', 'laver', /\b(nettoyant\w*|lavant\w*|douche|shower|wash|cleanser|cleansing|savon|soap|mousse|syndet)\b/],
  ['demaquillant', 'laver', /\b(demaquillant\w*|make-?up remover)\b/],
  // Ni un lavant, ni une crème de tous les jours : une pommade se remplace par une pommade.
  ['pommade', 'soigner', /\b(pommades?|onguents?)\b/],
  ['baume', 'hydrater', /\b(baumes?|balm)\b/],
  ['huile', 'huiler', /\b(huile|oil)\b/],
  // « Lotion purifiante » ou « astringente » : un tonique, pas un lait pour le corps.
  ['tonique', 'tonifier', /\b(toniques?|toner|brume|brumisateur|mist|eaux? florales?|hydrolat)\b|\blotion\b.*\b(astringent\w*|purifiant\w*|(anti-?)?imperfections?)\b/],
  ['lait', 'hydrater', /\b(laits?|milk|lotion)\b/],
  ['creme', 'hydrater', /\b(cremes?|cream|soin|hydratant\w*|moisturi[sz]er)\b/],
  // En dernier : « Crème à l'eau thermale » reste une crème. Seule, elle n'a presque que
  // de l'eau, donc « 100 % » pour tout le monde : elle ne remplace pas un baume.
  ['tonique', 'tonifier', /\b(eaux? (thermale|pure)s?|thermal( spring)? water)\b/],
]

/** « Crème à l'huile d'avocat » est une crème : le premier mot le dit. En anglais, c'est le dernier (« Argan Oil Cream »). */
const CREAM_WITH_OIL = /\b(creme|cream|lait|milk|lotion|baume|balm|beurre|butter)\b.*\b(huiles?|oils?)\b|\boils?\b.*\b(cream|lotion|milk|balm)\b/
/** « Blooming Belly, à l'huile d'argan » : ce qu'il contient, pas ce qu'il est. */
const MADE_WITH = /\b(a l.huile|aux huiles|a base d.huiles?|(enrichie?|riche) (en|a l.) ?huiles?|with [a-z ]*\boils?)\b/g

const kindRow = (name: string | null) => {
  const said = normalizeToken(name ?? '').replace(MADE_WITH, ' ')
  const n = CREAM_WITH_OIL.test(said) ? said.replace(/\b(huiles?|oils?)\b/g, ' ') : said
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
  /^soin-et-hygiene-bebe/.test(p.category ?? '') || CHILD.test(childWords(p.name))

const isMakeup = (category: string | null | undefined): boolean => /^maquillage/.test(category ?? '')

/** Un solaire, et rien d'autre : ni un stick à lèvres, ni une crème teintée. */
export function isSunscreen(name: string | null): boolean {
  const n = normalizeToken(name ?? '')
  return protectsFromSun(n) && GESTURES.every((re) => re === SUN || !re.test(n))
}

/** Pour les pieds : le rayon est mélangé (des déodorants pour tout le corps y sont rangés), son nom doit le dire. */
const FEET = /\b(pieds?|foot|feet|talons?)\b/
const missesFeet = (name: string | null, mine: Pick<Described, 'name' | 'category'>): boolean =>
  (/pieds[^/]*$/.test(mine.category ?? '') || FEET.test(normalizeToken(mine.name ?? ''))) && !FEET.test(normalizeToken(name ?? ''))

/**
 * Vrai si son nom dit qu'il sert à la même chose (ou si le sien ne dit rien). Demandé
 * au produit montré en entier. Pour un enfant, son nom doit le dire aussi.
 */
export function saysSameUse(name: string | null, mine: Pick<Described, 'name' | 'category'>): boolean {
  if (missesFeet(name, mine)) return false
  if (isForChild(mine) && !CHILD.test(normalizeToken(name ?? ''))) return false
  if (isSunscreen(mine.name)) return isSunscreen(name)
  const own = kindRow(mine.name)
  return !own || kindRow(name)?.[1] === own[1]
}

/** Son nom dit « visage », son rayon dit « shampooing » : on ne sait pas par quoi le remplacer. */
export const isMisfiled = (p: Pick<Described, 'name' | 'category'>): boolean =>
  isSkinAmongHair(normalizeToken(p.name ?? ''), shelfWords(p.category))

/**
 * Rayons où tout sert au même geste : le nom n'a pas à le redire. « Glazing Milk » est
 * rangé parmi les sérums : ce sont des sérums qu'il faut, pas des laits.
 */
const ONE_USE =
  /^(maquillage|coiffure|parfum|manucure-et-pedicure|rasage-et-epilation|hygiene-dentaire)\/[^/]+|^hygiene-du-corps\/(deodorant|hygiene-intime)|\/(creme-visage|creme-pour-les-mains|soin-contour-des-yeux|baume-a-levres|patch-[a-z-]+|tonique-visage|savon-[a-z]+|gel-douche[a-z-]*|[a-z]+-nettoyante?-visage|serum-[a-z-]+|creme-anti-age-visage-[a-z]+|gommage-[a-z-]+)$/
const LIQUID_SHELF = /\/(savon-liquide|gel-[a-z-]+|huile-[a-z-]+|lait-[a-z-]+|mousse-[a-z-]+)$/
const SOLID_SHELF = /solide|savon-noir/

/** Filtres solaires d'une liste. Les deux minéraux n'y sont pas : ils colorent aussi un fard. */
const UV_FILTER =
  /\b(octocrylene|homosalate|ethylhexyl salicylate|butyl methoxydibenzoylmethane|ethylhexyl methoxycinnamate|ethylhexyl triazone|diethylhexyl butamido triazone|bis-? ?ethylhexyloxyphenol methoxyphenyl triazine|diethylamino hydroxybenzoyl hexyl benzoate|methylene bis-? ?benzotriazolyl tetramethylbutylphenol|drometrizole trisiloxane|terephthalylidene dicamphor sulfonic acid|phenylbenzimidazole sulfonic acid|tris-? ?biphenyl triazine)\b/g
/**
 * Protège-t-il du soleil, d'après son nom OU sa liste ? Deux filtres et plus dans un soin
 * de la peau : oui, même si son nom n'en dit rien. (Un parfum en contient pour garder sa couleur.)
 */
export function guardsFromSun(p: Described): boolean {
  const name = normalizeToken(p.name ?? '')
  if (protectsFromSun(name) || SAYS_INDEX.test(name) || SUN_SHELF.test(p.category ?? '')) return true
  const filters = new Set(normalizeToken(p.ingredientsText ?? '').match(UV_FILTER) ?? [])
  return filters.size >= 2 && /^(soin-|produit-solaire|sante)/.test(p.category ?? '')
}

const MINERAL_FILTER = /\b(titanium dioxide|zinc oxide|ci ?77891|ci ?77947|dioxyde de titane|oxyde de zinc)\b/
/** Peut servir avec très peu d'ingrédients : une huile, une eau florale, une argile, une poudre, un savon, un baume. */
const SHORT_BY_NATURE = /\b(huiles?|oils?|eaux?|water|hydrolat|argiles?|clay|poudres?|powder|savons?|soaps?|beurres?|butter|karite|shea|aloe\w*|henne|alun|sels?|salts?|baumes?|balms?|vaseline|liniment|talc|cire|wax|pierre|bicarbonate|macerat|brumes?)\b/
/**
 * Sa liste est-elle entière ? Un solaire sans aucun filtre, une crème de trois ingrédients :
 * la fiche est incomplète, sa note ne vaut rien, on ne le propose pas.
 */
export function isListWhole(p: Described): boolean {
  const list = normalizeToken(p.ingredientsText ?? '')
  const name = normalizeToken(p.name ?? '')
  if (protectsFromSun(name) && !(list.match(UV_FILTER)?.length || MINERAL_FILTER.test(list))) return false
  const count = (p.ingredientsText ?? '').split(/[,;•·]/).filter((x) => x.trim().length > 1).length
  return count >= 5 || SHORT_BY_NATURE.test(name) || /huile|parfum|argile|savon|eau-thermale|beurre|diy|talc|alun/.test(p.category ?? '')
}

/** Un traitement se garde, ou se voit avec un pharmacien : on ne le remplace pas par un soin. */
const TREATMENT =
  /\b(anti-?poux|lentes|gorge|aphtes?|piqures?|collyre|nasale?s?|numbing|anesthesi\w*|verrues?|mycoses?|antifong\w*|antimycos\w*|herpes|brulures?|croutes? de lait|psoria\w*|cicatrisant\w*|antiseptiques?|desinfectant\w*|hydro-? ?alcooliques?|minoxidil|hemorroid\w*)\b/
export const isTreatment = (p: Pick<Described, 'name' | 'category'>): boolean =>
  TREATMENT.test(normalizeToken(p.name ?? '')) || /anti-poux/.test(p.category ?? '')

/** À préparer soi-même : une argile en poudre, du bicarbonate, du henné. Pas un pot prêt à l'emploi. */
const DIY =
  /\b(a mixer|to mix|argiles? (verte|blanche|rose|rouge|jaune|noire|surfine|ultra|montmorillonite)|clay powder|bicarbonate|rhassoul|ghassoul|a diluer|a preparer|poudres?\b.*\b(charbon|vegetale|moussante|plantes|neem|amla|shikakai)|(charbon|neem|amla|shikakai)\b.*\b(poudre|powder)|(charcoal|herbal) powder|shampoo?ing en poudre|powder shampoo|poudre d.acide|masque\b.*\bpoudre)\b/
/** Pour l'oreiller, le linge ou la pièce, un vêtement, ou à avaler : rangé parmi les soins, mais ça ne s'applique pas. */
const FOR_HOME =
  /\b(oreillers?|pillow|linge|linen|textiles?|d.interieur|d.ambiance|(pour|de) la maison|parfum (de )?maison|room (spray|mist)|home (spray|fragrance)|bougies?|desodorisants?|diffuseurs?|(sous-?)?pyjamas?|gemmotherapie|complements? alimentaires?|gelules?|comprimes?|tisanes?)\b/
/** Un savon à raser est rangé parmi les savons : il ne lave pas un visage ni un enfant. */
const SHAVES = /\b(a raser|(pre|apres)-? ?rasage|rasage|shav\w*|aftershave)\b/
const SPRAYED = /\b(brumes?|sprays?|mist|aerosol|vaporisateur|setting)\b/
const POWDERED = /\b(poudres?|poudrier|powder)\b/
const LASHES = /\b(cils|sourcils|(eye-? ?)?(lash\w*|brows?))\b/
/**
 * Un soin des cils n'est pas un contour des yeux, dans les deux sens. « Contour yeux et cils »
 * va avec les deux, et un rayon de cils (ou de mascaras) le dit déjà pour tout le monde.
 */
const lashesClash = (his: string, own: string, filed: string): boolean => {
  if (/cils|mascara|demaquillant/.test(filed) || /\bdemaquillant/.test(his)) return false
  const only = (name: string) => LASHES.test(name) && !/\b(yeux|eyes?|regard|contour)\b/.test(name)
  return (only(his) && !LASHES.test(own)) || (only(own) && !LASHES.test(his))
}
const LIPS = /\b(levres?|lips?|labial|labios?|lippen\w*)\b/
const NAILS = /\b(ongles?|cuticules?|nails?)\b/
/** Ne sert qu'à ça : s'il le dit, et ni le sien ni son rayon, il ne le remplace pas. */
const ONLY_FOR: readonly RegExp[] = [
  /\b(lingettes?|wipes?)\b/,
  /\b(patch\w*|pads?)\b/,
  /\b(chaf\w*|frottements?)\b/,
]
/** Il tient la coiffure. Un soin des boucles, lui, se trouve aussi parmi les crèmes coiffantes. */
const STYLES = /\b(coiffante?s?|coiffage|fixation|osis|styling|laque)\b/
const CURLS = /\b(boucl\w*|curl\w*|frises?|crepus?)\b/
/** La couleur d'une teinture : son mot, sinon son numéro (« 4.0 »). */
const SHADES: readonly [string, RegExp][] = [
  ['roux', /\b(roux|cuivre\w*|auburn|acajou|rouge|copper|red)\b/],
  ['blond', /\b(blonde?s?|platine)\b/],
  ['chatain', /\b(chatains?|brown)\b/],
  ['noir', /\b(noire?s?|brune?s?|black)\b/],
]
const shadeOf = (name: string): string | null => {
  const said = /\b(\d{1,2})[.,]\d{1,2}\b(?! ?(ml|g|%))/.exec(name)?.[1]
  const level = Number(said ?? NaN)
  // « 0.1 Cendré » : un correcteur à mélanger à une teinture, pas une couleur.
  if (level === 0) return 'melange'
  const word = SHADES.find(([, re]) => re.test(name))?.[0]
  if (word || !said) return word ?? null
  return level <= 3 ? 'noir' : level <= 5 ? 'chatain' : 'blond'
}
const PRIMER = /\bprimers?\b/
const PLANT_DYE = /\b(vegetale?s?|henne|aux plantes|plantes tinctoriales)\b/
/** Effacer un bouton et lisser une ride : ni le même souci, ni le même soin. */
const FOR_SPOTS = /\b((anti-?)?imperfections?|acne|boutons?|salicyl\w*|bha|points noirs|purifi\w*|blemish\w*|sebum)\b/
const FOR_AGE = /\b(anti-? ?rides?|rides|(anti|phyto|pro)-? ?age|anti-? ?aging|wrinkles?|bakuchiol|retinol\w*|retinal|lift\w*|fermete|raffermi\w*)\b/
/** Ce qui s'enlève à l'eau, et ce qui reste sur la peau. */
const WASHES = /^laver/

/**
 * Se remplace-t-il vraiment, à l'achat ? Ni une poudre à préparer à la place d'un pot, ni une
 * teinture végétale à la place d'un éclaircissant, ni une brume d'oreiller à la place d'un parfum.
 */
export function isFairSwap(p: Pick<Described, 'name' | 'category'>, mine: Pick<Described, 'name' | 'category'>): boolean {
  const his = normalizeToken(p.name ?? '')
  const own = normalizeToken(mine.name ?? '')
  const filed = mine.category ?? ''
  const shelf = shelfWords(filed)
  if (/coloration/.test(filed)) {
    if (isPlantDye(p.name) && !isPlantDye(mine.name) && !canGoPlant(mine.name)) return false
    // Une autre couleur que la sienne n'est pas une solution.
    const [a, b] = [shadeOf(his), shadeOf(own)]
    if (a && a !== b && (b || a === 'melange')) return false
  }
  if (SHAVES.test(his) && !SHAVES.test(own) && !/rasage|homme/.test(filed)) return false
  if (STYLES.test(his) && ![STYLES, CURLS].some((re) => re.test(own) || re.test(shelf))) return false
  if ((SPRAYED.test(own) && POWDERED.test(his) && !POWDERED.test(own)) || (POWDERED.test(own) && SPRAYED.test(his) && !SPRAYED.test(own))) return false
  // Un parfum se remplace par ce qui sent bon, pas par l'eau micellaire rangée à côté.
  const kind = kindOf(p.name)
  if (filed.startsWith('parfum/') && kind !== null && kind !== 'tonique' && kind !== kindOf(mine.name) && !/\b(brumes?|mist)\b/.test(his)) return false
  if (/\b(gencives?|gengiv\w*|gums?)\b/.test(own) && /\b(blanch\w*|blancheur|whiten\w*)\b/.test(his)) return false
  if (isForSpots(own, filed) && FOR_AGE.test(his) && !FOR_SPOTS.test(his)) return false
  if (!isMakeup(filed)) {
    // Un soin des lèvres ou des cils reste le même soin, dans les deux sens.
    if (LIPS.test(own) && !/\b(yeux|visage|contour)\b/.test(own) && !LIPS.test(`${his} ${shelfWords(p.category)}`)) return false
    if (lashesClash(his, own, filed)) return false
    if (NAILS.test(his) && !/\bmains?\b/.test(his) && !NAILS.test(own) && !/manucure/.test(shelf)) return false
  }
  if (ONLY_FOR.some((re) => re.test(his) && !re.test(own) && !re.test(shelf))) return false
  // « Décolleur de lentes » parmi les après-shampooings : un traitement ne remplace pas un soin.
  if (isTreatment(p) && !isTreatment(mine)) return false
  // Un dentifrice AU bicarbonate n'est pas du bicarbonate : le sien doit être à préparer lui aussi.
  const raw = DIY.test(own) && !/dentaire/.test(filed) && [null, kind].includes(kindOf(mine.name))
  return (!DIY.test(his) || raw) && (!FOR_HOME.test(his) || FOR_HOME.test(own))
}

/** Contre les boutons : son nom le dit, ou son rayon quand son nom ne parle ni de rides ni de taches. */
const isForSpots = (own: string, filed: string): boolean =>
  FOR_SPOTS.test(own) || (/acne-et-imperfection\/(?!.*taches)/.test(filed) && !FOR_AGE.test(own) && !/\b(anti-? ?taches?|taches?|eclat|vitamine? c|clarifi\w*|pigment\w*|depigment\w*|correct\w*)\b/.test(own))

/** Deux noms qui se contredisent, même dans le bon rayon. Ne sert qu'à la recherche élargie. */
function clashes(p: Described, mine: Described): boolean {
  const his = normalizeToken(p.name ?? '')
  const own = normalizeToken(mine.name ?? '')
  const only = (re: RegExp) => re.test(his) && !re.test(own)
  // Un indice écrit sur le sien se garde toujours, fond de teint compris. Sinon, sa liste le dit (hors maquillage).
  const guards = protectsFromSun(own) || (guardsFromSun(mine) && !isMakeup(mine.category))
  if (guards && !(protectsFromSun(his) && sunIndex(his) >= (sunIndex(own) || 15))) return true
  if (only(PRIMER) || lashesClash(his, own, mine.category ?? '')) return true
  const a = kindRow(p.name)?.[1]
  const b = kindRow(mine.name)?.[1]
  return Boolean(a && b) && WASHES.test(a ?? '') !== WASHES.test(b ?? '')
}

/**
 * Ce que le sien faisait en plus, à dire quand on propose plus simple. Jamais si sa liste le
 * fait aussi, ni si tout le rayon le fait (« Poudre de soleil », parmi les poudres bronzantes).
 */
const EXTRAS: readonly [RegExp, string, RegExp | null][] = [
  [/\b(peelings?|exfoliant\w*|exfoliat\w*|gommages?|gommant\w*|scrubs?|aha|bha|pha|acide (glycolique|salicylique|lactique|mandelique))\b/, 'sans exfoliant', /\b(glycolic|salicylic|lactic|mandelic) acid\b|\bgluconolactone\b|\bpapain\b|\b(powder|seed|shell|silica|perlite|sucrose|pumice)\b/],
  [/\b(teintee?s?|tinted|bb|cc)\b/, 'sans teinte', /\bci ?77(491|492|499)\b|\biron oxides?\b/],
  [/\b(autobronzant\w*|bronz\w*)\b/, 'sans effet bronzant', /\b(dihydroxyacetone|erythrulose)\b/],
  [/\b(vergetures?|cellulite|minceur)\b/, 'sans promesse sur les vergetures ou la cellulite', null],
  [/\b(anti-? ?pellicul\w*|pellicules?|dandruff)\b/, 'sans promesse contre les pellicules', /\b(piroctone|climbazole|ketoconazole|ciclopirox|salicylic acid|zinc pyrithione|pyrithione zinc|selenium)\b/],
]
export function missingExtra(p: Pick<Described, 'name' | 'ingredientsText'>, mine: string | null, shelves: readonly (string | null)[] = []): string | null {
  if (shelves.some(isMakeup)) return null
  const his = normalizeToken(p.name ?? '')
  const own = normalizeToken(mine ?? '')
  const list = normalizeToken(p.ingredientsText ?? '')
  const around = shelves.map(shelfWords).join(' ')
  return EXTRAS.find(([re, , made]) => re.test(own) && !re.test(his) && !re.test(around) && !made?.test(list))?.[1] ?? null
}

/** Une teinture 100 % végétale à la place d'une teinture chimique : jamais pour éclaircir. */
export const canGoPlant = (name: string | null): boolean =>
  !/\b(blond\w*|decolor\w*|eclairc\w*|platine|bleach|lighten\w*|meches)\b/.test(normalizeToken(name ?? ''))
export const isPlantDye = (name: string | null): boolean => PLANT_DYE.test(normalizeToken(name ?? ''))

/** Solide ou liquide : le nom s'il le dit, sinon le rayon, sinon la liste. */
const barIn = (p: Pick<Described, 'name' | 'ingredientsText'>, shelf: string): boolean => {
  const name = normalizeToken(p.name ?? '')
  if (SOLID.test(name)) return true
  if (LIQUID_SHELF.test(shelf) || SPRAYED.test(name)) return false
  // Un peu de soude dans une liste ne fait un savon que dans un rayon où l'on se lave.
  return SOLID_SHELF.test(shelf) || (/savon|nettoyant|douche|bain|shampo/.test(shelf) && isBar(p))
}

/**
 * Le même geste, en écoutant aussi le rayon. Sert quand la règle stricte (`isSameUse`) n'a
 * laissé personne : un savon pour les mains rangé parmi les savons liquides n'est pas un
 * pain de savon, même si son nom ne le précise pas.
 * `gestures` : false, un geste de plus dans SON nom (« visage et yeux ») n'écarte plus.
 */
export function isSameUseHere(p: Described, mine: Described, gestures = true): boolean {
  const shelf = mine.category ?? ''
  const named = normalizeToken(mine.name ?? '')
  // Ce que son nom dit du soleil compte toujours, même quand on n'écoute plus le reste.
  const own = gestures ? (mine.name ?? '') : protectsFromSun(named) ? `SPF ${sunIndex(named) || ''}` : ''
  if (isForSomethingElse(p.name, own, shelf) || clashes(p, mine)) return false
  if ((isSunscreen(mine.name) || SUN_SHELF.test(shelf)) && isSunscreen(p.name)) return true
  if (barIn(p, shelf) !== barIn(mine, shelf)) return false
  if (isTrueSoap(p.ingredientsText) && !isTrueSoap(mine.ingredientsText) && !/savon/.test(shelf)) return false
  return useFits(p.name, mine, shelf)
}

/** L'usage que dit son nom, ou celui que dit le rayon. */
function useFits(name: string | null, mine: Pick<Described, 'name'>, shelf: string): boolean {
  const his = kindRow(name)?.[1]
  const own = kindRow(mine.name)?.[1]
  if (!his || !own || his === own || /^(maquillage|parfum|manucure)/.test(shelf)) return true
  return his === kindRow(shelfWords(shelf))?.[1]
}

/** Peut-on le montrer en premier ? Son nom dit l'usage, ou son rayon ne sert qu'à ça. */
export function saysSameUseHere(name: string | null, mine: Pick<Described, 'name' | 'category'>): boolean {
  if (missesFeet(name, mine)) return false
  if (isForChild(mine) && !CHILD.test(normalizeToken(name ?? '')) && !/^soin-et-hygiene-bebe/.test(mine.category ?? '')) return false
  // Un solaire se choisit pour sa protection, pas pour sa texture : crème, lait, huile ou spray.
  if ((isSunscreen(mine.name) && !isMakeup(mine.category)) || SUN_SHELF.test(mine.category ?? '')) return isSunscreen(name)
  const own = kindRow(mine.name)
  const his = kindRow(name)
  if (!own || his?.[1] === own[1]) return true
  const shelf = mine.category ?? ''
  return ONE_USE.test(shelf) && useFits(name, mine, shelf)
}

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
