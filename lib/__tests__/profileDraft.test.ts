/** Le calcul du parcours, refait pour un compte : mêmes réponses, même produit, même score. */
import type { AnalyseItem } from '@/lib/analysis/types'
import { draftFromProfile, pointsToWatch, readFromItems } from '@/lib/offer/profileDraft'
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
  item(3, 'PARFUM', ['parfums-synthese'], { colorRating: 'Orange' } as Partial<AnalyseItem>),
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
  it('ceux du calcul, et la famille évitée qu il ne connaît pas', () => {
    const read = readFromItems(LISTE)
    const draft = { ...draftFromProfile(buildOnboardingPreferences({}, ina, ISO), DOUCHE) }
    const compat = compatFor(draft, DOUCHE, read)
    const base = compat?.badPoints.length ?? 0
    expect(base).toBeGreaterThan(0)
    expect(pointsToWatch(draft, compat, read)).toBe(base)
    expect(pointsToWatch({ ...draft, families: ['sulfates'] }, compat, read)).toBe(base + 1)
    expect(pointsToWatch({ ...draft, families: ['absente'] }, compat, read)).toBe(base)
  })
})

it('12 % et 55 % se cherchent pareil ; 65 % demande un vrai écart', () => {
  expect(searchFloor(12)).toBe(searchFloor(55))
  expect(searchFloor(65)).toBe(65)
})
