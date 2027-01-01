/**
 * Le choix : ce qui ne passe jamais, ce qui est signalé, par lesquels commencer, et un seul
 * score par produit. Vrais produits du catalogue, avec et sans analyse (`goalScores.json`).
 */
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() }))
jest.mock('@/lib/supabase/client', () => ({ db: jest.fn(), supabase: { rpc: jest.fn() } }))
jest.mock('../../supabase/functions/_shared/aiClient', () => ({}))

import * as fs from 'fs'
import * as path from 'path'

import { asSheet, catalogSource, type Candidate, type GoalSource } from '@/lib/goals/candidates'
import { allPicks, searchGoals, startPicks, withKnownScores, type GoalPicks } from '@/lib/goals/find'
import type { Need } from '@/lib/goals/needs'
import { newPace } from '@/lib/goals/pace'
import { isEnglish, isForHer, judgeUse, pickFlagged, smallestSet, type FlaggedPick, type GoalPick, type Judgement } from '@/lib/goals/pick'
import { levelOf, needLevel } from '@/lib/goals/proof'
import { aislesOf, type Use } from '@/lib/goals/uses'
import { readInciList } from '@/lib/inci/list'
import { parseInciList } from '@/lib/inci/parser'
import { INFERRED } from '@/lib/offer/profileDraft'
import { readFromMatches } from '@/lib/onboarding/productLookup'
import { db, supabase } from '@/lib/supabase/client'

import { motsDuProfil, profilPourIA } from '../../supabase/functions/_shared/accordSante'
import { habiller } from '../../supabase/functions/personal-insights/lib'
import { resolveProductContext } from '../../supabase/functions/personal-insights/productContext'
import { detectForcedAgainst, relevanceVerdictForContext } from '../../supabase/functions/personal-insights/relevance'
import { calculer, deduitesPour, noteDe, trouver, type Deduite, type ScoreItem } from '../../supabase/functions/personal-insights/score'
import { readSkinProfile, readUserRestrictions } from '../../supabase/functions/synthesis/lib'

const load = (name: string) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8'))
type Real = Candidate & { analyse: { type: string | null; items: unknown[][] } | null }
const { produits, reconnus }: { produits: Real[]; reconnus: Record<string, { name: string; tags?: string[] }> } = load('goalScores.json')
const familles = load('scoreUnique.json').familles

const itemsOf = (p: Real) =>
  (p.analyse?.items ?? []).map(([position, input, slug, name, colorRating, tags, matchKind]) => ({ position, input, slug, name, colorRating, tags, matchKind })) as never[]
const packaging = (text: string) => {
  const all = parseInciList(text)
  return readFromMatches(all, readInciList(text), all.map((t, i) => ({ ...reconnus[t.normalized], position_idx: i })) as never)
}
const sheetsAsked: string[][] = []
const source: GoalSource = {
  shelf: async (shelf) => produits.filter((p) => p.category === shelf),
  read: async (texts) => texts.map(packaging),
  sheets: async (ps) => {
    sheetsAsked.push(ps.map((p) => p.ean))
    return new Map((ps as Real[]).filter((p) => p.analyse).map((p) => [p.ean, asSheet(p, itemsOf(p), p.analyse!.type)]))
  },
  familyNames: async (families) => Object.values(reconnus).filter((r) => r.tags?.some((t) => families.includes(t))).map((r) => r.name),
}

const prefs = (skin: object, families: string[] = [], inferred: Deduite[] = []) => ({
  data_consent: { granted: true, at: '', version: 4 },
  skin,
  restrictions: { families, ingredients: [] },
  ...(inferred.length > 0 ? { [INFERRED]: inferred } : {}),
})
const FACE = ['attenuer_boutons', 'reduire_taches', 'hydrater_profondeur']
const PARFUM = ['parfum-synthese', 'allergene-parfumant']
const PROFILS: Record<string, Record<string, unknown>> = {
  'mixte, évite le parfum et l alcool': prefs({ goals: [...FACE, 'cheveux_brillants'], skinTypeFace: 'mixte', concerns: ['acne', 'taches'] }, [...PARFUM, 'alcool']),
  'sèche, rides et soleil': prefs({ goals: ['reduire_rides', 'reduire_taches', 'proteger_soleil'], skinTypeFace: 'seche', concerns: ['rides'] }, PARFUM),
  'grasse, n évite rien': prefs({ goals: FACE, skinTypeFace: 'grasse', concerns: ['acne'] }),
  'sensible, et ce que le serveur en déduit': prefs({ goals: ['calmer_rougeurs', 'hydrater_profondeur', 'proteger_soleil'], skinTypeFace: 'sensible', concerns: ['rougeurs', 'sensibilite'] }, [], [
    { slug: 'alcool', label: 'Alcool', reason: 'peau sensible' },
    { slug: 'parfum-synthese', label: 'Parfum', reason: 'rougeurs' },
  ]),
}
const find = async (p: object): Promise<GoalPicks> => (await searchGoals(p, source)) as GoalPicks

/** La fiche, refaite comme `personal-insights/index.ts`. */
function fiche(p: Real, profile: Record<string, unknown>, items: ScoreItem[]): number {
  const note = noteDe(items, p.score) ?? 0
  const ctx = resolveProductContext({ catalogCategory: p.category, categories: [p.category, p.category], productType: p.analyse?.type ?? null, categoryPrecise: null, productName: p.name ?? '', items })
  const skin = readSkinProfile(profilPourIA(profile))
  const verdict = relevanceVerdictForContext(ctx, skin, readSkinProfile(profile))
  const deduites = deduitesPour((profile[INFERRED] ?? []) as Deduite[], ctx)
  const trouvees = trouver({ items, restrictions: readUserRestrictions(profile), mots: motsDuProfil(profile), deduites, families: familles })
  const contre = verdict.kind === 'personal' ? detectForcedAgainst(items, skin, ctx) : []
  const productOnly = verdict.kind !== 'personal'
  return habiller(calculer({ items, note, trouvees, contre, productOnly }), 'hydrate ta peau', { productOnly, orange: 0, red: 0, forcedAgainst: contre }).score
}

describe('un seul score par produit : celui de la fiche', () => {
  const seen = { avec: new Set<string>(), sans: new Set<string>() }
  for (const [nom, profile] of Object.entries(PROFILS)) {
    it(nom, async () => {
      const found = await find(profile)
      expect(allPicks(found).length).toBeGreaterThan(0)
      for (const pick of [...allPicks(found), ...found.flagged]) {
        const p = produits.find((x) => x.ean === pick.ean) as Real
        seen[p.analyse ? 'avec' : 'sans'].add(p.ean)
        const pack = packaging(p.ingredientsText ?? '')
        // Sans analyse : la sienne corrigera, ou non, les noms mal écrits. Le score est le même.
        const lists = p.analyse
          ? [asSheet(p, itemsOf(p), p.analyse.type).items]
          : [pack.items, pack.items.map((i) => pack.doubts.find((d) => d.position === i.position) ?? i)]
        for (const items of lists) expect([p.name, pick.score]).toEqual([p.name, fiche(p, profile, items)])
      }
    })
  }
  it('des produits avec analyse et sans, dont des « pas sûrs » relus dans leur fiche', () => {
    expect(seen.avec.size).toBeGreaterThan(3)
    expect(seen.sans.size).toBeGreaterThan(3)
    expect(sheetsAsked.flat().length).toBeGreaterThan(0)
  })
  it('fiches pas lues : les « pas sûrs » ne sont pas proposés, et on recherchera plus tôt', async () => {
    const whole = await find(PROFILS['sèche, rides et soleil'])
    const found = (await searchGoals(PROFILS['sèche, rides et soleil'], { ...source, sheets: async () => null })) as GoalPicks
    expect(found.partial).toBe(true)
    expect(allPicks(found).length).toBeLessThan(allPicks(whole).length)
  })
  it('déjà vérifié : le score de sa fiche, sous 70 il sort, et le début est recompté', async () => {
    const found = await find(PROFILS['grasse, n évite rien'])
    const [first] = startPicks(found)
    expect(withKnownScores(found, new Map())).toBe(found)
    expect(startPicks(withKnownScores(found, new Map([[first.ean, 71]])))[0].score).toBe(71)
    const less = withKnownScores(found, new Map([[first.ean, 40]]))
    expect(allPicks(less)).toHaveLength(allPicks(found).length - 1)
    expect(less.start).not.toContain(first.ean)
    expect(less.start.length).toBeGreaterThan(0)
  })
})

describe('ce qui ne passe jamais', () => {
  it('ce qu elle évite, moins de 70, deux fois la même marque', async () => {
    for (const profile of Object.values(PROFILS)) {
      const found = await find(profile)
      for (const g of found.groups) {
        expect(g.picks.every((p) => p.score >= 70)).toBe(true)
        expect(new Set(g.picks.map((p) => p.brand)).size).toBe(g.picks.length)
      }
    }
    const avoids = await find(PROFILS['mixte, évite le parfum et l alcool'])
    // La crème Vichy contient du parfum : proposée à qui ne l'évite pas, signalée aux autres.
    const vichy = '3337875916998'
    expect(allPicks(avoids).map((p) => p.ean)).not.toContain(vichy)
    expect(avoids.flagged.find((p) => p.ean === vichy)?.why).toBe('Contient du parfum, que tu veux éviter')
    expect(allPicks(await find(PROFILS['grasse, n évite rien'])).map((p) => p.ean)).toContain(vichy)
    expect(avoids.avoided).toBeGreaterThan(0)
  })

  const base = produits.find((p) => p.ean === '3401543262301') as Real
  const wanted = { needs: [need('a', 'visage', 'imperfections'), need('b', 'cheveux', 'nourrit')], skin: null }
  const passes = (name: string, use: Use = 'creme') =>
    isForHer(
      { ...base, name, category: use === 'cheveux' ? 'coiffure/soin-capillaire/soin-cheveux-secs-et-abimes' : base.category },
      use,
      use === 'cheveux' ? 'Soin cheveux' : use === 'cible' ? 'Soin visage' : 'Crème visage',
      wanted,
    )
  it('les vrais noms à écarter', () => {
    expect(passes('Retrinal Sérum Correcteur Avancé', 'cible')).toBe(false)
    expect(passes('Topialyse Baume Intensif Anti-récidive - 200 ml', 'cible')).toBe(false)
    expect(passes('Actikids. Ti Hair Food Soin cheveux', 'cheveux')).toBe(false)
    expect(passes('Soin cheveux Éclat Couleur', 'cheveux')).toBe(false)
    expect(passes('Soin cheveux nourrissant', 'cheveux')).toBe(true)
    expect(passes('Crème Prévention de la Kératose Actinique')).toBe(false)
    expect(passes('Crème visage enfant')).toBe(false)
  })
  it('« Babyskin » reste, et les tailles ne trompent personne', () => {
    expect(passes('Babyskin Crème visage - 40 ml')).toBe(true)
    expect(passes('Crème visage - 400 ml')).toBe(false)
    expect(passes('Crème visage - 10 ml')).toBe(false)
    expect(passes('Crème visage')).toBe(true)
    expect(passes('Soin visage - 5 ml', 'cible')).toBe(false)
  })
  it('un nom tout en anglais passe après', () => {
    expect(isEnglish('Targeted Dark Spot Night Care')).toBe(true)
    expect(isEnglish('Crème Night Repair')).toBe(false)
    expect(isEnglish('Vinergetic C+')).toBe(false)
  })
})

function need(key: string, zone: Need['zone'], look: Need['look'], more: Partial<Need> = {}): Need {
  return { key, zone, look, label: key, mine: [], ...more }
}
const pick = (ean: string, ticks: GoalPick['ticks'], more: Partial<GoalPick> = {}): GoalPick => ({
  ean, ticks, brand: 'Avène', name: ean, imageUrl: null, note: 16, score: 80, kind: 'Crème', use: 'creme', ingredientsText: null, ...more,
})

describe('signalés : il coche beaucoup, mais pas pour elle', () => {
  const wanted = { needs: [need('a', 'visage', 'age'), need('b', 'visage', 'eclat'), need('c', 'visage', 'hydrate')], skin: null }
  const judged = (ean: string, ticks: GoalPick['ticks'], clean: boolean, score: number, badPoints: string[], brand = 'Avène'): Judgement => ({
    p: { ...produits[0], ean, brand }, pick: pick(ean, ticks, { score, brand }), clean, badPoints,
  })
  const AVOID = 'Contient du parfum, que tu veux éviter'
  it('ce qu elle évite d abord, puis ceux sous 70, avec leur raison', () => {
    const { flagged, group } = judgeUse('creme', wanted, [
      judged('bas', { a: 1, b: 1, c: 1 }, true, 60, ['1 ingrédient noté orange : x']),
      judged('parfum', { a: 1, b: 1 }, false, 84, [AVOID]),
      judged('peu', { a: 1 }, false, 84, [AVOID]),
      judged('inconnu', { a: 1, b: 1 }, false, 84, [AVOID], 'Marque Inconnue'),
      judged('sans raison', { a: 1, b: 1 }, true, 60, []),
      judged('bon', { a: 1 }, true, 75, []),
    ])
    expect(flagged.map((f) => [f.ean, f.why])).toEqual([['parfum', AVOID], ['bas', '1 ingrédient noté orange : x']])
    expect(group?.picks.map((p) => p.ean)).toEqual(['bon'])
  })
  it('deux au plus, un de chaque usage d abord', () => {
    const f = (ean: string, why = AVOID): FlaggedPick => ({ ...pick(ean, {}), why })
    expect(pickFlagged([[f('a1'), f('a2')], [f('b1')]]).map((p) => p.ean)).toEqual(['a1', 'b1'])
    expect(pickFlagged([[f('a1', 'sous 70')], [f('b1'), f('b2')]]).map((p) => p.ean)).toEqual(['b1', 'b2'])
  })
})

describe('par lesquels commencer', () => {
  const needs = [need('a', 'visage', 'age'), need('b', 'visage', 'eclat'), need('c', 'cheveux', 'nourrit')]
  it('le plus petit nombre qui coche tout, zone par zone', () => {
    const groups = [
      { use: 'creme' as const, needs: ['a', 'b'], picks: [pick('1', { a: 2 }), pick('2', { b: 2 }), pick('3', { a: 1, b: 1 })] },
      { use: 'cheveux' as const, needs: ['c'], picks: [pick('4', { c: 1 }, { use: 'cheveux' })] },
    ]
    expect(smallestSet(groups, needs).map((p) => p.ean)).toEqual(['3', '4'])
  })
  it('ce qu aucun ne coche n empêche rien', () => {
    expect(smallestSet([{ use: 'creme', needs: ['a', 'b'], picks: [pick('1', { a: 1 })] }], needs).map((p) => p.ean)).toEqual(['1'])
    expect(smallestSet([], needs)).toEqual([])
  })
})

describe('les coches', () => {
  const list = (...slugs: string[]) => slugs.map((slug, i) => ({ position: i + 1, slug, name: slug.toUpperCase(), tags: [] }))
  const water = Array.from({ length: 12 }, (_, i) => `x-${i}`)
  const cream = { name: 'Crème visage', category: 'soin-du-corps-et-visage/creme-hydratante/creme-visage' }
  it('rien, un ingrédient, ou un des principaux', () => {
    expect(levelOf('hydrate', cream, list('aqua', 'x'))).toBe(0)
    expect(levelOf('hydrate', cream, list('aqua', ...water, 'sodium-hyaluronate', 'x'))).toBe(1)
    expect(levelOf('hydrate', cream, list('aqua', 'glycerin', ...water))).toBe(2)
  })
  it('fait pour ça, mais sans ingrédient connu : rien', () => {
    expect(levelOf('hydrate', { ...cream, name: 'Crème hydratante' }, list('aqua', 'x'))).toBe(0)
  })
  it('un souhait lu de deux façons cherche dans les deux rayons', () => {
    const both = need('cuir', 'cheveux', 'cuir', { also: 'pellicules' })
    const shelves = aislesOf('shampooing', [both]).map((a) => a.shelf)
    expect(shelves.some((s) => /antipelliculaire/.test(s))).toBe(true)
    expect(shelves.some((s) => /classique/.test(s))).toBe(true)
    const shampoo = { name: 'Shampooing antipelliculaire', category: 'coiffure/shampooing/shampooing-antipelliculaire' }
    expect(needLevel(both, shampoo, list('aqua', 'piroctone-olamine', ...water))).toBe(2)
  })
})

describe('la lecture du catalogue', () => {
  const rpc = supabase.rpc as unknown as jest.Mock
  const answer = async (_: string, { p_tokens }: { p_tokens: string[] }) => ({
    data: p_tokens.map((t, i) => ({ input_token: t, position_idx: i, slug: t.toLowerCase(), name: t, color_rating: 'Vert', tags: [], all_functions: [], match_kind: 'exact' })),
    error: null,
  })
  const text = (from: number, n: number) => Array.from({ length: n }, (_, i) => `INGREDIENT${from + i}`).join(', ')
  beforeEach(() => rpc.mockReset().mockImplementation(answer as never))

  it('chaque ingrédient n est demandé qu une fois', async () => {
    const [a, b] = await catalogSource.read([text(0, 30), text(0, 30)])
    expect(a?.items).toHaveLength(30)
    expect(b?.items).toHaveLength(30)
    expect(rpc.mock.calls.flatMap(([, { p_tokens }]) => p_tokens)).toHaveLength(30)
    rpc.mockClear()
    await catalogSource.read([text(0, 30)])
    expect(rpc).not.toHaveBeenCalled()
  })
  it('la mémoire pleine ne perd rien', async () => {
    // 30 déjà connus, puis 2 990 de plus : elle se vide, et les 30 premiers sont relus.
    const texts = [text(0, 30), ...Array.from({ length: 46 }, (_, i) => text(1000 + i * 65, 65))]
    const reads = await catalogSource.read(texts)
    expect(reads.every((r) => r?.ok)).toBe(true)
  })
  it('un morceau pas lu : on ne dit rien de ce produit', async () => {
    rpc.mockResolvedValue({ data: null, error: {} })
    expect(await catalogSource.read([text(90000, 5)])).toEqual([null])
  })
  it('les fiches : une seule demande, la note au centième, et `null` quand elle rate', async () => {
    const [p] = produits.filter((x) => x.analyse)
    const inn = jest.fn(async (): Promise<unknown> => ({ data: [{ ean: p.ean, items: itemsOf(p), productType: 'Crème' }], error: null }))
    const select = jest.fn(() => ({ in: inn }))
    ;(db as unknown as jest.Mock).mockReturnValue({ from: () => ({ select }) })
    const sheets = await catalogSource.sheets([{ ...p, score: 16.8123 }])
    expect(sheets?.get(p.ean)?.sheet).toEqual({ note: 16.81, categories: [p.category], catalogCategory: p.category, productType: 'Crème' })
    expect(inn).toHaveBeenCalledTimes(1)
    inn.mockResolvedValueOnce({ data: null, error: {} })
    expect(await catalogSource.sheets([p])).toBeNull()
  })
})

it('rend la main après 12 ms, pas avant', async () => {
  let t = 0
  const pace = newPace(() => t)
  t = 11
  expect(pace.due()).toBe(false)
  t = 12
  expect(pace.due()).toBe(true)
  await pace.rest()
  expect(pace.due()).toBe(false)
})
