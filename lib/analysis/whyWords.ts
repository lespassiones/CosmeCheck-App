/**
 * Les ingrédients en mots de tous les jours, pour « Pourquoi 39 % ? » (`whyScore.ts`).
 *
 * Ce qu'on dit d'un ingrédient est ce que l'appli en dit déjà ailleurs (`lib/onboarding/verdict`),
 * jamais une promesse de soin. Un nom absent d'ici n'est pas traduit au hasard : il est
 * compté (« 2 autres ingrédients utiles »), et son nom se lit d'un toucher.
 *
 * Chaque motif reconnaît le nom français du calcul ET le nom de l'étiquette, en minuscules
 * et sans accents.
 */
export interface PlainIngredient {
  match: RegExp
  /** Après « Contient » : « de la glycérine ». */
  what: string
  /** « qui hydrate ». */
  does: string
  /** Dans un produit pour les cheveux, si ce n'est pas la même chose. `null` : on ne sait pas le dire. */
  hair?: string | null
}

const HYDRATES = 'qui hydrate'
const FEEDS = 'qui nourrit'
const SOOTHES = 'qui apaise'
const PROTECTS = 'qui protège'
const DRINKS = 'qui absorbe le gras'

export const PLAIN: readonly PlainIngredient[] = [
  { match: /\bglycer(in|ine|ol)\b/, what: 'de la glycérine', does: HYDRATES },
  { match: /hyaluron/, what: "de l'acide hyaluronique", does: HYDRATES },
  { match: /^(uree|urea)$/, what: "de l'urée", does: HYDRATES },
  { match: /^sorbitol$/, what: 'du sorbitol', does: HYDRATES },
  { match: /^(acide lactique|lactic acid)$/, what: "de l'acide lactique", does: HYDRATES },
  { match: /^betaine$/, what: 'de la bétaïne', does: HYDRATES },
  { match: /karite|butyrospermum|shea butter/, what: 'du beurre de karité', does: FEEDS },
  { match: /cacao|cocoa/, what: 'du beurre de cacao', does: FEEDS },
  { match: /mangue|mangifera/, what: 'du beurre de mangue', does: FEEDS },
  { match: /tournesol|helianthus/, what: "de l'huile de tournesol", does: FEEDS },
  { match: /huile de coco|^coco$|cocos nucifera|coconut oil/, what: "de l'huile de coco", does: FEEDS },
  { match: /amande|prunus amygdalus/, what: "de l'huile d'amande douce", does: FEEDS },
  { match: /jojoba|simmondsia/, what: "de l'huile de jojoba", does: FEEDS },
  { match: /\bolive\b|olea europaea/, what: "de l'huile d'olive", does: FEEDS },
  { match: /argan/, what: "de l'huile d'argan", does: FEEDS },
  { match: /ricin/, what: "de l'huile de ricin", does: FEEDS },
  { match: /soja/, what: "de l'huile de soja", does: FEEDS },
  { match: /avocat|persea/, what: "de l'huile d'avocat", does: FEEDS },
  { match: /squal[ae]n/, what: 'du squalane', does: FEEDS },
  { match: /^huiles? vegetales?$/, what: 'des huiles végétales', does: 'qui nourrissent' },
  { match: /^miel$|^honey$|^mel$/, what: 'du miel', does: FEEDS },
  { match: /niacinamide|vitamine b3/, what: 'de la niacinamide', does: 'qui resserre les pores', hair: null },
  { match: /aloe/, what: "de l'aloe vera", does: SOOTHES },
  { match: /panthenol|vitamine b5/, what: 'du panthénol', does: SOOTHES },
  { match: /allantoin/, what: "de l'allantoïne", does: SOOTHES },
  { match: /centella|madecasso|asiatico/, what: 'de la centella', does: SOOTHES },
  { match: /bisabolol/, what: 'du bisabolol', does: SOOTHES },
  { match: /\bavoine\b|avena sativa/, what: "de l'avoine", does: SOOTHES },
  { match: /camomille|chamomilla/, what: 'de la camomille', does: SOOTHES },
  { match: /calendula/, what: 'du calendula', does: SOOTHES },
  { match: /ceramide/, what: 'des céramides', does: 'qui renforcent la peau', hair: 'qui renforcent les cheveux' },
  { match: /acide salicylique|salicylic acid/, what: "de l'acide salicylique", does: 'qui débouche les pores', hair: 'qui nettoie le cuir chevelu' },
  { match: /oxyde de zinc|zinc oxide/, what: "de l'oxyde de zinc", does: PROTECTS },
  { match: /\bzinc\b/, what: 'du zinc', does: 'qui limite la brillance', hair: 'qui limite le gras' },
  { match: /argile|\bclay\b|bentonite|montmorillonite/, what: "de l'argile", does: DRINKS },
  { match: /kaolin/, what: 'du kaolin', does: DRINKS },
  { match: /charbon|charcoal/, what: 'du charbon', does: DRINKS },
  { match: /cire d.abeille|cera alba|beeswax/, what: "de la cire d'abeille", does: PROTECTS },
  { match: /vitamine e\b|tocopher/, what: 'de la vitamine E', does: PROTECTS },
  { match: /vitamine c\b|ascorb/, what: 'de la vitamine C', does: "qui donne de l'éclat", hair: null },
  { match: /acide glycolique|glycolic acid/, what: "de l'acide glycolique", does: 'qui lisse la peau', hair: null },
  { match: /bakuchiol/, what: 'du bakuchiol', does: 'qui lisse la peau', hair: null },
  { match: /\bretino?l\b|retinyl|retinal/, what: 'du rétinol', does: 'qui lisse la peau', hair: null },
  { match: /keratin/, what: 'de la kératine', does: 'qui renforce', hair: 'qui renforce les cheveux' },
]

/** Ce que le calcul déconseille sous un nom de famille, et pas sous celui de l'étiquette. */
export const KINDS: readonly { match: RegExp; what: string }[] = [
  { match: /^conservateurs?\b/, what: 'un conservateur' },
  { match: /silicone/, what: 'des silicones' },
  { match: /^colorants?\b/, what: 'un colorant' },
  { match: /huiles? essentielles?/, what: 'des huiles essentielles' },
  { match: /filtres? uv/, what: 'un filtre UV' },
  { match: /parabene/, what: 'des parabènes' },
]

/** Une huile ou un beurre sans entrée au-dessus : son nom français se comprend tout seul. */
export const OIL = /^(huile|beurre) (de |d')/

/** Le calcul nomme parfois un rôle, pas un ingrédient. `mine` : « ta peau » ou « tes cheveux ». */
export const ROLES: readonly { match: RegExp; text: (mine: string) => string }[] = [
  { match: /(nettoyant|lavant|tensioactif)\w*( tres)? doux|glucoside|cocamidopropyl|coco-?betaine/, text: () => 'Lave en douceur' },
  { match: /^agents? (nettoyants?|lavants?)$/, text: (mine) => `Nettoie ${mine}` },
  { match: /humectant|hydratant|hydratation/, text: (mine) => `Contient de quoi hydrater ${mine}` },
  { match: /emollient|adoucissant/, text: (mine) => `Contient de quoi adoucir ${mine}` },
  { match: /apaisant/, text: (mine) => `Contient de quoi apaiser ${mine}` },
  { match: /antioxydant/, text: (mine) => `Contient de quoi protéger ${mine}` },
  { match: /entretien de la peau|conditionneur|conditionnant/, text: (mine) => `Prend soin de ${mine}` },
]

/**
 * Les familles qu'elle évite, après « Contient ». Celles au pluriel se disent toutes seules
 * (« des conservateurs ») : ici, les autres, et celles dont le nom n'est pas français.
 */
export const FAMILY_WORDS: Record<string, string> = {
  Parabens: 'des parabènes',
  'Composés éthoxylés': 'des ingrédients éthoxylés',
  'Composés propoxylés': 'des ingrédients propoxylés',
  'Parfum (synthèse)': 'du parfum',
  CMR: 'un ingrédient classé CMR',
  'Acide salicylique et dérivés': "de l'acide salicylique",
  Alcool: "de l'alcool asséchant",
  Arachides: "de l'arachide",
  Colophane: 'de la colophane',
  'Colorant capillaire': 'un colorant pour cheveux',
  'Colorant minéral': 'un colorant minéral',
  'Colorant naturel': 'un colorant naturel',
  COV: 'des COV',
  DEA: 'de la DEA',
  MEA: 'de la MEA',
  TEA: 'de la TEA',
  EDTA: "de l'EDTA",
  'Filtre UV minéral': 'un filtre UV minéral',
  'Filtres UV chimiques': 'des filtres UV chimiques',
  Fluor: 'du fluor',
  Gluten: 'du gluten',
  Glycol: 'du glycol',
  'Huile de Palme (dérivés)': "de l'huile de palme",
  'Huile estérifiée': 'une huile estérifiée',
  'Huile hydrogénée': 'une huile hydrogénée',
  'Huile végétale': 'une huile végétale',
  'Libérateur de formaldéhyde': 'un libérateur de formaldéhyde',
  'PEG et PPG': 'des PEG',
  PFAS: 'des PFAS',
  Persulfate: 'du persulfate',
  'Perturbateur endocrinien suspecté': 'un perturbateur endocrinien suspecté',
  'Polymère de synthèse': 'un polymère de synthèse',
  PPD: 'de la PPD',
  "Sel d'aluminium": "un sel d'aluminium",
}
