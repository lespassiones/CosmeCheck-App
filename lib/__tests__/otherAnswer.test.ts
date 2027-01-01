/**
 * « Autre » : chaque question en propose un, chaque texte se range dans sa case, rien
 * n'est gardé sans l'accord, et ce qu'elle refuse écarte de vrais remplaçants.
 */
import { readFileSync } from 'fs'
import { join } from 'path'

import { buildExclusionSet, productMatchesExclusion } from '@/lib/analysis/alternativesFilter'
import { avoidFor, avoidText, refusals, saysReactive } from '@/lib/analysis/refusedWords'
import { withoutConsent } from '@/lib/legal/consent'
import { draftFromProfile } from '@/lib/offer/profileDraft'
import { buildOnboardingPreferences } from '@/lib/onboarding/buildPreferences'
import { emptyDraft, type OnboardingDraft } from '@/lib/onboarding/draft'
import { OTHER_EXAMPLE, OTHER_GOALS, OTHER_MAX, otherHair, otherText } from '@/lib/onboarding/other'
import { writtenPromise } from '@/lib/onboarding/promise'
import { PROMISE_UNREAD } from '@/lib/onboarding/promiseVerdict'
import { storyLine, triedReaction, TRIED_OPTIONS } from '@/lib/onboarding/qualify'
import { PROFILE_GOAL_GROUPS, isProfileStarted, readSkinProfile } from '@/lib/skin/profile'

jest.mock('@/lib/supabase/client', () => ({ db: jest.fn(), supabase: {} }))

const root = join(__dirname, '..', '..')
const source = (path: string) => readFileSync(join(root, path), 'utf8')
const NOW = '2027-01-01T12:00:00.000Z'
const draft = (patch: Partial<OnboardingDraft>, granted = true): OnboardingDraft => ({
  ...emptyDraft(new Date(NOW)),
  consent: { granted, at: NOW, version: 4 },
  ...patch,
})
const NONE = { families: [], ingredients: [] }
const excluded = (list: string, avoided: string) =>
  productMatchesExclusion(list, buildExclusionSet({ restrictions: NONE, familyIngredientNames: [], allergiesFreeform: avoided }))

/** Chaque question du parcours : son champ, et la case du compte où il arrive. */
const ASKED: readonly [keyof OnboardingDraft, string, string][] = [
  ['otherPains', 'onboarding', 'otherPains'],
  ['skinOther', 'skin', 'otherSkinTypeFace'],
  ['bodyOther', 'skin', 'otherSkinTypeBody'],
  ['otherConcerns', 'skin', 'otherConcerns'],
  ['allergiesFreeform', 'skin', 'allergiesFreeform'],
  ['otherTried', 'onboarding', 'otherTried'],
  ['hairOther', 'skin', 'otherHair'],
  ['otherGoals', 'skin', 'otherGoals'],
]

describe('le parcours range chaque « Autre »', () => {
  it.each(ASKED)('%s, avec accord', (field, part, key) => {
    const prefs = buildOnboardingPreferences({}, draft({ [field]: '  avec   mes mots ' }), NOW)
    expect((prefs[part] as Record<string, unknown>)[key]).toBe('avec mes mots')
  })
  it.each(ASKED)('%s, sans accord : rien', (field) => {
    const prefs = buildOnboardingPreferences({}, draft({ [field]: 'avec mes mots' }, false), NOW)
    expect(JSON.stringify(prefs)).not.toContain('avec mes mots')
  })
  it('la promesse écrite ne quitte pas le téléphone', () => {
    const prefs = buildOnboardingPreferences({}, draft({ promise: 'autre', promiseOther: 'faire pousser les cils' }), NOW)
    expect(JSON.stringify(prefs)).not.toContain('cils')
  })
  it('les autres cases déjà remplies restent, et un texte compte comme un profil commencé', () => {
    const prefs = buildOnboardingPreferences({ skin: { otherConcerns: 'lèvres gercées' } }, draft({ hairOther: 'locks' }), NOW)
    expect(prefs.skin).toMatchObject({ otherConcerns: 'lèvres gercées', otherHair: 'locks' })
    expect(isProfileStarted(readSkinProfile({ skin: { otherHair: 'locks' } }))).toBe(true)
  })
  it("retirer l'accord efface tout", () => {
    const all = Object.fromEntries(ASKED.map(([field]) => [field, 'avec mes mots']))
    const prefs = buildOnboardingPreferences({}, draft(all as Partial<OnboardingDraft>), NOW)
    expect(JSON.stringify(withoutConsent(prefs, NOW))).not.toContain('avec mes mots')
  })
})

describe('textes', () => {
  it('une seule ligne, `undefined` si vide', () => {
    expect(otherText(' a \n b ')).toBe('a b')
    expect(otherText('   ')).toBeUndefined()
  })
  it('les exemples tiennent dans le champ, sans tiret long', () => {
    for (const e of Object.values(OTHER_EXAMPLE)) {
      expect(e.length).toBeLessThanOrEqual(40)
      expect(e).not.toMatch(/[\u2013\u2014]/)
    }
    expect(OTHER_MAX).toBe(120)
  })
  it("l'ancienne deuxième case des cheveux reste lisible", () => {
    expect(otherHair({ otherHair: 'locks', otherHairConcerns: 'pointes sèches' })).toBe('locks, pointes sèches')
  })
  it("un « Autre » par groupe d'objectifs", () => {
    expect(OTHER_GOALS.map((g) => g.key)).toEqual(['otherGoalsFace', 'otherGoalsBody', 'otherGoalsHair', 'otherGoalsRoutine'])
    expect(PROFILE_GOAL_GROUPS.map((g) => g.label)).toEqual(['Visage', 'Corps', 'Cheveux', 'Routine'])
  })
  it('ce qui a été essayé compte, sans répéter ses mots', () => {
    expect(triedReaction([], true)).toBe(triedReaction([TRIED_OPTIONS[0].key]))
    expect(triedReaction([], false)).toBeNull()
    expect(storyLine({ mine: 'tes boutons', since: 'mois', tried: [], other: true })).toContain('plusieurs pistes')
  })
  it('une promesse écrite rejoint une promesse connue, sinon on dit ne pas savoir', () => {
    expect(writtenPromise('contre les boutons', 'soin')).toBe('imperfections')
    expect(writtenPromise('hydrater à fond', 'cheveux')).toBe('hydrate')
    expect(writtenPromise('faire pousser les cils', 'soin')).toBe('autre')
    expect(PROMISE_UNREAD('faire pousser les cils')).toContain('ne me permet pas')
  })
})

describe('ce qu’elle refuse écarte des remplaçants', () => {
  const COCO = 'Aqua, Cocos Nucifera Oil, Glycerin'
  it('« je déteste l’odeur de coco », dans n’importe quelle case, avec accord seulement', () => {
    const skin = { otherConcerns: 'boutons au menton, je déteste l’odeur de coco' }
    expect(excluded(COCO, avoidText(skin, true))).toBe(true)
    expect(excluded('Aqua, Coco-Glucoside', avoidText(skin, true))).toBe(false)
    expect(avoidText(skin, false)).toBe('')
    expect(excluded(COCO, avoidFor({ skin, data_consent: { granted: true } }))).toBe(true)
    expect(excluded(COCO, avoidFor({ skin, data_consent: { granted: false } }))).toBe(false)
  })
  it('sa case « à éviter » compte toujours, et se lit en français', () => {
    expect(excluded(COCO, avoidText({ allergiesFreeform: 'noix de coco' }, false))).toBe(true)
    expect(excluded('Aqua, Alcohol, Glycerin', 'alcool')).toBe(true)
    expect(excluded('Aqua, Cetyl Alcohol', 'alcool')).toBe(false)
    expect(excluded('Aqua, Lanolin', 'lanoline')).toBe(true)
  })
  it('« parfum de coco » ne retire pas tous les parfums', () => {
    expect(excluded('Aqua, Parfum', 'je déteste le parfum de coco')).toBe(false)
    expect(excluded('Aqua, Parfum', 'je réagis au parfum')).toBe(true)
  })
  it('aimer, ou ne pas être allergique, ne retire rien', () => {
    expect(refusals(["j'adore la coco", 'pas allergique au parfum', 'locks'])).toEqual([])
    expect(avoidText({ otherHair: 'locks, cuir chevelu qui gratte' }, true)).toBe('')
  })
  it('ce qui lui est arrivé compte aussi', () => {
    const prefs = { skin: {}, onboarding: { otherPains: "j'ai réagi à l'huile de coco" }, data_consent: { granted: true } }
    expect(excluded(COCO, avoidFor(prefs))).toBe(true)
  })
  it('« rougit au froid » est une peau qui réagit, « pas sensible » non', () => {
    expect(saysReactive('rougit au froid')).toBe(true)
    expect(saysReactive('pas sensible')).toBe(false)
    expect(saysReactive('peau mature')).toBe(false)
    const product = { name: 'Crème' } as never
    const prefs = { skin: { otherSkinTypeFace: 'rougit au froid' }, data_consent: { granted: true } }
    expect(draftFromProfile(prefs, product).skinSensitive).toBe(true)
  })
})

describe('un « Autre » à chaque question, et un seul composant', () => {
  const flow = source('components/onboarding/flow/steps/Questions.tsx')
  it.each(['pain', 'face', 'body', 'concerns', 'goals', 'tried', 'hair'])('parcours : %s', (question) => {
    expect(flow).toMatch(new RegExp(`useOther\\(\\{\\s*question: '${question}'`))
  })
  it('parcours : à éviter, et la promesse', () => {
    expect(flow).toContain('<Chip key="other" label={OTHER_LABEL} selected={other} onPress={toggleOther} />')
    expect(source('components/onboarding/flow/steps/Promise.tsx')).toContain("question: 'promise'")
  })
  it.each([
    ['components/onboarding/Step1Skin.tsx', 3],
    ['components/onboarding/Step2Concerns.tsx', 1],
    ['components/onboarding/Step3Goals.tsx', 1],
    ['components/onboarding/OnboardingControls.tsx', 1],
    ['app/profile/restrictions.tsx', 1],
  ])('profil : %s', (path, n) => {
    expect(source(path).match(/= useOther\(/g)).toHaveLength(n)
  })
  it('les pages du profil se lèvent avec le clavier', () => {
    for (const p of ['app/profile/beauty.tsx', 'app/profile/objectives.tsx', 'app/profile/restrictions.tsx', 'components/profile/ProfileScreen.tsx'])
      expect(source(p)).toContain('<KeyboardScroll')
  })
  it('le serveur connaît chaque case de l’appli', () => {
    const server = source('supabase/functions/_shared/textesLibres.ts')
    for (const [, part, key] of ASKED) if (key !== 'allergiesFreeform') expect(`${part} ${server}`).toMatch(new RegExp(`\\b${key}:`))
    for (const { key } of OTHER_GOALS) expect(server).toContain(`${key}:`)
  })
})
