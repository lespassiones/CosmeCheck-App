/**
 * Le rayon d'à côté, quand le sien n'a rien pour elle (01/01/2027).
 *
 * Une eau de Cologne est de l'alcool parfumé : sur 232, aucune n'atteint 14 sur 20. Mais
 * 38 brumes parfumées y arrivent, et elles servent à la même chose : sentir bon. On le
 * propose alors, EN LE DISANT (« Une brume parfumée, à la place »), jamais comme si c'était
 * le même produit.
 *
 * Écrit à la main, rayon par rayon : même geste, même partie du corps. Jamais d'un produit
 * pour enfant vers un produit d'adulte, jamais d'un solaire vers autre chose qu'un solaire
 * (`isForChild` et `isSameUse` le vérifient encore derrière).
 *
 * Pur, essayé dans `lib/__tests__/alternativesPartout.test.ts`.
 */
import { normalizeToken } from '@/lib/analysis/alternativesFilter'
import { isForChild, isSunscreen } from '@/lib/catalog/sameUse'

export interface NextShelf {
  shelf: string
  /** Ce que c'est, pour le dire à l'écran : « une brume parfumée ». */
  say: string
}

const PERFUME = 'parfum/parfum'
const DEO = 'hygiene-du-corps/deodorant'
const BATH = 'hygiene-du-corps/produit-de-bain'
const SKIN = 'soin-du-corps-et-visage'
const FACE_WASH = `${SKIN}/nettoyant-visage`
const SPOTS = `${SKIN}/soin-acne-et-imperfection`
const SCRUB = `${SKIN}/masque-et-gommage`
const MOIST = `${SKIN}/creme-hydratante`
const AGE = `${SKIN}/soin-anti-age`
const EYES = `${SKIN}/soin-des-yeux`
const HAIR = 'coiffure/soin-capillaire'
const WASH_HAIR = 'coiffure/shampooing'
const STYLE = 'coiffure/produits-coiffants'
const MAKEUP_OFF = 'maquillage/demaquillant'
const TEINT = 'maquillage/fond-de-teint-et-poudre'
const LIPS = 'maquillage/maquillage-a-levres'
const BROWS = 'maquillage/maquillage-des-yeux'
const NAILS = 'manucure-et-pedicure'
const SHAVE = 'rasage-et-epilation'

const at = (say: string, ...shelves: string[]): NextShelf[] => shelves.map((shelf) => ({ shelf, say }))

/** Un produit pour enfant rangé chez les adultes : ses vrais voisins sont chez les enfants. */
const BABY = 'soin-et-hygiene-bebe'
const FOR_CHILD: readonly [RegExp, readonly NextShelf[]][] = [
  [/^coiffure/, at('un shampooing pour enfant', `${BABY}/shampooing-et-savon-bebe/shampooing-bebe`, `${BABY}/shampooing-et-savon-bebe/shampooing-douche-2-en-1-bebe`)],
  [/^(hygiene-du-corps\/(produit-de-bain|hygiene-intime)|soin-du-corps-et-visage\/nettoyant)/, at('un lavant pour enfant', `${BABY}/shampooing-et-savon-bebe/gel-et-creme-de-douche-bebe`, `${BABY}/shampooing-et-savon-bebe/shampooing-douche-2-en-1-bebe`)],
  [/^soin-du-corps-et-visage/, at('un soin pour enfant', `${BABY}/soin-bebe/lait-et-creme-hydratante-bebe`)],
  [/^hygiene-dentaire/, at('un dentifrice pour enfant', 'hygiene-dentaire/dentifrice-enfant')],
]

/** Un déodorant : le format change, pas l'usage. */
const STICK: NextShelf = { shelf: `${DEO}/deodorant-stick`, say: 'un déodorant en stick' }
const BALL: NextShelf = { shelf: `${DEO}/deodorant-bille`, say: 'un déodorant à bille' }
const CREAM: NextShelf = { shelf: `${DEO}/deodorant-creme`, say: 'un déodorant en crème' }
const SPRAY: NextShelf = { shelf: `${DEO}/deodorant-spray`, say: 'un déodorant en spray' }
const SOLID: NextShelf = { shelf: `${DEO}/deodorant-solide`, say: 'un déodorant solide' }

/** La première règle qui reconnaît son rayon donne les voisins, du plus proche au plus loin. */
const RULES: readonly [RegExp, readonly NextShelf[]][] = [
  // ── Parfum : sentir bon, avec moins d'alcool et moins de parfum ──
  [/^parfum\/parfum-pour-femme\/(?!brume)/, [...at('une brume parfumée', `${PERFUME}-pour-femme/brume-parfumee-pour-femme`, `${PERFUME}-mixte/brume-parfumee-mixte`), ...at('une eau fraîche', `${PERFUME}-mixte/eau-fraiche-mixte`)]],
  [/^parfum\/parfum-pour-homme\//, [...at('une eau fraîche', `${PERFUME}-mixte/eau-fraiche-mixte`), ...at('une brume parfumée', `${PERFUME}-mixte/brume-parfumee-mixte`)]],
  [/^parfum\/parfum-mixte\/(?!brume)/, [...at('une brume parfumée', `${PERFUME}-mixte/brume-parfumee-mixte`), ...at('une eau fraîche', `${PERFUME}-mixte/eau-fraiche-mixte`)]],
  [/^parfum\/parfum-(pour-femme|mixte)\/brume/, [...at('une brume parfumée', `${PERFUME}-mixte/brume-parfumee-mixte`, `${PERFUME}-pour-femme/brume-parfumee-pour-femme`), ...at('une eau fraîche', `${PERFUME}-mixte/eau-fraiche-mixte`)]],
  // ── Aisselles : le même geste, un autre format, et on dit lequel ──
  [/^hygiene-du-corps\/deodorant\/deodorant-spray/, [BALL, STICK, CREAM, SOLID]],
  [/^hygiene-du-corps\/deodorant/, [STICK, BALL, CREAM, SPRAY, SOLID]],
  // ── Douche et bain ──
  [/^hygiene-du-corps\/produit-de-bain\/shampooing-douche/, at('un gel douche', `${BATH}/gel-douche`)],
  [/^hygiene-du-corps\/produit-de-bain\/(gel-douche-homme|mousse-de-douche|hydratant-sous|gel-douche-a-recon)/, at('un gel douche', `${BATH}/gel-douche`)],
  [/^hygiene-du-corps\/produit-de-bain\/huile-de-douche/, at('un gel douche', `${BATH}/gel-douche`)],
  [/^hygiene-du-corps\/hygiene-intime\//, at('un gel intime', 'hygiene-du-corps/hygiene-intime/toilette-intime')],
  // ── Homme : le même soin, sans « homme » écrit dessus ──
  [/^soin-du-corps-et-visage\/soin-pour-homme\/nettoyant/, at('un nettoyant visage', `${FACE_WASH}/gel-nettoyant-visage`)],
  [/^soin-du-corps-et-visage\/soin-pour-homme\/hydratant-visage/, at('une crème visage', `${MOIST}/creme-visage`)],
  [/^soin-du-corps-et-visage\/soin-pour-homme\/hydratant-corps/, at('un lait pour le corps', `${MOIST}/hydratant-corps`)],
  [/^soin-du-corps-et-visage\/soin-pour-homme\/anti-age/, at('un soin anti-âge', `${AGE}/creme-anti-age-visage-jour`)],
  [/^soin-du-corps-et-visage\/soin-pour-homme\/anti-imperf/, at('un soin pour les boutons', `${SPOTS}/soin-anti-imperfections`, `${SPOTS}/serum-anti-imperfections`, `${SPOTS}/nettoyant-anti-imperfections`)],
  [/^soin-du-corps-et-visage\/soin-pour-homme\/gommage/, at('un gommage visage', `${SCRUB}/gommage-visage`)],
  [/^soin-du-corps-et-visage\/soin-pour-homme\/anti-cernes/, at('un contour des yeux', `${EYES}/soin-contour-des-yeux`)],
  [/^coiffure\/shampooing\/shampooing-homme/, at('un shampooing', `${WASH_HAIR}/shampooing-classique`)],
  // ── Peau ──
  [/^soin-du-corps-et-visage\/soin-acne-et-imperfection\/nettoyant/, at('un nettoyant visage', `${FACE_WASH}/gel-nettoyant-visage`, `${FACE_WASH}/mousse-nettoyante-visage`)],
  [/^soin-du-corps-et-visage\/soin-acne-et-imperfection\/soin-anti-taches/, [...at('un sérum visage', `${AGE}/serum-visage-jour-anti-age`, `${MOIST}/serum-hydratant-visage`), ...at('une crème visage', `${MOIST}/creme-visage`)]],
  [/^soin-du-corps-et-visage\/soin-acne-et-imperfection\/(soin|serum|patch)/, [...at('un soin visage', `${SPOTS}/serum-anti-imperfections`, `${SPOTS}/soin-anti-imperfections`), ...at('un gommage visage', `${SCRUB}/gommage-visage`), ...at('une lotion visage', `${FACE_WASH}/tonique-visage`), ...at('un nettoyant visage', `${FACE_WASH}/gel-nettoyant-visage`)]],
  [/^soin-du-corps-et-visage\/masque-et-gommage\/gommage-visage/, [...at('un gommage', SCRUB, `${SCRUB}/gommage-visage-et-corps`), ...at('une lotion visage', `${FACE_WASH}/tonique-visage`)]],
  [/^soin-du-corps-et-visage\/masque-et-gommage\/gommage/, at('un gommage', `${SCRUB}/gommage-corps`, `${SCRUB}/gommage-visage-et-corps`, `${SCRUB}/gommage-visage`)],
  [/^soin-du-corps-et-visage\/masque-et-gommage/, [...at('un masque visage', `${SCRUB}/masque-creme-gel`, SCRUB), ...at('un gommage visage', `${SCRUB}/gommage-visage`)]],
  [/^soin-du-corps-et-visage\/nettoyant-visage\/tonique/, [...at('une lotion anti-âge', `${AGE}/lotion-eau-de-soin-anti-age`), ...at('une brume visage', `${SKIN}/eaux-thermales-brumes`)]],
  [/^soin-du-corps-et-visage\/nettoyant-visage\//, at('un nettoyant visage', `${FACE_WASH}/gel-nettoyant-visage`, `${FACE_WASH}/mousse-nettoyante-visage`, `${FACE_WASH}/creme-nettoyante-visage`, `${FACE_WASH}/lait-nettoyant-visage`)],
  [/^soin-du-corps-et-visage\/soin-des-yeux\/(patch|masque)/, at('un contour des yeux', `${EYES}/soin-contour-des-yeux`, `${AGE}/soin-contour-yeux-anti-age`)],
  [/^soin-du-corps-et-visage\/soin-des-yeux\//, at('un contour des yeux', `${EYES}/soin-contour-des-yeux`, `${AGE}/soin-contour-yeux-anti-age`)],
  [/^soin-du-corps-et-visage\/soin-anti-age\/soin-contour-yeux/, at('un contour des yeux', `${EYES}/soin-contour-des-yeux`)],
  [/^soin-du-corps-et-visage\/soin-anti-age\/(serum|ampoules|huile)/, at('un sérum visage', `${AGE}/serum-visage-jour-anti-age`, `${MOIST}/serum-hydratant-visage`)],
  [/^soin-du-corps-et-visage\/soin-anti-age\/masque/, at('un masque visage', `${SCRUB}/masque-creme-gel`, `${SCRUB}/masque-tissu`)],
  [/^soin-du-corps-et-visage\/soin-anti-age\/(creme-anti-age|brume|lotion)/, at('une crème visage', `${AGE}/creme-anti-age-visage-jour`, `${MOIST}/creme-visage`)],
  [/^soin-du-corps-et-visage\/creme-hydratante\/serum/, [...at('un sérum visage', `${AGE}/serum-visage-jour-anti-age`), ...at('une crème visage', `${MOIST}/creme-visage`)]],
  [/^soin-du-corps-et-visage\/creme-hydratante\/(creme-visage|hydratant-visage)/, at('une crème visage', `${MOIST}/creme-visage`, `${MOIST}/hydratant-visage-et-corps`)],
  [/^soin-du-corps-et-visage\/creme-hydratante\/huile-hydratante-visage/, at('une huile visage', `${AGE}/huile-anti-age-visage`, `${MOIST}/huile-hydratante-corps`)],
  [/^soin-du-corps-et-visage\/creme-hydratante\/(baume|beurre|gel-aloe)/, at('un baume pour le corps', `${MOIST}/hydratant-corps`, `${MOIST}/hydratant-visage-et-corps`)],
  [/^soin-du-corps-et-visage\/(soin-anti-vergetures|soin-anti-cellulite)/, at('une huile pour le corps', `${MOIST}/huile-hydratante-corps`)],
  [/^bien-etre\/massage/, at('une huile pour le corps', `${MOIST}/huile-hydratante-corps`)],
  [/^soin-du-corps-et-visage\/soin-intime/, at('un gel intime', 'hygiene-du-corps/hygiene-intime/toilette-intime')],
  [/^soin-du-corps-et-visage\/soin-des-pieds-et-jambes\/(hydratants|soin|masque)/, at('une crème pour les pieds', `${SKIN}/soin-des-pieds-et-jambes/hydratants-pour-les-pieds`)],
  [/^soin-du-corps-et-visage\/soin-des-levres\//, at('un baume à lèvres', `${SKIN}/soin-des-levres/baume-a-levres`)],
  // ── Cheveux ──
  [/^coiffure\/shampooing\/(?!shampooing-(sec|solide|enfant|classique|anti-poux))/, at('un shampooing', `${WASH_HAIR}/shampooing-classique`)],
  [/^coiffure\/shampooing\/shampooing-sec/, at('une poudre pour les cheveux', `${STYLE}/poudre-coiffante`)],
  [/^coiffure\/soin-capillaire\/(soin-cheveux-boucles|soin-cheveux|soin-tous|soin-anti-fris|soin-capillaire-nuit|botox|lissage|masque)/, [...at('un masque pour les cheveux', `${HAIR}/masque-capillaire`), ...at('un après-shampooing', `${HAIR}/apres-shampooing`)]],
  [/^coiffure\/soin-capillaire\/(demelant|apres)/, [...at('un après-shampooing', `${HAIR}/apres-shampooing`), ...at('un masque pour les cheveux', `${HAIR}/masque-capillaire`)]],
  [/^coiffure\/soin-capillaire\/serum/, [...at('une huile pour les cheveux', `${HAIR}/huile-capillaire`), ...at('un soin sans rinçage', `${HAIR}/demelant-sans-rincage`), ...at('un masque pour les cheveux', `${HAIR}/masque-capillaire`)]],
  [/^coiffure\/soin-capillaire\/(soin-croissance|soin-anti-chute|soin-cuir)/, [...at('un soin pour la racine', `${HAIR}/soin-anti-chute`, `${HAIR}/soin-croissance-capillaire`, `${HAIR}/soin-cuir-chevelu`), ...at('une huile pour les cheveux', `${HAIR}/huile-capillaire`)]],
  [/^coiffure\/produits-coiffants\/(creme|mousse|gel|spray|laque|cire)/, [...at('un gel coiffant', `${STYLE}/gel-coiffant`), ...at('une crème coiffante', `${STYLE}/creme-coiffante`), ...at('un soin pour les boucles', `${HAIR}/soin-cheveux-boucles`)]],
  // ── Maquillage et démaquillage ──
  [/^maquillage\/demaquillant\//, at('un démaquillant', `${MAKEUP_OFF}/eau-micellaire`, `${MAKEUP_OFF}/lait-demaquillant`, `${MAKEUP_OFF}/huile-demaquillante`)],
  [/^maquillage\/fond-de-teint-et-poudre\/(bb|cc|dd|creme-gel)/, [...at('une crème teintée', `${TEINT}/creme-gel-teinte`, `${TEINT}/bb-creme`), ...at('un fond de teint', `${TEINT}/fond-de-teint`)]],
  [/^maquillage\/fond-de-teint-et-poudre\/(anti-cernes|correcteur)/, at('un correcteur', `${TEINT}/correcteur-concealer`, `${TEINT}/anti-cernes`)],
  [/^maquillage\/fond-de-teint-et-poudre\/(contouring|poudre-bronz)/, at('une poudre de soleil', `${TEINT}/poudre-bronzante-soleil`)],
  [/^maquillage\/fond-de-teint-et-poudre\/(poudre|papiers)/, at('une poudre', `${TEINT}/poudre-compacte`, `${TEINT}/poudre-libre`)],
  [/^maquillage\/maquillage-a-levres\/(laque|coffret|base)/, at('un rouge à lèvres', `${LIPS}/rouge-a-levres`)],
  [/^maquillage\/maquillage-a-levres\/huile/, at('un gloss', `${LIPS}/gloss-et-brillant-a-levres`)],
  [/^maquillage\/maquillage-des-yeux\/(teinture|palette-s|encre|poudre-a|fixateur|mascara-a|coffret)/, at('un crayon à sourcils', `${BROWS}/crayon-a-sourcils`)],
  // ── Ongles ──
  [/^manucure-et-pedicure\/soin-et-traitement/, at('un soin des cuticules', `${NAILS}/soins-pour-cuticules`)],
  [/^manucure-et-pedicure\/soins-pour-cuticules/, at('un soin des ongles', `${NAILS}/soin-et-traitement-des-ongles`)],
  // ── Rasage ──
  [/^rasage-et-epilation\/apres-rasage\//, at('un baume après-rasage', `${SHAVE}/apres-rasage/baume-apres-rasage`, `${SHAVE}/apres-rasage/gel-apres-rasage`)],
  [/^rasage-et-epilation\/mousse-et-gel-de-rasage\//, at('un gel à raser', `${SHAVE}/mousse-et-gel-de-rasage/gel-a-raser`, `${SHAVE}/mousse-et-gel-de-rasage/mousse-a-raser`, `${SHAVE}/mousse-et-gel-de-rasage/creme-a-raser`)],
  [/^rasage-et-epilation\/epilation-et-cire\/soin-poils/, [...at('un gommage pour le corps', `${SCRUB}/gommage-corps`), ...at('une lotion visage', `${FACE_WASH}/tonique-visage`)]],
  [/^rasage-et-epilation\/epilation-et-cire\/(apres|soin-anti)/, at('un lait pour le corps', `${MOIST}/hydratant-corps`)],
  // ── Dents ──
  [/^hygiene-dentaire\/anti-taches/, at('un dentifrice', 'hygiene-dentaire/dentifrice-adulte')],
  [/^hygiene-dentaire\/haleine/, at('un bain de bouche', 'hygiene-dentaire/bain-de-bouche')],
  // ── Soleil : seulement vers un solaire ──
  [/^produit-solaire\/preparateur/, at('un autobronzant', 'produit-solaire/autobronzant')],
  // ── Bébé : seulement vers un produit de bébé ──
  [/^soin-et-hygiene-bebe\/soin-bebe\/(soin-specifique|huile-de-soin|lait-et-creme)/, at('un soin de bébé', 'soin-et-hygiene-bebe/soin-bebe/lait-et-creme-hydratante-bebe')],
  [/^soin-et-hygiene-bebe\/shampooing-et-savon-bebe\//, at('un gel lavant de bébé', 'soin-et-hygiene-bebe/shampooing-et-savon-bebe/gel-et-creme-de-douche-bebe', 'soin-et-hygiene-bebe/shampooing-et-savon-bebe/shampooing-douche-2-en-1-bebe')],
]

/** Le format d'un déodorant, comme son nom ou son rayon le dit. */
const DEO_FORMATS: readonly [RegExp, string][] = [
  [/\b(poudre|powder)\b/, 'un déodorant en poudre'],
  [/\b(stick|baton)\b/, STICK.say],
  [/\b(roll ?on|bille)\b/, BALL.say],
  [/\b(spray|vapo\w*|aerosol|brume|atomiseur)\b/, SPRAY.say],
  [/\b(creme|baume)\b/, CREAM.say],
  [/\b(solide|pain|pierre|alun)\b/, SOLID.say],
]
/** Épiler : une crème n'est pas une cire. */
const WAX = 'rasage-et-epilation/epilation-et-cire'
const WAX_FORMATS: readonly [RegExp, string][] = [
  [/\b(bandes?|strips?)\b/, 'des bandes de cire'],
  [/\b(creme|cream|gel|mousse|spray)\b/, 'une crème dépilatoire'],
  [/\b(cires?|wax)\b/, 'une cire à épiler'],
]
const formatIn = (formats: readonly [RegExp, string][], text: string | null): string | null => {
  const t = normalizeToken(text ?? '').replace(/-/g, ' ')
  return formats.find(([re]) => re.test(t))?.[1] ?? null
}
/** « Crème hydratante SPF 30 » se remplace par un solaire : on le dit, le sien ne se présente pas ainsi. */
const SAYS_SUN = /\b(solaires?|soleil|sun\w*|anthelios|photoderm|bronz\w*)\b/
/** Rangé parmi les solaires, le sien en est un, sauf s'il se présente comme une crème de jour. */
const DAILY = /\b(hydrat\w*|jour|day|daily|moistur\w*)\b/

/**
 * Ce qu'on propose n'est pas tout à fait le même objet : ce que c'est, à dire sous son nom.
 * Son nom d'abord (un déodorant en poudre est rangé parmi les billes), puis son rayon.
 * `undefined` : rien à dire, c'est le même geste.
 */
export function sayWhatItIs(p: { name: string | null }, mine: { name: string | null; category: string | null }, shelfSays?: string): string | undefined {
  const filed = mine.category ?? ''
  const named = normalizeToken(mine.name ?? '')
  const hidesSun = named.length > 12 && !SAYS_SUN.test(named) && (!filed.startsWith('produit-solaire/') || DAILY.test(named))
  if (hidesSun && isSunscreen(p.name) && SAYS_SUN.test(normalizeToken(p.name ?? ''))) return 'un solaire'
  const formats = filed.startsWith(DEO) ? DEO_FORMATS : filed.startsWith(WAX) ? WAX_FORMATS : null
  if (!formats) return shelfSays
  const his = formatIn(formats, p.name) ?? shelfSays
  const own = formatIn(formats, mine.name) ?? formatIn(formats, filed.split('/')[2] ?? null)
  return his === own ? undefined : his
}

/** Les rayons voisins du sien, dans l'ordre où les essayer. Vide : on ne sort pas de son rayon. */
export function nextShelves(p: { name: string | null; category: string | null }): readonly NextShelf[] {
  const filed = p.category ?? ''
  const child = isForChild({ name: p.name, category: filed })
  if (child && !filed.startsWith(`${BABY}/`)) return isSunscreen(p.name) ? [] : (FOR_CHILD.find(([re]) => re.test(filed))?.[1] ?? [])
  const rule = RULES.find(([re]) => re.test(filed))
  if (!rule) return []
  const all = rule[1].filter((n) => n.shelf !== filed)
  // Un enfant reste chez les enfants ; un solaire reste un solaire.
  if (child) return all.filter((n) => n.shelf.startsWith(`${BABY}/`))
  if (isSunscreen(p.name)) return all.filter((n) => n.shelf.startsWith('produit-solaire/creme-solaire'))
  return all
}

/**
 * Un autre format du même objet (déodorant, cire) : le titre habituel reste, on dit seulement
 * lequel sous son nom. Le reste vient d'un rayon voisin : « Essaie plutôt une brume parfumée ».
 */
export const isOtherFormat = (instead: string): boolean => [...DEO_FORMATS, ...WAX_FORMATS].some(([, say]) => say === instead)

/** Le même, en trois mots, sous une petite photo fermée : « En stick », « Brume parfumée ». */
export const shortFormat = (instead: string): string => {
  const bare = instead.replace(/^(une?|des) /, '').replace(/^déodorant /, '')
  return bare.charAt(0).toUpperCase() + bare.slice(1)
}

/** Un rayon où l'on choisit sa couleur : fond de teint, rouge à lèvres, vernis, coloration. */
const SHADES = /^maquillage\/(fond-de-teint-et-poudre|maquillage-a-levres|maquillage-des-yeux)\/(?!.*(papiers|base-|fixateur|faux-cils|base$))|vernis-(a-ongles|semi)|^coiffure\/coloration-capillaire\/(?!.*(decolor|eclairc|oxydant-et))/
export const hasShades = (shelf: string | null | undefined): boolean => SHADES.test(shelf ?? '')
