/**
 * « À quoi sert ce produit ? », lu dans son nom, son rayon et sa liste.
 *
 * Ce qui ne doit jamais régresser : un savon solide à la place d'une douche, une
 * crème sans filtre à la place d'une crème SPF, un lot ou une recharge.
 */
import { isBar, isForOtherSkin, isForSomethingElse, isSameUse, isTrueSoap, kindOf, saysSameUse } from '@/lib/catalog/sameUse'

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
    expect(isForSomethingElse('Crème solaire visage', 'Crème de jour SPF 30')).toBe(false)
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
    expect(saysSameUse('Cicaplast B5+', 'Crème hydratante')).toBe(false)
    expect(saysSameUse('Baume réparateur', 'Crème hydratante')).toBe(true)
  })
})

describe('la peau que le nom dit', () => {
  it('« peaux grasses » n’est pas pour une peau sèche, et l’inverse', () => {
    expect(isForOtherSkin('Gel purifiant peaux mixtes à grasses', 'seche')).toBe(true)
    expect(isForOtherSkin('Baume peaux très sèches', 'grasse')).toBe(true)
    expect(isForOtherSkin('Gel lavant corps doux', 'seche')).toBe(false)
    expect(isForOtherSkin('Gel purifiant', null)).toBe(false)
  })
})
