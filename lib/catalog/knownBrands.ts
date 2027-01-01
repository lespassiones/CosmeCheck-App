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
  'Acorelle',
  'Activilong',
  'Alphanova',
  'As I Am',
  'Auchan',
  'Aussie',
  'Aveeno',
  'Avène',
  'Axe',
  'Bepanthen',
  'BepanthenDerma',
  'Bioderma',
  'Biolane',
  'Biotherm',
  'Born to Bio',
  'Byphasse',
  'Cadum',
  'Cantu',
  'Carrefour',
  'Cattier',
  'Caudalie',
  'Centifolia',
  'CeraVe',
  'Cetaphil',
  'Cien',
  'Cien Nature',
  'Clarins',
  'Clinique',
  'Colgate',
  'Corine de Farme',
  'Coslys',
  'Cosmia',
  'Cosmo Naturel',
  'Cottage',
  'Dermaclay',
  'Dermophil',
  'Diadermine',
  'Dop',
  'Douce Nature',
  'Dove',
  'Dr. Hauschka',
  'Ducray',
  'Elmex',
  'Embryolisse',
  'Energie Fruit',
  'Erborian',
  'Eucerin',
  'Fa',
  'Filorga',
  'Florame',
  'Franck Provost',
  'Galénic',
  'Garancia',
  'Garnier',
  'Garnier Ambre Solaire',
  'Garnier Bio',
  'Garnier Ultra Doux',
  'Garnier Ultra Doux Bio',
  'Head & Shoulders',
  'Herbal Essences',
  'Horace',
  'Isdin',
  'Isispharma',
  'Jean Louis David',
  'Jowaé',
  'Kalia Nature',
  "Kiehl's",
  'Klorane',
  'Kérastase',
  "L'Occitane en Provence",
  "L'Oréal",
  "L'Oréal Elsève",
  "L'Oréal Paris",
  'La Roche-Posay',
  'Labell',
  'Labello',
  'Laboratoire SVR',
  'Lactovit',
  'Laino',
  'Lavera',
  'Le Petit Marseillais',
  'Le Petit Olivier',
  'Les Secrets de Loly',
  'Lierac',
  'Logona',
  'Marilou Bio',
  'Marque Repère',
  'Melvita',
  'Mielle',
  'Mixa',
  'Monoprix',
  'Monsavon',
  'Mustela',
  'Narta',
  'Natessance',
  'Neutraderm',
  'Neutrogena',
  'Nivea',
  'Nivea Naturally Good',
  'Nocibé',
  'Noreva',
  'Novexpert',
  'Nuxe',
  'Oden',
  'Olay',
  'Palmolive',
  'Pantene',
  'Parodontax',
  'Patyka',
  'Payot',
  'Phyto',
  'Pétrole Hahn',
  'René Furterer',
  'Respire',
  'Rexona',
  'Rituals',
  'Rogé Cavaillès',
  'SVR',
  'Saint Algue',
  'Sanex',
  'Sanoflore',
  'Schwarzkopf',
  'Sensodyne',
  'Sephora',
  'Shea Moisture',
  'SheaMoisture',
  'Signal',
  "So'Bio Étic",
  'Syoss',
  'Tahiti',
  'The Body Shop',
  'The Inkey List',
  'The Ordinary',
  'Timotei',
  'Topicrem',
  'Typology',
  'Uriage',
  'Ushuaia',
  'Ushuaïa',
  'Vademecum',
  'Vichy',
  'Vivelle Dop',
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

/**
 * Trouvables ici, mais que peu de gens reconnaissent (magasins bio, marques de
 * magasin). Le premier remplaçant, montré en entier, est d'abord cherché parmi les
 * autres : un nom qu'on connaît se croit, et s'achète, plus facilement.
 */
const LESS_KNOWN = new Set(
  [
    'ACM',
    'Acorelle',
    'Alphanova',
    'As I Am',
    'Auchan',
    'Born to Bio',
    'Byphasse',
    'Cattier',
    'Centifolia',
    'Cien Nature',
    'Coslys',
    'Cosmia',
    'Cosmo Naturel',
    'Dermaclay',
    'Douce Nature',
    'Florame',
    'Isispharma',
    'Kalia Nature',
    'Labell',
    'Lactovit',
    'Lavera',
    'Logona',
    'Marilou Bio',
    'Marque Repère',
    'Mielle',
    'Natessance',
    'Neutraderm',
    'Noreva',
    'Oden',
    'Patyka',
    "So'Bio Étic",
  ].map(fold),
)

/** Une marque que presque tout le monde a déjà vue en rayon. */
export const isFamousBrand = (brand: string | null | undefined): boolean =>
  isKnownBrand(brand) && !LESS_KNOWN.has(fold(brand ?? ''))

/** Gammes d'une même maison : « Laboratoire SVR » et « SVR » ne font pas deux marques. */
const HOUSES = ['nivea', 'cien', 'garnier', 'bepanthen', 'svr', 'avene', 'l oreal', 'nuxe', 'cavailles']

/** La maison d'une marque, pour n'en proposer qu'un produit. */
export function brandHouse(brand: string | null | undefined): string {
  const b = fold(brand ?? '')
  return HOUSES.find((h) => ` ${b} `.includes(` ${h}`)) ?? b
}
