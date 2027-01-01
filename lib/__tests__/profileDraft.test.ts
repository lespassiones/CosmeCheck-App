/** Le calcul du parcours, refait pour un compte : mêmes réponses, même produit, même score. */
import type { AnalyseItem } from '@/lib/analysis/types'
import { avoidedNames, draftFromProfile, pointsToWatch, skinRead } from '@/lib/offer/profileDraft'
import { readFromItems } from '@/lib/onboarding/productLookup'
import { buildOnboardingPreferences } from '@/lib/onboarding/buildPreferences'
import { compatFor, searchFloor } from '@/lib/onboarding/alternative'
import { emptyDraft, type OnboardingDraft, type ScannedProduct } from '@/lib/onboarding/draft'

jest.mock('@/lib/supabase/client', () => ({ db: jest.fn(), supabase: {} }))

const ISO = '2027-01-01T10:00:00.000Z'
const DOUCHE: ScannedProduct = {
  ean: '3141380054911',
  brand: 'Cottage',
  name: 'Douche huile précieuse',
  imageUrl: null,
  ingredientsText: 'AQUA, SODIUM LAURETH SULFATE, PARFUM',
  score: 11,
  scoreLabel: null,
  category: 'hygiene-du-corps/produit-de-bain/gel-douche',
}
const item = (position: number, input: string, tags: string[] = [], over: Partial<AnalyseItem> = {}): AnalyseItem =>
  ({ position, input, name: input, slug: input.toLowerCase().replace(/ /g, '-'), tags, colorRating: 'Vert', ...over }) as AnalyseItem
const LISTE = [
  item(3, 'PARFUM', ['parfum-synthese'], { colorRating: 'Orange' } as Partial<AnalyseItem>),
  item(1, 'AQUA'),
  item(2, 'SODIUM LAURETH SULFATE', ['sulfates'], { colorRating: 'Orange' } as Partial<AnalyseItem>),
]

/** Ina finit le parcours : peau sèche et réactive, évite le parfum. */
const ina: OnboardingDraft = {
  ...emptyDraft(new Date(ISO)),
  consent: { granted: true, at: ISO, version: 4 },
  skinTest: 'seche',
  skinTests: ['seche'],
  skinSensitive: true,
  concerns: ['rougeurs'],
  restrictions: ['parfum'],
}

describe('ses réponses, relues dans son profil', () => {
  const prefs = buildOnboardingPreferences({}, ina, ISO)
  const mine = draftFromProfile(prefs, DOUCHE)

  it('ce qui compte pour le score revient tel quel', () => {
    expect(mine.skinTest).toBe('seche')
    expect(mine.concerns).toEqual(['rougeurs'])
    expect(mine.restrictions).toEqual(['parfum'])
    expect(mine.families).toEqual([])
    expect(mine.consent?.granted).toBe(true)
    expect(mine.scanned).toBe(DOUCHE)
  })

  it('le même score que dans le parcours', () => {
    const read = readFromItems(LISTE)
    expect(compatFor(mine, DOUCHE, read)?.score).toBe(compatFor({ ...ina, skinSensitive: mine.skinSensitive, scanned: DOUCHE }, DOUCHE, read)?.score)
  })

  it('une famille seule n est pas toute la case : elle est gardée telle quelle', () => {
    const only = draftFromProfile({ ...prefs, restrictions: { families: ['une-famille-a-part'], ingredients: [] } }, DOUCHE)
    expect(only.restrictions).toEqual([])
    expect(only.families).toEqual(['une-famille-a-part'])
  })

  it('sans accord santé, aucune réponse n est lue', () => {
    const refused = draftFromProfile({ ...prefs, data_consent: null }, DOUCHE)
    expect(refused).toMatchObject({ concerns: [], restrictions: [], restrictionIngredients: [] })
    expect(refused.skinTest).toBeUndefined()
    expect(refused.consent).toBeUndefined()
  })

  it('un profil vide ou abîmé ne casse rien', () => {
    for (const p of [null, undefined, 'x', [], {}]) expect(draftFromProfile(p, DOUCHE).scanned).toBe(DOUCHE)
  })
})

describe('ce qu on dit d elle au-dessus des alternatives', () => {
  const asked = (over: Partial<OnboardingDraft>): OnboardingDraft => ({ ...emptyDraft(new Date(ISO)), ...over })
  const creme = { name: 'Crème de jour', category: 'soin-du-corps-et-visage/creme-hydratante/creme-visage' }

  it('la peau que le calcul a lue, et seulement elle', () => {
    expect(skinRead(asked({ skinTest: 'mixte' }), creme)).toBe('ta peau mixte')
    expect(skinRead(asked({ skinTest: 'mixte', skinSensitive: true }), creme)).toBe('ta peau mixte et sensible')
    expect(skinRead(asked({ skinTest: 'sensible', skinSensitive: true }), creme)).toBe('ta peau sensible')
    expect(skinRead(asked({ skinTest: 'normale' }), creme)).toBe('ta peau')
    expect(skinRead(asked({ skinTest: 'inconnu' }), creme)).toBeNull()
    expect(skinRead(asked({}), creme)).toBeNull()
  })
  it('un shampooing ne se vérifie pas pour sa peau, un gel douche pour celle du corps', () => {
    const d = asked({ skinTest: 'mixte', skinSensitive: true, bodySkin: 'tres_seche' })
    expect(skinRead(d, { name: 'Shampooing doux', category: 'coiffure/shampooing/shampooing-classique' })).toBeNull()
    // « ta peau sèche » ne dirait pas laquelle : son visage est mixte.
    expect(skinRead(d, DOUCHE)).toBe('la peau sèche de ton corps')
    expect(skinRead(asked({ skinTest: 'seche', bodySkin: 'seche' }), DOUCHE)).toBe('ta peau sèche')
  })
  it('ce qu elle évite : deux noms au plus, sinon « ce que tu évites »', () => {
    expect(avoidedNames(asked({}))).toBeNull()
    expect(avoidedNames(asked({ restrictions: ['parfum'] }))).toEqual(['parfum'])
    expect(avoidedNames(asked({ restrictions: ['parfum'], restrictionIngredients: [{ slug: 'linalool', name: 'LINALOOL' }] }))).toEqual(['parfum', 'linalool'])
    expect(avoidedNames(asked({ restrictions: ['parfum', 'huiles', 'sulfates'] }))).toEqual([])
    expect(avoidedNames(asked({ families: ['une-famille-a-part'] }))).toEqual([])
    // Un code de colorant reste un code.
    expect(avoidedNames(asked({ restrictionIngredients: [{ slug: 'ci-77891', name: 'CI 77891' }] }))).toEqual(['CI 77891'])
  })
})

describe('la composition d une analyse', () => {
  it('dans l ordre de la liste, et reconnue', () => {
    const read = readFromItems(LISTE)
    expect(read).toMatchObject({ ok: true, count: 3 })
    expect(read.list.map((i) => i.position)).toEqual([1, 2, 3])
    expect(read.matches.map((m) => m.input_token)).toEqual(['AQUA', 'SODIUM LAURETH SULFATE', 'PARFUM'])
  })

  it('une ressemblance n est pas un ingrédient lu', () => {
    const guess = item(1, 'PARFOUM', [], { matchKind: 'suggestion' } as Partial<AnalyseItem>)
    expect(readFromItems([guess]).matches).toEqual([])
  })

  it('vide : illisible', () => expect(readFromItems([]).ok).toBe(false))
})

describe('points à regarder', () => {
  it('ceux du calcul, sans ce que la ligne rouge dit déjà gratuitement', () => {
    const read = readFromItems(LISTE)
    const draft = draftFromProfile(buildOnboardingPreferences({}, ina, ISO), DOUCHE)
    const compat = compatFor(draft, DOUCHE, read)
    const avoided = (compat?.badPoints ?? []).filter((l) => l.includes('tu veux éviter'))
    expect(avoided.length).toBeGreaterThan(0)
    expect(pointsToWatch(compat)).toBe((compat?.badPoints.length ?? 0) - avoided.length)
    expect(pointsToWatch(null)).toBe(0)
  })
})

it('12 % et 55 % se cherchent pareil ; 65 % demande un vrai écart', () => {
  expect(searchFloor(12)).toBe(searchFloor(55))
  expect(searchFloor(65)).toBe(65)
})
