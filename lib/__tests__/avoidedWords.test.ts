/**
 * « Je déteste l'odeur de coco » compte comme une case cochée : même baisse, même plafond,
 * même phrase, sur la fiche, la routine, l'accueil et les remplaçants. Seulement si la liste
 * en contient vraiment, et seulement avec l'accord.
 */
jest.mock('@/lib/supabase/client', () => ({ db: jest.fn(), supabase: {} }))

import { avoidsSomething, readAvoided } from '@/lib/analysis/refusedWords'
import type { AnalyseItem } from '@/lib/analysis/types'
import { avoidedNames, draftFromProfile } from '@/lib/offer/profileDraft'
import { readFromItems } from '@/lib/onboarding/productLookup'
import { knowsHer } from '@/lib/offer/person'
import { compatFor, containsAvoided } from '@/lib/onboarding/alternative'
import type { ScannedProduct } from '@/lib/onboarding/draft'
import { checkRestrictions } from '@/lib/restrictions/check'
import { avoidedSentence, groupRestrictionMatches } from '@/lib/restrictions/group'
import { detectConflicts } from '@/lib/routine/conflicts'

import { motsDuProfil } from '../../supabase/functions/_shared/accordSante'
import { motsTrouves } from '../../supabase/functions/_shared/motsEvites'

const OK = { granted: true, version: 4 }
const FAMILIES = [
  { slug: 'parfum-synthese', tagSlug: 'parfum-synthese', name: 'Parfum (synthèse)' },
  { slug: 'allergene-parfumant', tagSlug: 'allergene-parfumant', name: 'Allergènes parfumants' },
]
const list = (...names: string[]): AnalyseItem[] =>
  names.map((name, i) => ({
    position: i + 1,
    input: name,
    name,
    slug: name.toLowerCase().replace(/\W+/g, '-'),
    colorRating: 'Vert',
    tags: name === 'PARFUM' ? ['parfum-synthese'] : [],
    matchKind: 'exact',
  })) as AnalyseItem[]

const COCO = list('AQUA', 'GLYCERIN', 'COCOS NUCIFERA OIL', 'COCONUT ACID')
const SANS = list('AQUA', 'GLYCERIN', 'COCO-GLUCOSIDE', 'COCAMIDOPROPYL BETAINE')
const SOIN = { ean: '1', brand: 'Essai', name: 'Crème visage', score: 18, scoreLabel: 'Très bien', imageUrl: null, category: 'creme_visage' } as unknown as ScannedProduct

const prefsOf = (skin: Record<string, unknown>, more: Record<string, unknown> = {}) => ({
  skin: { skinTypeFace: 'seche', ...skin },
  restrictions: { families: [], ingredients: [] },
  data_consent: OK,
  ...more,
})
const DETESTE = prefsOf({ otherConcerns: "je déteste l'odeur de coco" })
const COCHEE = prefsOf({}, { restrictions: { families: [], ingredients: [{ slug: 'cocos-nucifera-oil', name: 'Cocos Nucifera Oil' }] } })

const scoreOf = (prefs: Record<string, unknown>, items: AnalyseItem[]) => compatFor(draftFromProfile(prefs, SOIN), SOIN, readFromItems(items))!
const sentence = (prefs: Record<string, unknown>, items: AnalyseItem[]) => {
  const r = readAvoided(prefs)
  const s = avoidedSentence(groupRestrictionMatches(checkRestrictions(items, r, FAMILIES), items), r.families)
  return s && s.before + s.strong + s.after
}

describe('la fiche', () => {
  it('la phrase, quand la liste en contient, une seule fois pour deux ingrédients', () => {
    expect(sentence(DETESTE, COCO)).toBe('Contient de la coco, que tu évites')
    expect(sentence(DETESTE, SANS)).toBeNull()
  })

  it('la même phrase pour une case cochée, et pour les deux ensemble', () => {
    const parfum = { families: ['parfum-synthese', 'allergene-parfumant'], ingredients: [] }
    const both = list('AQUA', 'PARFUM', 'COCOS NUCIFERA OIL')
    expect(sentence(prefsOf({}, { restrictions: parfum }), both)).toBe('Contient du parfum, que tu évites')
    expect(sentence({ ...DETESTE, restrictions: parfum }, both)).toBe('Contient du parfum et de la coco, que tu évites')
    expect(sentence(COCHEE, COCO)).toBe('Contient ce que tu évites : Cocos Nucifera Oil')
  })

  it('ne double pas une case déjà cochée', () => {
    const r = readAvoided(prefsOf({ allergiesFreeform: 'parfum' }, { restrictions: { families: ['parfum-synthese'], ingredients: [] } }))
    expect(checkRestrictions(list('AQUA', 'PARFUM'), r, FAMILIES)).toHaveLength(1)
  })
})

describe('le score', () => {
  it('même baisse qu’un ingrédient coché, et jamais un bon point', () => {
    const refused = scoreOf(DETESTE, COCO)
    expect(refused.score).toBe(scoreOf(COCHEE, COCO).score)
    expect(refused.score).toBe(scoreOf(prefsOf({}), COCO).score - 8)
    expect(refused.badPoints[0]).toMatch(/^Contient de la coco .*que tu veux éviter$/)
    const karite = prefsOf({ otherConcerns: 'je ne supporte pas le karité' })
    expect(scoreOf(karite, list('AQUA', 'BUTYROSPERMUM PARKII BUTTER')).goodPoints.join()).not.toContain('karité,')
  })

  it('rien ne bouge sans l’ingrédient, sans l’accord, ou quand elle aime ça', () => {
    expect(scoreOf(DETESTE, SANS).score).toBe(scoreOf(prefsOf({}), SANS).score)
    expect(scoreOf(DETESTE, SANS).goodPoints).toContain("Sans coco, comme tu l'as demandé")
    const refused = { ...DETESTE, data_consent: null }
    expect(scoreOf(refused, COCO).badPoints.join()).not.toContain('coco')
    for (const said of ["j'adore la coco", 'huile de coco, sans résultat', 'la coco calme mon cuir chevelu irrité', 'pas allergique à la coco'])
      expect(readAvoided(prefsOf({ otherConcerns: said })).words).toEqual([])
    expect(readAvoided(prefsOf({ otherConcerns: "la coco m'a irrité la peau" })).words).toHaveLength(1)
    expect(readAvoided(prefsOf({ allergiesFreeform: 'pas allergique au parfum' })).words).toEqual([])
  })
})

it('les remplaçants, la routine et l’accueil', () => {
  const draft = draftFromProfile(DETESTE, SOIN)
  expect(containsAvoided(readFromItems(COCO).matches, draft)).toBe(true)
  expect(containsAvoided(readFromItems(SANS).matches, draft)).toBe(false)
  expect(avoidedNames(draft)).toEqual(['coco'])

  const product = { analysisId: 'a', name: 'Crème', timeOfDay: 'both', frequency: 'daily', category: null, categoryPrecise: null, productType: null }
  const conflict = (items: AnalyseItem[]) =>
    detectConflicts([{ ...product, items }] as unknown as Parameters<typeof detectConflicts>[0], {}, readAvoided(DETESTE), FAMILIES)
      .filter((c) => c.ruleId === 'restricted-ingredient')
  expect(JSON.stringify(conflict(COCO))).toContain('Contient de la coco.')
  expect(conflict(SANS)).toEqual([])

  const onlyWords = { skin: { otherConcerns: "je déteste l'odeur de coco" }, data_consent: OK }
  expect(avoidsSomething(readAvoided(onlyWords))).toBe(true)
  expect(knowsHer(onlyWords)).toBe(true)
})

it('le serveur trouve exactement ce que l’appli trouve', () => {
  const profiles = [
    DETESTE,
    { ...DETESTE, data_consent: null },
    prefsOf({ allergiesFreeform: 'noix de coco' }),
    { ...prefsOf({ allergiesFreeform: 'noix de coco' }), data_consent: null },
    prefsOf({}, { onboarding: { otherTried: "l'huile de coco m'a irrité" } }),
    prefsOf({ otherGoalsFace: 'des produits sans glycérine' }),
  ]
  for (const prefs of profiles) {
    const app = checkRestrictions(COCO, readAvoided(prefs), FAMILIES)
    expect(motsTrouves(COCO, motsDuProfil(prefs)).sort((a, b) => a.position - b.position)).toEqual(app)
  }
  expect(motsTrouves(list('POLYGLYCERIN-3', 'THIOGLYCOLIC ACID', 'CETEARYL ALCOHOL'), motsDuProfil(prefsOf({ allergiesFreeform: 'glycérine, acide glycolique, alcool' })))).toEqual([])
})
