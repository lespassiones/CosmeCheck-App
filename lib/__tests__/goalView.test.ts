/** La carte et l'écran « Pour toi » : ce qui est fermé, compté, et déjà à elle. */
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() }))
jest.mock('@/lib/supabase/client', () => ({ db: jest.fn(), supabase: {} }))

import type { GoalScreenView } from '@/lib/goals/contract'
import type { GoalPicks } from '@/lib/goals/find'
import { mineFrom, type MyGoalProduct } from '@/lib/goals/mine'
import { aisleSaid, shelfSaid } from '@/lib/catalog/shelfSaid'
import { useOf } from '@/lib/goals/uses'
import { readNeeds, type GoalNeeds } from '@/lib/goals/needs'
import type { GoalPick } from '@/lib/goals/pick'
import { chooseCard, givenEans, goalCard, goalHonest, goalScreen, goalWants, skinOf, type GoalFacts } from '@/lib/goals/view'

const prefs = (skin: object, more: object = {}) => ({ data_consent: { granted: true }, skin, ...more })
const needsFor = (skin: object): GoalNeeds => readNeeds(prefs(skin))!
const A = 'attenuer_boutons'
const B = 'reduire_taches'
const H = 'cheveux_brillants'
const ean = (n: number) => `350000000000${n}`
const pick = (n: number, ticks: GoalPick['ticks'], more: Partial<GoalPick> = {}): GoalPick => ({
  ean: ean(n), brand: `Marque${n}`, name: `Nom secret ${n}`, imageUrl: 'photo', note: 16, score: 80 + n, kind: 'Crème', use: 'creme', ticks, ingredientsText: 'Aqua', ...more,
})
const found = (more: Partial<GoalPicks> = {}): GoalPicks => ({
  needs: needsFor({ goals: [A, B, H], otherGoalsFace: 'faire pousser mes cils' }),
  groups: [
    { use: 'creme', needs: [A, B], picks: [pick(1, { [A]: 1 }), pick(2, { [A]: 2, [B]: 1 })] },
    { use: 'cheveux', needs: [H], picks: [pick(3, { [H]: 2 }, { use: 'cheveux', kind: 'Huile' })] },
  ],
  start: [ean(2), ean(3)],
  flagged: [{ ...pick(8, { [A]: 1, [B]: 1 }, { score: 84 }), why: 'Contient du parfum, que tu veux éviter' }],
  looked: 472,
  avoided: 312,
  partial: false,
  ...more,
})
const facts = (more: Partial<GoalFacts> = {}): GoalFacts => ({
  found: found(), premium: false, mine: [], given: new Set(), skin: 'ta peau mixte', avoided: ['parfum'], aiSaysNo: false, ...more,
})
const mine = (more: Partial<MyGoalProduct> = {}): MyGoalProduct => ({
  use: 'creme', analysisId: 'a', ean: null, brand: null, name: 'La mienne', fallbackImage: null, score: 41, note: 8, levels: {}, avoided: false, ...more,
})
const view = (f: GoalFacts): GoalScreenView => {
  const s = goalScreen(f)
  if (s.kind !== 'ready') throw new Error(s.kind)
  return s.view
}
const card = (f: GoalFacts) => {
  const c = goalCard(f)
  if (c.kind === 'none' || c.kind === 'waiting') throw new Error(c.kind)
  return c
}
const tilesOf = (v: GoalScreenView) => v.groups.flatMap((g) => g.picks)

describe('en gratuit', () => {
  it('aucun nom fermé, ni sur l écran ni sur la carte', () => {
    for (const s of [JSON.stringify(view(facts())), JSON.stringify(goalCard(facts()))]) {
      for (const n of [1, 2, 3]) {
        expect(s).not.toContain(`Nom secret ${n}`)
        expect(s).not.toContain(`Marque${n}`)
      }
    }
  })
  it('le même nombre partout', () => {
    const v = view(facts())
    expect(v.count).toBe(3)
    expect(v.offer).toEqual({ button: 'Voir mes 3\u00a0produits', count: 3, best: 83, others: false })
    expect(tilesOf(v).filter((t) => t.closed)).toHaveLength(3)
    expect(card(facts()).tiles).toHaveLength(3)
    expect(card(facts()).title).toEqual(v.title)
    expect(v.title.text).toBe('On a trouvé 3\u00a0produits pour 3 de tes 4\u00a0objectifs')
  })
  it('la carte montre d abord ceux par lesquels commencer', () => {
    expect(card(facts()).tiles.map((t) => t.ean)).toEqual([ean(2), ean(3), ean(1)])
  })
  it('déjà ouvert, ou déjà à elle : net, et pas revendu', () => {
    const given = view(facts({ given: new Set([ean(2)]) }))
    expect(given.offer).toEqual({ button: 'Voir les 2\u00a0autres', count: 2, best: 83, others: true })
    expect(tilesOf(given).find((t) => t.ean === ean(2))).toMatchObject({ closed: false, name: 'Nom secret 2', owned: false, product: { ean: ean(2), score: 16 } })
    const hers = view(facts({ mine: [mine({ ean: ean(2) })] }))
    expect(hers.groups[0].picks[0]).toMatchObject({ ean: ean(2), owned: true, closed: false })
    expect(hers.groups[0].mine).toBeNull()
  })
})

it('Premium : les mêmes codes, dans le même ordre, tous nets, rien à vendre', () => {
  const free = view(facts())
  const paid = view(facts({ premium: true }))
  expect(tilesOf(paid).map((t) => t.ean)).toEqual(tilesOf(free).map((t) => t.ean))
  expect(tilesOf(paid).every((t) => t.name && t.brand && t.product)).toBe(true)
  expect(paid.offer).toBeNull()
  expect(card(facts({ premium: true })).button).toBe('Les comparer')
})

describe('l écran', () => {
  it('« Le tien » : le moins bien noté du même usage', () => {
    const v = view(facts({ mine: [mine({ score: 60, name: 'x' }), mine({ score: 41 }), mine({ use: 'corps', score: 10 })] }))
    expect(v.groups[0].mine).toMatchObject({ name: 'La mienne', score: 41 })
    expect(v.groups[0].mine).not.toHaveProperty('use')
    expect(v.groups[1].mine).toBeNull()
  })
  it('signalé à 84 : en clair, avec sa raison, sans score', () => {
    expect(view(facts()).flagged?.items[0]).toMatchObject({ name: 'Nom secret 8', score: null, said: 'Coche 2 de tes 4\u00a0objectifs', why: 'Contient du parfum, que tu veux éviter' })
    const low = found({ flagged: [{ ...pick(8, { [A]: 1, [B]: 1 }, { score: 62 }), why: 'x' }] })
    expect(view(facts({ found: low })).flagged?.items[0].score).toBe(62)
  })
  it('ses souhaits : chacun, coché ou non', () => {
    const needs = needsFor({ goals: [A, 'reduire_chute', 'simplifier_routine', 'decouvrir_clean'], otherGoalsFace: 'faire pousser mes cils' })
    expect(goalWants(needs, found({ needs })).items.map((i) => [i.label, i.ticked])).toEqual([
      ['Moins de boutons', true], ['Moins de chute', false], ['Faire pousser mes cils', false], ['Une routine simple', true], ['Des produits bien notés', true],
    ])
    expect(goalWants(needs, null).items.every((i) => !i.ticked)).toBe(true)
  })
  it('rien trouvé : vide, et on dit tout ce qu on n a pas trouvé', () => {
    const none = facts({ found: found({ groups: [], start: [], flagged: [] }) })
    expect(goalCard(none)).toEqual({ kind: 'none' })
    const s = goalScreen(none)
    expect(s.kind).toBe('empty')
    expect(s.kind === 'empty' && s.honest?.lines).toHaveLength(4)
    expect(goalHonest(needsFor({ goals: [A] }), found({ needs: needsFor({ goals: [A] }) }))).toBeNull()
  })
  it('devinés : le mot « objectif » n est nulle part', () => {
    const needs = needsFor({ concerns: ['acne', 'taches'] })
    const [a, b] = needs.list.map((n) => n.key)
    const g = found({ needs, groups: [{ use: 'creme', needs: [a, b], picks: [pick(1, { [a]: 1 }), pick(2, { [a]: 1, [b]: 1 })] }], start: [ean(2)], flagged: [{ ...pick(8, { [a]: 1, [b]: 1 }), why: 'x' }] })
    expect(view(facts({ found: g })).title.text).toBe('On a trouvé 2\u00a0produits pour tes boutons et tes taches')
    expect(JSON.stringify([goalScreen(facts({ found: g })), goalCard(facts({ found: g }))])).not.toMatch(/objectif/i)
  })
})

describe('sa routine coche déjà tout', () => {
  const needs = needsFor({ goals: [A, H] })
  const f = (more: Partial<GoalFacts> = {}) =>
    facts({ found: found({ needs }), mine: [mine({ score: 88, levels: { [A]: 1 } }), mine({ use: 'cheveux', score: 75, levels: { [H]: 2 } })], ...more })
  it('la carte le dit, sans rien vendre', () => {
    expect(goalCard(f())).toMatchObject({ kind: 'covered', tiles: [], title: { text: 'Ta routine coche déjà tes 2\u00a0objectifs' } })
  })
  it('pas si l IA dit le contraire, ni sous 70, ni avec ce qu elle évite, ni s il reste un souhait', () => {
    expect(goalCard(f({ aiSaysNo: true })).kind).toBe('found')
    expect(goalCard(f({ mine: [mine({ score: 69, levels: { [A]: 1, [H]: 1 } })] })).kind).toBe('found')
    expect(goalCard(f({ mine: [mine({ score: 90, avoided: true, levels: { [A]: 1, [H]: 1 } })] })).kind).toBe('found')
    for (const goals of [[A, H, 'reduire_chute'], [A, H, 'simplifier_routine'], [A, H, 'decouvrir_clean'], [A, B, H]]) {
      expect(goalCard(f({ found: found({ needs: needsFor({ goals }) }) })).kind).toBe('found')
    }
  })
})

it('rien de donné : choisir', () => {
  expect(chooseCard()).toMatchObject({ kind: 'choose', button: 'Choisir mes objectifs', tiles: [] })
})

it('ce qu elle a déjà vu en entier : dans l appli, ou dans le parcours', () => {
  expect([...givenEans({ replacement_given: { x: '12345678', y: 3 }, onboarding: { better: { ean: ean(1) } } })]).toEqual(['0000012345678', ean(1)])
  expect(givenEans(null).size).toBe(0)
})

it('sa peau : celle du corps si elle ne cherche que pour lui, aucune pour les cheveux', () => {
  const p = prefs({ skinTypeFace: 'mixte', skinTypeBody: 'seche' })
  expect(skinOf(p, needsFor({ goals: [A, 'adoucir_corps'] }).list)).toBe('ta peau mixte')
  expect(skinOf(p, needsFor({ goals: ['adoucir_corps', H] }).list)).toBe('la peau sèche de ton corps')
  expect(skinOf(p, needsFor({ goals: [H] }).list)).toBeNull()
})

describe('ce qu elle a déjà', () => {
  const item = (position: number, slug: string, tags: string[] = []) => ({ position, input: slug.toUpperCase(), slug, name: slug.toUpperCase(), colorRating: 'Vert', tags, matchKind: 'exact' })
  const analysis = (more: object = {}) => ({
    id: 'a1', name: 'Crème visage', product_label: null, brand: ' Nivea ', score: 15, ean: ean(1), category_precise: null,
    result_json: {
      imageUrl: 'dedans', score: 15, label: '', counts: { vert: 3, jaune: 0, orange: 0, rouge: 0, total: 3 },
      items: [item(1, 'aqua'), item(2, 'glycerin'), item(3, 'parfum', ['parfum-synthese'])],
    },
    ...more,
  })
  const p = prefs({ goals: ['hydrater_profondeur'] }, { restrictions: { families: ['parfum-synthese', 'allergene-parfumant'], ingredients: [] } })
  const { list } = readNeeds(p)!
  it('son usage, ses coches, et ce qu elle évite', () => {
    const [m] = mineFrom(p, [analysis()] as never, list)
    expect(m).toMatchObject({ use: 'creme', analysisId: 'a1', brand: 'Nivea', fallbackImage: 'dedans', avoided: true, levels: { hydrater_profondeur: 2 } })
    expect(typeof m.score).toBe('number')
  })
  it('un déodorant n est jamais comparé à des crèmes (le Rexona du compte Inès, 01/01/2027)', () => {
    const shelf = 'hygiene-du-corps/deodorant/deodorant-bille'
    const { result_json } = analysis()
    const rexona = (json: object) => analysis({ name: 'Motionsense biorythm dry & fresh', brand: 'Rexona', ean: '0000050097128', score: 3.02, result_json: { ...result_json, ...json } })
    expect(mineFrom(p, [rexona({ category: shelf, catalogCategory: shelf })] as never, list)).toEqual([])
    expect(mineFrom(p, [rexona({ productType: 'Déodorant bille' })] as never, list)).toEqual([])
    expect(mineFrom(p, [rexona({})] as never, list)).toEqual([])
  })
  it('chaque usage ne reçoit que son rayon, sa zone et son geste', () => {
    const SKIN = 'soin-du-corps-et-visage'
    const at = (name: string, shelf: string | null = null) => useOf({ name, shelf: aisleSaid(shelfSaid({ catalog: shelf, json: null, precise: null, name }), name) })
    const good: [string, string | null, string][] = [
      ['Naturally Good Camomille Bio', `${SKIN}/creme-hydratante/creme-visage`, 'creme'],
      ['Skin food soin nourrissant', `${SKIN}/soin-du-visage/creme-hydratante`, 'creme'],
      ['Sérum Éclat', `${SKIN}/soin-anti-age/serum-visage-jour-anti-age`, 'cible'],
      ['Tolérance Repair Crème Apaisante', `${SKIN}/soin-acne-et-imperfection/soin-anti-imperfections`, 'cible'],
      ['Intensif Lait Corps', `${SKIN}/creme-hydratante/hydratant-corps`, 'corps'],
      ['Elseve Shampoing Purifiant', 'coiffure/shampooing/shampooing-classique', 'shampooing'],
      ['Masque Karité', 'coiffure/soin-capillaire/masque-capillaire', 'cheveux'],
      ['Fluide SPF 50', 'produit-solaire/creme-solaire', 'soleil'],
      ['Crème visage', null, 'creme'],
      ['Shampooing doux', 'gel', 'shampooing'],
    ]
    for (const [name, shelf, use] of good) expect([name, at(name, shelf)]).toEqual([name, use])
    const none: [string, string | null][] = [
      ['Effaclar H Crème Lavante', `${SKIN}/creme-hydratante/creme-visage`],
      ['Crème contour des yeux', `${SKIN}/creme-hydratante/creme-visage`],
      ['Crème pour les mains', null],
      ['Cicaplast', `${SKIN}/soin-des-levres/baume-a-levres`],
      ['Masque visage', `${SKIN}/masque-et-gommage/masque-creme-gel`],
      ['DERMA SKIN CLEAR', 'coiffure/shampooing/shampooing-classique'],
      ['Batiste', 'coiffure/shampooing/shampooing-sec'],
      ['Shampooing tout doux', 'soin-et-hygiene-bebe/shampooing-et-savon-bebe/shampooing-bebe'],
      ['Lait après-soleil', 'produit-solaire/apres-soleil'],
      ['Autobronzant visage', 'produit-solaire/autobronzant'],
      ['Gel douche', 'hygiene-du-corps/produit-de-bain/gel-douche'],
      ['Eau de Cologne Lavande', 'parfum/parfum-pour-femme/eau-de-cologne-pour-femme'],
      ['BB crème visage', null],
      ['Nom qui ne dit rien', null],
    ]
    for (const [name, shelf] of none) expect([name, at(name, shelf)]).toEqual([name, null])
  })
  it('déjà vérifié ailleurs : ce score là ; illisible ou sans usage : rien', () => {
    expect(mineFrom(p, [analysis()] as never, list, new Map([[ean(1), 33]]))[0].score).toBe(33)
    expect(mineFrom(p, [analysis({ result_json: null }), analysis({ name: 'Gel douche' })] as never, list)).toEqual([])
  })
})

describe('les crochets', () => {
  const src = (f: string) => require('fs').readFileSync(require('path').join(__dirname, '../..', f), 'utf8') as string
  it('les réponses de la recherche sont celles du serveur, et la clé ne les écrit pas', () => {
    const s = src('hooks/useGoalPicks.ts')
    expect(s).toContain('useAnswers()')
    expect(s).toMatch(/queryKey: \[GOAL_PICKS_KEY, userId, VERSION, searching \? answersHash\(answers\) : 0\]/)
    expect(s).toContain('removeQueries({ queryKey: [GOAL_PICKS_KEY] })')
  })
  it('l accueil ne télécharge pas sa routine', () => {
    expect(src('hooks/useGoalCard.ts')).toMatch(/queryKey: \['routine', [^\]]+\], enabled: false/)
    expect(src('hooks/useGoalCard.ts')).not.toContain('useRoutine()')
  })
})
