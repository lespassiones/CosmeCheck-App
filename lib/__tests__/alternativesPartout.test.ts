/**
 * « Rien à te proposer » ne doit plus arriver quand une vraie solution existe (01/01/2027).
 *
 * Ce qui ne doit jamais régresser : un solaire ne se remplace que par un solaire, un
 * traitement ne se remplace pas, un autre format se dit, et rien n'est proposé qui ne soit
 * pas pour soi. Le reste du moteur : `onboardingAlternative.test.ts` et `sameUse.test.ts`.
 */
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}))
jest.mock('@/lib/supabase/client', () => {
  const calls: { words: string[][]; analyses: string[][] } = { words: [], analyses: [] }
  const query = (table: string) => {
    let eans: string[] = []
    const q = {
      select: () => q,
      in: (_: string, v: string[]) => ((eans = v), q),
      then: (ok: (r: { data: unknown; error: unknown }) => unknown) => {
        if (table === 'product_analyses') calls.analyses.push(eans)
        const known = { ean: '1111111111111', items: [{ position: 1, input: 'Aqua', slug: 'aqua', name: 'AQUA', colorRating: 'Vert', tags: [] }], score: 15, category: null, catalogCategory: null, productType: null }
        return Promise.resolve({ data: table === 'product_analyses' ? [known].filter((a) => eans.includes(a.ean)) : [], error: null }).then(ok)
      },
    }
    return q
  }
  return {
    calls,
    db: () => ({ from: query }),
    supabase: {
      rpc: async (_: string, { p_tokens }: { p_tokens: string[] }) => {
        calls.words.push(p_tokens)
        // Un paquet de plus de cinquante mots est « trop lourd » : il doit se relire en deux.
        if (p_tokens.length > 50) return { data: null, error: { message: 'trop long' } }
        return { data: p_tokens.map((t, i) => ({ input_token: t, position_idx: i, slug: t, name: t.toUpperCase(), translation_fr: null, color_rating: 'Vert', tags: [], all_functions: [], match_kind: 'exact' })), error: null }
      },
    },
  }
})

import { isKnownBrand } from '@/lib/catalog/knownBrands'
import { nextShelves, sayWhatItIs } from '@/lib/catalog/nextShelf'
import { guardsFromSun, isFairSwap, isForChild, isForSomethingElse, isListWhole, isSameUseHere, isTreatment, kindOf, missingExtra, saysSameUseHere } from '@/lib/catalog/sameUse'
import { isShowable, secondShelf } from '@/lib/onboarding/alternative'
import { isCrude, shownName } from '@/lib/catalog/shownName'
import { matchIngredients, readManyProducts } from '@/lib/onboarding/productLookup'

const BALL = 'hygiene-du-corps/deodorant/deodorant-bille'
const SUN = 'produit-solaire/creme-solaire'

describe('les rayons voisins', () => {
  it('une eau de Cologne mène aux brumes, un déodorant à bille aux autres formats, et on le dit', () => {
    expect(nextShelves({ name: 'Eau de Cologne Lavande', category: 'parfum/parfum-pour-femme/eau-de-cologne-pour-femme' })[0].say).toBe('une brume parfumée')
    expect(nextShelves({ name: 'Rexona', category: BALL }).map((n) => n.say)).toEqual(['un déodorant en stick', 'un déodorant en crème', 'un déodorant en spray', 'un déodorant solide'])
  })
  it('« Famille et Bébé » reste un produit d’enfant ; « peau de bébé » est une promesse', () => {
    expect(isForChild({ name: 'Savon Doux Peaux Sensibles Famille et Bébé', category: 'hygiene-du-corps/produit-de-bain/savon-solide' })).toBe(true)
    expect(isForChild({ name: 'BB Crème effet « Peau de Bébé »', category: null })).toBe(false)
    expect(isForChild({ name: 'Crème bébés et adultes', category: null })).toBe(false)
  })
  it('un solaire ne sort jamais des solaires, un produit d’enfant jamais des enfants', () => {
    expect(nextShelves({ name: 'Crème visage SPF 50', category: 'soin-du-corps-et-visage/creme-hydratante/creme-visage' })).toEqual([])
    for (const n of nextShelves({ name: 'Shampooing enfant', category: 'coiffure/shampooing/shampooing-classique' })) expect(n.shelf).toMatch(/^soin-et-hygiene-bebe/)
  })
  it('le format se lit d’abord dans le nom : une poudre rangée parmi les billes se dit', () => {
    const mine = { name: 'Motionsense', category: BALL }
    expect(sayWhatItIs({ name: 'Déodorant Naturel en Poudre' }, mine)).toBe('un déodorant en poudre')
    expect(sayWhatItIs({ name: 'Déodorant Roll-on Neutre' }, mine, 'un déodorant en stick')).toBeUndefined()
    expect(sayWhatItIs({ name: 'Déo Apaisant 24h' }, mine)).toBeUndefined()
    expect(sayWhatItIs({ name: 'Déo Apaisant 24h' }, mine, 'un déodorant en stick')).toBe('un déodorant en stick')
    expect(sayWhatItIs({ name: 'Crème visage' }, { name: 'Sérum', category: 'soin-du-corps-et-visage/creme-hydratante/serum-hydratant-visage' })).toBeUndefined()
  })
})

describe('ce qu’on ne propose jamais', () => {
  const sun = { name: 'Crème Solaire SPF 50', category: SUN, ingredientsText: 'Aqua, Octocrylene, Homosalate, Glycerin, Parfum' }
  it('un solaire protège, et sa liste le prouve', () => {
    expect(guardsFromSun(sun)).toBe(true)
    expect(isListWhole({ ...sun, ingredientsText: 'Aqua, Glycerin, Parfum, Alcohol, Panthenol' })).toBe(false)
    expect(saysSameUseHere('Lait hydratant corps', sun)).toBe(false)
  })
  it('un indice écrit sur le sien se garde, même sur un fond de teint', () => {
    const bb = { name: 'BB Crème SPF 20', category: 'maquillage/fond-de-teint-et-poudre/bb-creme', ingredientsText: 'Aqua, Glycerin, Titanium Dioxide' }
    for (const gestures of [true, false]) {
      expect(isSameUseHere({ name: 'Hydro BB Crème', category: null, ingredientsText: 'Aqua, Glycerin' }, bb, gestures)).toBe(false)
      expect(isSameUseHere({ name: 'BB Cream SPF 15', category: null, ingredientsText: 'Aqua, Glycerin' }, bb, gestures)).toBe(false)
      expect(isSameUseHere({ name: 'BB Crème Hydratante SPF 30', category: null, ingredientsText: 'Aqua, Glycerin' }, bb, gestures)).toBe(true)
    }
  })
  it('un savon à raser ne remplace que du rasage', () => {
    const shave = { name: 'Savon à Raser Multi-usages' }
    expect(isFairSwap(shave, { name: 'Savon Doux Famille et Bébé', category: 'hygiene-du-corps/produit-de-bain/savon-solide' })).toBe(false)
    expect(isFairSwap(shave, { name: 'Sensitive', category: 'rasage-et-epilation/mousse-et-gel-de-rasage/gel-a-raser' })).toBe(true)
  })
  it('une brume d’oreiller, une argile à mélanger', () => {
    const cologne = { name: 'Eau de Cologne', category: 'parfum/parfum-mixte/eau-de-cologne-mixte' }
    expect(isFairSwap({ name: "Brume d'Oreiller aux Huiles Essentielles" }, cologne)).toBe(false)
    expect(isFairSwap({ name: 'Brume Parfumée Corps Argan' }, cologne)).toBe(true)
    expect(isFairSwap({ name: 'Argile verte surfine' }, { name: 'Masque purifiant', category: 'soin-du-corps-et-visage/masque-et-gommage/masque-creme-gel' })).toBe(false)
  })
  it('rien à la place d’un traitement ; un produit plus simple le dit', () => {
    expect(isTreatment({ name: 'Pouxit Végétal Traitement Anti-poux & Lentes', category: 'coiffure/soin-capillaire/soin-anti-poux' })).toBe(true)
    expect(isTreatment({ name: 'Crème visage', category: 'soin-du-corps-et-visage/creme-hydratante/creme-visage' })).toBe(false)
    expect(isTreatment({ name: 'Spray Gorge Calme les Irritations', category: null })).toBe(true)
    expect(missingExtra({ name: 'Lotion douce', ingredientsText: 'Aqua, Glycerin' }, 'Lotion exfoliante AHA')).toBe('sans exfoliant')
    // Sa liste en a, ou tout le rayon le fait : on ne dit pas qu'il n'en a pas.
    expect(missingExtra({ name: 'Lotion douce', ingredientsText: 'Aqua, Glycolic Acid' }, 'Lotion exfoliante AHA')).toBeNull()
    expect(missingExtra({ name: 'Poudre de Soleil', ingredientsText: 'Mica' }, 'Sun Touch Bronzer', ['maquillage/fond-de-teint-et-poudre/poudre-bronzante-soleil'])).toBeNull()
    expect(missingExtra({ name: 'Gelée lavante', ingredientsText: 'Aqua' }, 'Gel gommant', ['soin-du-corps-et-visage/masque-et-gommage/gommage-visage'])).toBeNull()
  })
  it.each([
    ['un soin des lèvres', 'Pro Intense Lippenpflege', 'Gommage au sucre pour les lèvres', 'soin-du-corps-et-visage/soin-pour-homme/gommage-exfoliant-homme', true],
    ['un masque visage pour des lèvres', 'Masque Visage', 'Gommage au sucre pour les lèvres', 'soin-du-corps-et-visage/soin-pour-homme/gommage-exfoliant-homme', false],
    ['un sérum à cils pour des rides', 'Sérum Cils au Ricin', 'Eye & deep line serum', 'soin-du-corps-et-visage/soin-anti-age/serum-visage-jour-anti-age', false],
    ['un baume à ongles pour des cheveux', 'Baume Ongles & Cuticules', 'Soin Urée', 'coiffure/soin-capillaire/apres-shampooing', false],
    ['une crème mains et ongles', 'Crème Mains et Ongles', 'Crème Mains', 'soin-du-corps-et-visage/soin-des-mains/creme-pour-les-mains', true],
    ['des lingettes pour un parfum', 'Aqua Lingettes', 'Body Spray', 'soin-et-hygiene-bebe/parfum-pour-bebe', false],
    ['un patch pour un gel', 'Foot Patch', 'Gel Froid', 'soin-du-corps-et-visage/soin-des-pieds-et-jambes/soin-jambes-legeres', false],
    ['de l’eau micellaire pour un parfum', 'Lotion micellaire nettoyante', 'Eau de Cologne', 'parfum/parfum-pour-femme/eau-de-cologne-pour-femme', false],
    ['un sérum liftant pour des boutons', 'Sérum Liftant Fermeté', 'Sérum Niacinamide 10%', 'soin-du-corps-et-visage/soin-acne-et-imperfection/soin-anti-imperfections', false],
    ['un sérum liftant pour des taches', 'Sérum Liftant Fermeté', 'Sérum anti-taches', 'soin-du-corps-et-visage/soin-acne-et-imperfection/soin-anti-taches', true],
    ['un châtain pour un blond', 'Coloration 4.0 Châtain', 'Coloration Blond Foncé', 'coiffure/coloration-capillaire/coloration-capillaire-d-oxydation', false],
    ['un blond pour un 10.32', 'Coloration Blond Clair', 'Coloration 10.32', 'coiffure/coloration-capillaire/coloration-capillaire-d-oxydation', true],
    ['une poudre pour un spray fixateur', 'Poudrier', 'Matte Setting Spray', 'maquillage/fond-de-teint-et-poudre/fixateur-de-maquillage', false],
    ['une poudre à préparer', 'Poudre Végétale Capillaire Amla', 'Masque réparateur', 'coiffure/soin-capillaire/masque-capillaire', false],
    ['une crème coiffante pour des pellicules', 'Texture Crème Coiffante', 'Hair Lotion Antipelliculaire', 'coiffure/soin-capillaire/soin-tous-types-cheveux', false],
    ['une poudre blanchissante pour des gencives', 'Poudre Blancheur', 'Soin Gencives', 'hygiene-dentaire/dentifrice-adulte', false],
    ['un masque en poudre', 'Masque Capillaire Anti-chute Poudre', 'Masque anti-chute', 'coiffure/soin-capillaire/masque-capillaire', false],
    ['du bicarbonate pour un dentifrice', 'Bicarbonate de Sodium', 'Integral 8 Bicarbonate', 'hygiene-dentaire/dentifrice-adulte', false],
    ['de l’argile pour un masque prêt', 'Argile verte surfine', "Masque à l'argile verte", 'soin-du-corps-et-visage/masque-et-gommage/masque-creme-gel', false],
    ['de l’argile pour de l’argile', 'Argile blanche surfine', 'Argile verte concassée', 'soin-du-corps-et-visage/argile-et-ghassoul', true],
    ['un décolleur de lentes pour un après-shampooing', 'Soin Démêlant Décolleur de Lentes', 'Après-shampoing Jojoba', 'coiffure/soin-capillaire/apres-shampooing', false],
    ['un complément à avaler', 'Gélules Cheveux et Ongles', 'Soin fortifiant', 'coiffure/soin-capillaire/soin-anti-chute', false],
    ['un correcteur de couleur à mélanger', 'Coloration 0.1 Cendré', 'Coloration Cool', 'coiffure/coloration-capillaire/coloration-capillaire-d-oxydation', false],
    ['un sérum à cils parmi les soins des cils', 'Whoop Lash', 'Booster Sourcils', 'soin-du-corps-et-visage/soin-des-yeux/soin-des-cils-et-sourcils', true],
    ['un contour des yeux pour « yeux et cils »', 'Contour des Yeux Lissant', 'Contour Yeux & Booster Cils', 'soin-du-corps-et-visage/soin-des-yeux/soin-contour-des-yeux', true],
    ['un contour des yeux pour un sérum à cils', 'Contour des Yeux Lissant', 'Sérum Cils au Ricin', 'soin-du-corps-et-visage/soin-des-yeux/soin-contour-des-yeux', false],
  ])('%s', (_, name, mine, category, fair) => {
    expect(isFairSwap({ name, category: null }, { name: mine, category })).toBe(fair)
  })
  it('deux produits vendus ensemble, un coffret, un nom qui répète la marque', () => {
    expect(isForSomethingElse('Crème Désincrustante + Gel Moussant', 'Crème de douche')).toBe(true)
    expect(isForSomethingElse('Trousse 3 Crèmes Mains', 'Crème mains')).toBe(true)
    const p = { ean: '3', imageUrl: 'https://x/y.jpg', score: 18, scoreLabel: null, scoreTone: null, countTotal: 9, ingredientsText: 'Aqua', countOrange: 0, countRouge: 0 }
    expect(isShowable({ ...p, brand: 'SheaMoisture', name: 'Shea Moisture' })).toBe(false)
    expect(isShowable({ ...p, brand: 'SheaMoisture', name: 'Shea Butter Lotion' })).toBe(true)
  })
  it('un indice écrit sans « SPF » compte : protège & bronze 50', () => {
    const oil = { name: 'Huile Protège & Bronze 50', category: 'produit-solaire/huile-de-bronzage', ingredientsText: 'Octocrylene, Homosalate, Parfum' }
    expect(isSameUseHere({ name: 'Lait Solaire SPF 30', category: null, ingredientsText: 'Aqua, Octocrylene' }, oil)).toBe(false)
  })
  it('une pommade n’est pas un lavant, même dans le rayon intime', () => {
    const balm = { name: 'Pommade protectrice', category: 'hygiene-du-corps/hygiene-intime/toilette-intime' }
    expect(saysSameUseHere('Gel Lavant Intime', balm)).toBe(false)
    expect(saysSameUseHere('Pommade Intime Apaisante', balm)).toBe(true)
    // Ni à la place d'un lait pour le corps.
    expect(saysSameUseHere('Pommade au Calendula', { name: 'Lotion corporelle', category: 'soin-du-corps-et-visage/creme-hydratante/hydratant-corps' })).toBe(false)
  })
  it('un produit pour les pieds se remplace par un produit qui dit les pieds', () => {
    const feet = { name: 'Spray pieds anti-odeurs', category: 'soin-du-corps-et-visage/soin-des-pieds-et-jambes/deodorant-pour-les-pieds' }
    expect(saysSameUseHere('Anti-chafe Whole Body Deo', feet)).toBe(false)
    expect(saysSameUseHere('Déo Pieds 3 en 1', feet)).toBe(true)
  })
})

describe('ce que dit son nom', () => {
  it('une crème à l’huile est une crème, une huile au karité une huile', () => {
    expect(kindOf("Crème Nourrissante à l'Huile d'Avocat")).toBe('creme')
    expect(kindOf('Argan Oil Cream')).toBe('creme')
    expect(kindOf('Huile Corps au Beurre de Karité')).toBe('huile')
    expect(kindOf("Blooming Belly - À l'Huile d'Argan")).toBeNull()
    expect(kindOf("Savon à l'Huile d'Olive")).toBe('nettoyant')
  })
  it.each([
    ['Déodorant tonique 24h stick', 'soin-du-corps-et-visage/nettoyant-visage/tonique-visage', 'hygiene-du-corps/deodorant/deodorant-stick'],
    ['Après-shampoing Volume', 'coiffure/shampooing/shampooing-classique', 'coiffure/soin-capillaire/apres-shampooing'],
    ['Crème Anti-taches Zones Sensibles & Intimes', 'soin-du-corps-et-visage/soin-acne-et-imperfection/soin-anti-taches', null],
    ['Gel Lavant Intime', 'soin-du-corps-et-visage/creme-hydratante/creme-visage', 'hygiene-du-corps/hygiene-intime/toilette-intime'],
    ['Crème Dépigmentant Visage - Mains', 'soin-du-corps-et-visage/soin-acne-et-imperfection/soin-anti-taches', null],
    ['Gommage pour le corps', 'soin-du-corps-et-visage/creme-hydratante/huile-hydratante-corps', 'soin-du-corps-et-visage/masque-et-gommage/gommage-corps'],
    ['Tonique de Mise en Plis', 'soin-du-corps-et-visage/soin-pour-homme/gel-et-laque-homme', 'coiffure/produits-coiffants/gel-coiffant'],
    ['Eau Coiffante Fixation Flexible', 'coiffure/soin-capillaire/soin-anti-frisottis', 'coiffure/produits-coiffants/gel-coiffant'],
    ['Shampoing Sec Invisible', 'coiffure/soin-capillaire/soin-tous-types-cheveux', 'coiffure/shampooing/shampooing-sec'],
    ['Crème Coiffante Boucles', 'coiffure/soin-capillaire/soin-cheveux-boucles', null],
    ['Shampoo and Conditioner Duo', 'coiffure/shampooing/shampooing-classique', null],
  ])('%s', (name, category, shelf) => {
    expect(secondShelf({ name, category })).toBe(shelf)
  })
  it('un solaire à la place d’une crème SPF, des bandes à la place d’une crème : on le dit', () => {
    expect(sayWhatItIs({ name: 'Lait Solaire SPF 30' }, { name: 'Lait corps vitamine C SPF 30', category: 'soin-du-corps-et-visage/creme-hydratante/hydratant-corps' })).toBe('un solaire')
    expect(sayWhatItIs({ name: 'Lait Solaire SPF 30' }, { name: 'Crème Solaire SPF 30', category: SUN })).toBeUndefined()
    expect(sayWhatItIs({ name: 'Lait Solaire SPF 50' }, { name: 'Ultra Stick SPF 50', category: SUN })).toBeUndefined()
    expect(sayWhatItIs({ name: 'Lait Solaire SPF 50' }, { name: 'Fluide hydratant SPF 50', category: SUN })).toBe('un solaire')
    expect(sayWhatItIs({ name: 'Bandes de Cire Froide' }, { name: 'Crème Dépilatoire', category: 'rasage-et-epilation/epilation-et-cire/creme-depilatoire-corps' })).toBe('des bandes de cire')
  })
})

describe('le nom affiché', () => {
  it('une insulte haineuse laisse place à ce que c’est ; un nom cru s’affiche, mais ne se propose pas', () => {
    expect(shownName({ name: 'Heil dentifrice', category: 'hygiene-dentaire/dentifrice-adulte' })).toBe('Soin des dents')
    expect(shownName({ name: 'Basic Bitch', category: 'maquillage/maquillage-a-levres/rouge-a-levres' })).toBe('Basic Bitch')
    expect(isCrude('Basic Bitch')).toBe(true)
    expect(isCrude('Crème Nivea')).toBe(false)
  })
})

describe('douze produits lus d’un coup', () => {
  const list = (from: number, n: number) => Array.from({ length: n }, (_, i) => `Mot${from + i}`).join(', ')
  it('le même résultat qu’un par un, et un paquet trop lourd se relit en deux', async () => {
    const texts = [list(0, 30), list(20, 30), list(200, 40)]
    const many = await readManyProducts(texts.map((ingredientsText) => ({ ean: null, ingredientsText, category: BALL })))
    for (const [i, text] of texts.entries()) {
      const one = await matchIngredients(text)
      expect(many[i].read.ok).toBe(true)
      expect(many[i].read.list).toEqual(one.list)
      expect(many[i].read.items).toEqual(one.items)
    }
  })
  it('une analyse déjà faite sert telle quelle, avec la note et le rayon du catalogue', async () => {
    const [r] = await readManyProducts([{ ean: '1111111111111', ingredientsText: 'Aqua', score: 16.478, category: BALL }])
    expect(r.read.sheet).toMatchObject({ note: 16.48, catalogCategory: BALL, categories: [BALL] })
    expect(r.read.list).toHaveLength(1)
  })
  it('personne ne disparaît, même quand plus de deux cents listes sont passées', async () => {
    const all = Array.from({ length: 210 }, (_, i) => ({ ean: null, ingredientsText: `Seul${i}, Autre${i}`, category: BALL }))
    for (let i = 0; i < all.length; i += 12) expect((await readManyProducts(all.slice(i, i + 12))).every((r) => r.read.ok)).toBe(true)
    const again = await readManyProducts([...all.slice(190, 200), ...all.slice(0, 12)])
    expect(again.every((r) => r.read.ok)).toBe(true)
  })
})

it('les marques qu’on trouve ici, les petites comprises', () => {
  for (const b of ['Born to Bio', 'Le Petit Olivier', 'Respire']) expect(isKnownBrand(b)).toBe(true)
})
