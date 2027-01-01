/**
 * « À quoi sert ce produit ? », lu dans son nom, son rayon et sa liste.
 *
 * Ce qui ne doit jamais régresser : un savon solide à la place d'une douche, une
 * crème sans filtre à la place d'une crème SPF, un lot ou une recharge.
 */
import {
  isBar,
  isForChild,
  isForOtherSkin,
  isForSomethingElse,
  isMisfiled,
  isSameUse,
  isSunscreen,
  isTrueSoap,
  kindOf,
  saysSameUse,
} from '@/lib/catalog/sameUse'

const GEL = 'Aqua, Glycerin, Coco-Glucoside, Cocamidopropyl Betaine'
const SOAP = 'Sodium Olivate, Sodium Cocoate, Aqua, Glycerin'
const p = (name: string, ingredientsText = GEL, category: string | null = null) => ({ name, ingredientsText, category })

describe('un autre usage', () => {
  it('ni bébé, ni homme, ni yeux, ni peeling, sauf si le sien en est un', () => {
    for (const other of [
      'Crème bébé douce',
      'Men Energizing cream',
      'Contour des yeux',
      'Peeling AHA 30 %',
      'Crème solaire SPF 50',
      'Coffret hydratation visage',
      'Base micellaire concentrée',
      'Lotion super éclaircissante',
      'Gel lavant tatouage',
    ])
      expect(isForSomethingElse(other, 'Crème hydratante')).toBe(true)
    expect(isForSomethingElse('Crème hydratante riche', 'Crème hydratante')).toBe(false)
    expect(isForSomethingElse('Lait bébé', 'Crème bébé')).toBe(false)
  })
  it('un lot, une recharge ou un coffret ne remplace jamais un flacon', () => {
    for (const other of ['Lot*2 Déodorant bille', 'Crème Mains - 2 x 75 ml', 'Gel douche éco-recharge', 'Duo crème visage'])
      expect(isForSomethingElse(other, 'Lot crème')).toBe(true)
    expect(isForSomethingElse('Lotion corporelle 48h', 'Lait corps')).toBe(false)
  })
  it('ce que le sien protège, son remplaçant le protège aussi', () => {
    expect(isForSomethingElse('Crème de jour', 'Crème de jour SPF 30')).toBe(true)
    expect(isForSomethingElse('Crème solaire visage SPF 50', 'Crème de jour SPF 30')).toBe(false)
    expect(isForSomethingElse('Gel douche amande', 'Gel douche gommant')).toBe(true)
    expect(isForSomethingElse('Gommage corps au sucre', 'Gel douche gommant')).toBe(false)
  })
  it('quand le rayon dit déjà le geste, le nom n’a pas à le dire', () => {
    const hands = 'soin-du-corps-et-visage/soin-des-mains/creme-pour-les-mains'
    expect(isForSomethingElse('Crème réparatrice', 'Crème mains', hands)).toBe(false)
    expect(isForSomethingElse('Crème mains', 'Crème réparatrice', hands)).toBe(false)
    expect(isForSomethingElse('Crème mains', 'Crème réparatrice')).toBe(true)
  })
})

describe('le genre se lit dans le nom', () => {
  it.each([
    ['Gel douche surgras', 'nettoyant'],
    ["Douche huile précieuse à l'huile d'argan", 'huile-douche'],
    ['Huile micellaire démaquillante', 'huile-nettoyante'],
    ['Eau micellaire', 'micellaire'],
    ['Shampooing doux', 'shampooing'],
    ['Après-shampooing nourrissant', 'apres-shampooing'],
    ['Lotion tonique apaisante', 'tonique'],
    ['Lait démaquillant', 'demaquillant'],
    ['Crème mains', 'creme'],
  ])('%s : %s', (name, kind) => expect(kindOf(name)).toBe(kind))
  it('un nom qui ne dit rien ne se devine pas', () => expect(kindOf('Nivea')).toBeNull())
})

describe('un savon n’est pas une douche', () => {
  it('le vrai savon se lit dans la liste, le pain dans le nom', () => {
    expect(isTrueSoap(SOAP)).toBe(true)
    expect(isTrueSoap(GEL)).toBe(false)
    expect(isBar(p("Mon Savon Rebotica à l'Églantier, 115 g", SOAP))).toBe(true)
    expect(isBar(p('Pain surgras'))).toBe(true)
    expect(isBar(p('Savon visage liquide tonique'))).toBe(false)
  })
  it('le remplaçant d’une huile de douche se verse, et ne contient pas de savon', () => {
    const mine = p("Douche huile précieuse à l'huile d'argan")
    expect(isSameUse(p("Mon Savon Rebotica à l'Églantier, 115 g", SOAP), mine)).toBe(false)
    expect(isSameUse(p('Gel douche au savon de Marseille', SOAP), mine)).toBe(false)
    expect(isSameUse(p('Gel lavant corps doux'), mine)).toBe(true)
  })
  it('mais un savon se remplace par un savon', () => {
    expect(isSameUse(p('Savon surgras au karité', SOAP), p('Savon solide', SOAP))).toBe(true)
  })
  it('ni une crème par un sérum, ni une eau micellaire par une huile', () => {
    expect(isSameUse(p('Sérum hydratant'), p('Crème hydratante'))).toBe(false)
    expect(isSameUse(p('Huile micellaire démaquillante'), p('Eau micellaire'))).toBe(false)
    expect(isSameUse(p('Gelée nettoyante'), p('Eau micellaire'))).toBe(true)
  })
  it('un nom muet passe, mais ne prouve rien', () => {
    expect(isSameUse(p('Cicaplast B5+'), p('Crème hydratante'))).toBe(true)
    expect(saysSameUse('Cicaplast B5+', { name: 'Crème hydratante' })).toBe(false)
    expect(saysSameUse('Baume réparateur', { name: 'Crème hydratante' })).toBe(true)
  })
})

describe('les mauvaises propositions du contrôle du 01/01/2027', () => {
  it('une lotion purifiante est un tonique, pas un lait pour le corps', () => {
    for (const name of ['Effaclar Lotion astringente', 'Lotion purifiante', 'Lotion anti-imperfections']) expect(kindOf(name)).toBe('tonique')
    expect(kindOf('Lotion corporelle au karité')).toBe('lait')
    expect(isSameUse(p('Lotion corporelle au karité'), p('Lotion purifiante'))).toBe(false)
  })
  it('une eau thermale est « à 100 % » pour tout le monde : elle ne remplace ni un baume, ni une crème, ni un sérum', () => {
    for (const name of ['Eau Thermale - 300 ml', 'Eaux florales', 'Thermal Spring Water', 'Eau pure en brume']) expect(kindOf(name)).toBe('tonique')
    for (const mine of ['Baume Hydratant Peaux Sèches', 'Crème hydratante', 'Sérum hydratant']) {
      expect(isSameUse(p('Eau Thermale - 300 ml', 'AQUA'), p(mine))).toBe(false)
    }
    expect(kindOf("Crème apaisante à l'eau thermale")).toBe('creme')
  })
  it('des croûtes de lait ne se soignent pas à l’arnica, et pour un bébé le nom doit le dire', () => {
    const mine = { name: 'Kelual Émulsion Croûtes de Lait Bébé', category: 'soin-et-hygiene-bebe/soin-bebe' }
    expect(isForSomethingElse('Arnica Crème', mine.name)).toBe(true)
    expect(isForSomethingElse('Crème douce bébé', mine.name)).toBe(true)
    expect(saysSameUse('Crème hydratante', { name: 'Crème bébé' })).toBe(false)
    expect(saysSameUse('Crème hydratante bébé', { name: 'Crème bébé' })).toBe(true)
    expect(saysSameUse('Crème hydratante', { name: 'Crème douce', category: 'soin-et-hygiene-bebe/creme' })).toBe(false)
  })
  it('un soin de la peau rangé parmi les cheveux : ni proposé, ni remplacé', () => {
    const shelf = 'coiffure/apres-shampooing'
    expect(isForSomethingElse('Cure régénérante pour la peau mature', 'Glycolic Gloss sérum sans rinçage', shelf)).toBe(true)
    expect(isForSomethingElse('Gel douche corps et cheveux', 'Shampooing doux', shelf)).toBe(false)
    expect(isMisfiled({ name: 'Derma Skin Clear gel nettoyant', category: 'coiffure/shampooing' })).toBe(true)
    expect(isMisfiled({ name: 'Shampooing peaux sensibles', category: 'coiffure/shampooing' })).toBe(false)
    expect(isMisfiled({ name: 'Crème visage', category: 'soin-du-corps-et-visage/creme-hydratante' })).toBe(false)
  })
  it('un savon vendu en millilitres se verse', () => {
    expect(isBar(p('Savon Extra Pur de Marseille 500 ml', SOAP))).toBe(false)
    expect(isBar(p('Savon de Marseille 300 g', SOAP))).toBe(true)
  })
})

describe('un solaire ne se remplace que par un solaire (rayon du catalogue, lu le 01/01/2027)', () => {
  const shelf = 'produit-solaire/creme-solaire'
  const mine = 'Anthelios UVMune 400 Fluide Invisible SPF 50+ - 50 ml'
  it.each([
    'Change Intensif ABCDerm',
    'Dentargile Menthe - 75 ML - Cattier',
    'hello antiplaque and whitening',
    'Wundschutzcreme',
    'effaclar',
    'Vinocrush',
    'Arztseife',
    "Huile de Karanja",
    'Lait après-solaire apaisant',
  ])('« %s » est rangé au rayon solaire : il ne protège pas', (other) => {
    expect(isForSomethingElse(other, mine, shelf)).toBe(true)
    // Le sien ne dit pas son indice, le rayon le dit pour lui.
    expect(isForSomethingElse(other, 'Fluide invisible visage', shelf)).toBe(true)
  })
  it('un indice plus bas, ou pas écrit, ne protège pas autant', () => {
    for (const other of ['Crème solaire SPF 30', 'Lait solaire enfant', 'Fluide SPF15']) expect(isForSomethingElse(other, mine, shelf)).toBe(true)
    for (const other of ['Crème solaire minérale SPF 50', 'Fluide SPF50+ - 40 ml', 'Spray solaire IP 50']) {
      expect(isForSomethingElse(other, mine, shelf)).toBe(false)
    }
    // Le sien ne dit pas le sien (« Nivea Sun ») : au moins 30, et écrit.
    for (const other of ['Lait solaire - 200 ml', 'Fluide Solaire Visage - 50 ml - SPF 15']) expect(isForSomethingElse(other, 'Crème solaire visage', shelf)).toBe(true)
    expect(isForSomethingElse('Lait solaire SPF 30', 'Crème solaire visage', shelf)).toBe(false)
    // « 50+ » écrit seul est un indice aussi ; « 50 ml » n'en est pas un.
    expect(isForSomethingElse('Capital Lumière Jour SPF 15', 'Intense Protect 50+ Fluide Ultra Protection - 150 ml', shelf)).toBe(true)
    expect(isForSomethingElse('Crème solaire - 50 ml', mine, shelf)).toBe(true)
  })
  it('ni un soin de la kératose, ni la couleur d’une autre peau, sauf si le sien en est un', () => {
    for (const other of [
      'Eryfotona Fluide Ak-nmsc SPF 100+ Soins du Visage Isdin - 50 ml',
      'Anthelios Mineral One 50+ 04 Brune / Brown - 30 ml',
      'Anthelios Mineral One SPF 50+ 02 Moyenne/medium - 30 ml',
      'Crème Solaire Solide Très Haute Protection SPF 50+ Beige - 20 g',
      'Crème Visage Haute Protection SPF 50 #gold - 50 ml',
    ]) {
      expect(isForSomethingElse(other, mine, shelf)).toBe(true)
      expect(isForSomethingElse(other, 'Anthelios Mineral One 50+ 03 Medium', shelf)).toBe(false)
    }
    // « Mineral One » d'une autre marque n'a pas de couleur ; « peaux claires » n'en est pas une non plus.
    for (const other of ['The Mineral One - Hydratant Visage SPF 50 - 50 ml', 'Lait solaire peaux claires SPF 50+']) {
      expect(isForSomethingElse(other, mine, shelf)).toBe(false)
    }
  })
  it('à la place d’une huile SPF 30, jamais une huile de bronzage', () => {
    const oil = { name: "Huile Solaire à l'Huile d'Abricot Bio SPF 30", category: 'produit-solaire/huile-de-bronzage' }
    for (const other of [
      'Graisse à Traire Huile Bronzante Activateur de Bronzage',
      'Huile de Bronzage au Cacao - 100 ml',
      'Aloha Huile de Soin et Bronzage sans Facteur de Protection Solaire',
      'Eau solaire Rafraîchissante Sans SPF - 300 ml',
      'Huile Vitaminée Hydratante',
    ]) {
      expect(isSameUse(p(other), p(oil.name, GEL, oil.category))).toBe(false)
      expect(saysSameUse(other, oil)).toBe(false)
    }
    // La protection compte, pas la texture : une crème SPF 50 remplace une huile SPF 30.
    expect(isSameUse(p('Crème Solaire Minérale SPF 50'), p(oil.name, GEL, oil.category))).toBe(true)
    expect(saysSameUse('Crème Solaire Minérale SPF 50', oil)).toBe(true)
  })
  it('un stick à lèvres ou une crème teintée n’est pas qu’un solaire', () => {
    expect(['Lait solaire SPF 50+', 'Stick à lèvres SPF 50', 'BB crème SPF 20', 'Crème de jour', null].map(isSunscreen)).toEqual([
      true,
      false,
      false,
      false,
      false,
    ])
  })
  it('un après-soleil se remplace par un après-soleil, jamais par un solaire', () => {
    const after = 'produit-solaire/apres-soleil'
    expect(isForSomethingElse('Lait après-soleil à l’aloe vera', 'Lait après-solaire', after)).toBe(false)
    expect(isForSomethingElse('Crème apaisante', 'Lait après-soleil', after)).toBe(false)
    expect(isForSomethingElse('Lait après-soleil', 'Lait corps')).toBe(true)
  })
  it('et un dentifrice ou une crème de change restent dans leur rayon', () => {
    expect(isForSomethingElse('Dentargile Menthe', 'Gel douche')).toBe(true)
    expect(isForSomethingElse('Dentifrice menthe', 'Dentifrice blancheur', 'hygiene-dentaire/dentifrice-adulte')).toBe(false)
    expect(isForSomethingElse('Crème douce bébé', 'Crème pour le change bébé')).toBe(true)
  })
})

it('un produit pour enfant se lit dans son nom ou dans son rayon', () => {
  expect(isForChild({ name: 'Lait de toilette', category: 'soin-et-hygiene-bebe/soin-bebe' })).toBe(true)
  expect(isForChild({ name: 'Gel lavant bébé', category: null })).toBe(true)
  expect(isForChild({ name: 'Gel lavant', category: 'hygiene-du-corps/produit-de-bain/gel-douche' })).toBe(false)
  expect(isForChild({ name: null, category: null })).toBe(false)
})

describe('la peau que le nom dit', () => {
  it('« peaux grasses » n’est pas pour une peau sèche, et l’inverse', () => {
    expect(isForOtherSkin('Gel purifiant peaux mixtes à grasses', 'seche')).toBe(true)
    expect(isForOtherSkin('Baume peaux très sèches', 'grasse')).toBe(true)
    expect(isForOtherSkin('Gel lavant corps doux', 'seche')).toBe(false)
    expect(isForOtherSkin('Gel purifiant', null)).toBe(false)
  })
})
