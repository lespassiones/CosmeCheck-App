/**
 * Marques qu'on trouve facilement en France : grande surface, pharmacie,
 * parapharmacie, parfumerie. Écrites EXACTEMENT comme dans `catalog.brand`
 * (relevé du 01/01/2027) : elles servent de filtre à la base.
 *
 * Pourquoi : à note égale, un remplaçant n'est utile que si on peut l'acheter.
 * Le tri de la base (note, puis code-barres) met d'abord des marques américaines
 * introuvables ici. Cette liste ne change jamais un score : elle choisit
 * seulement lequel montrer d'abord. Aucune marque ne paie pour y être.
 */
export const KNOWN_BRANDS: readonly string[] = [
  'A-Derma',
  'ACM',
  'Alphanova',
  'Aveeno',
  'Avène',
  'Bepanthen',
  'BepanthenDerma',
  'Bioderma',
  'Cadum',
  'Carrefour',
  'Cattier',
  'Caudalie',
  'Centifolia',
  'CeraVe',
  'Cetaphil',
  'Cien',
  'Clarins',
  'Clinique',
  'Corine de Farme',
  'Diadermine',
  'Dop',
  'Dove',
  'Ducray',
  'Embryolisse',
  'Energie Fruit',
  'Eucerin',
  'Filorga',
  'Florame',
  'Franck Provost',
  'Galénic',
  'Garnier',
  'Garnier Bio',
  'Garnier Ultra Doux',
  'Garnier Ultra Doux Bio',
  'Head & Shoulders',
  'Horace',
  'Jowaé',
  "Kiehl's",
  'Klorane',
  "L'Occitane en Provence",
  "L'Oréal",
  "L'Oréal Elsève",
  "L'Oréal Paris",
  'La Roche-Posay',
  'Laboratoire SVR',
  'Laino',
  'Lavera',
  'Le Petit Marseillais',
  'Lierac',
  'Logona',
  'Melvita',
  'Mixa',
  'Monsavon',
  'Mustela',
  'Natessance',
  'Neutrogena',
  'Nivea',
  'Nivea Naturally Good',
  'Noreva',
  'Novexpert',
  'Nuxe',
  'Oden',
  'Pantene',
  'Patyka',
  'Payot',
  'Phyto',
  'Respire',
  'Rituals',
  'Rogé Cavaillès',
  'SVR',
  'Sanex',
  'Sanoflore',
  'Schwarzkopf',
  'Sephora',
  "So'Bio Étic",
  'The Ordinary',
  'Timotei',
  'Topicrem',
  'Typology',
  'Uriage',
  'Vichy',
  'Weleda',
  'Yves Rocher',
]

const fold = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

const KNOWN = new Set(KNOWN_BRANDS.map(fold))

export const isKnownBrand = (brand: string | null | undefined): boolean => KNOWN.has(fold(brand ?? ''))

/** Gammes d'une même maison : « Laboratoire SVR » et « SVR » ne font pas deux marques. */
const HOUSES = ['nivea', 'garnier', 'bepanthen', 'svr', 'avene', 'l oreal', 'nuxe', 'cavailles']

/** La maison d'une marque, pour n'en proposer qu'un produit. */
export function brandHouse(brand: string | null | undefined): string {
  const b = fold(brand ?? '')
  return HOUSES.find((h) => ` ${b} `.includes(` ${h}`)) ?? b
}
