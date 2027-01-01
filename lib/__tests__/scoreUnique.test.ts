/**
 * Un seul score par produit (01/01/2027 : 90 % parmi les alternatives, 89 % une fois
 * vérifié). De vrais produits du catalogue, déjà analysés ou non, et des profils variés :
 * ce que l'appli annonce est EXACTEMENT ce que la vérification donne.
 *
 * Le côté serveur refait ici, étape par étape, ce que fait `personal-insights/index.ts`,
 * avec le vrai référentiel des familles.
 */
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() }))
jest.mock('@/lib/supabase/client', () => ({ db: jest.fn(), supabase: {} }))
jest.mock('../../supabase/functions/_shared/aiClient', () => ({}))

import * as fs from 'fs'
import * as path from 'path'

import { readInciList } from '@/lib/inci/list'
import { parseInciList } from '@/lib/inci/parser'
import { withChecked } from '@/lib/offer/checkedScores'
import { draftFromProfile, INFERRED } from '@/lib/offer/profileDraft'
import { compatFor, keepBetter, type BetterProduct } from '@/lib/onboarding/alternative'
import { buildOnboardingPreferences } from '@/lib/onboarding/buildPreferences'
import { emptyDraft, type OnboardingDraft, type ScannedProduct } from '@/lib/onboarding/draft'
import { readFromItems, readFromMatches, type IngredientRead } from '@/lib/onboarding/productLookup'
import type { MatchedIngredient } from '@/lib/onboarding/verdict'

import { motsDuProfil, profilPourIA } from '../../supabase/functions/_shared/accordSante'
import { habiller } from '../../supabase/functions/personal-insights/lib'
import { resolveProductContext } from '../../supabase/functions/personal-insights/productContext'
import { detectForcedAgainst, relevanceVerdictForContext } from '../../supabase/functions/personal-insights/relevance'
import { calculer, deduitesPour, noteDe, trouver, type Deduite, type ScoreItem } from '../../supabase/functions/personal-insights/score'
import { readSkinProfile, readUserRestrictions } from '../../supabase/functions/synthesis/lib'

const base = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'scoreUnique.json'), 'utf8'))
const familles: { slug: string; tagSlug: string; name: string }[] = base.familles

const consent = { granted: true, version: 4, at: '' }
const profil = (skin: object, families: string[] = [], inferred: Deduite[] = [], ingredients: object[] = []) => ({
  data_consent: consent,
  skin,
  restrictions: { families, ingredients },
  ...(inferred.length > 0 ? { [INFERRED]: inferred } : {}),
})
const PROFILS: Record<string, Record<string, unknown>> = {
  'sèche, sans parfum': profil({ skinTypeFace: 'seche', skinTypeBody: 'tres_seche', concerns: ['secheresse'], hairConcerns: ['secs'] }, ['parfum-synthese', 'allergene-parfumant']),
  'grasse, boutons': profil({ skinTypeFace: 'grasse', skinTypeBody: 'normale', concerns: ['acne', 'exces_sebum'], hairConcerns: ['gras'] }),
  'sensible, ce que le serveur en déduit': profil(
    { skinTypeFace: 'sensible', skinTypeBody: 'sensible', concerns: ['rougeurs', 'sensibilite'], hairConcerns: ['cuir_chevelu_sensible'] },
    ['parfum-synthese'],
    [
      { slug: 'alcool', label: 'Alcool', reason: 'peau sensible' },
      { slug: 'sulfate', label: 'Sulfates', reason: 'peau sensible et cuir chevelu sensible' },
      { slug: 'parfum-synthese', label: 'Parfum', reason: 'rougeurs' },
      { slug: 'filtre-uv-chimique', label: 'Filtres UV chimiques', reason: 'peau sensible' },
    ],
  ),
  'ses mots, et un ingrédient nommé': profil(
    { skinTypeFace: 'mixte', otherSkinTypeFace: 'sensible, réagit vite', concerns: ['taches'], allergiesFreeform: 'allergie au parfum, je déteste la coco', hairConcerns: ['secs'] },
    ['sulfate', 'silicone', 'filtre-uv-chimique'],
    [],
    [{ slug: 'glycerin', name: 'GLYCERIN' }],
  ),
  'visage seul': profil({ skinTypeFace: 'mixte', concerns: ['acne'] }),
  'rien de rempli': profil({}),
}

interface Produit { ean: string; brand: string | null; name: string; category: string; ptype: string | null; analysed: boolean; score: number; ingredientsText: string; items?: ScoreItem[] }
const produits: Produit[] = base.produits
const bepanthen = produits[0]

/** La réponse de `cosme_check_match_inci_batch`. */
const rows = (text: string): MatchedIngredient[] =>
  parseInciList(text).map((t, i) => ({ ...base.reconnus[t.normalized], input_token: t.normalized, position_idx: i }))
const read = (p: Produit): IngredientRead => {
  if (p.items) {
    const sheet = { note: noteDe(p.items, p.score), catalogCategory: p.category, categories: [p.category], productType: p.ptype }
    return { ...readFromItems(p.items as never), sheet }
  }
  return readFromMatches(parseInciList(p.ingredientsText), readInciList(p.ingredientsText), rows(p.ingredientsText))
}
const scanned = (p: Produit): ScannedProduct => ({ ean: p.ean, brand: p.brand, name: p.name, imageUrl: 'x', ingredientsText: p.ingredientsText, score: p.score, scoreLabel: null, category: p.category })

/** Les ingrédients que l'analyse gardera. `corrige` : les noms mal écrits, corrigés. */
const analyse = (p: Produit, corrige: boolean): ScoreItem[] => {
  if (p.items) return p.items
  const r = read(p)
  return r.items.map((i) => (corrige && r.doubts.find((d) => d.position === i.position)) || i)
}

/** `personal-insights/index.ts`, sans la base ni l'IA. */
function serveur(p: Produit, prefs: Record<string, unknown>, items: ScoreItem[]): number {
  const note = noteDe(items, p.score) ?? 0
  const ctx = resolveProductContext({ catalogCategory: p.category, categories: [p.category, p.category], productType: p.ptype, categoryPrecise: null, productName: p.name, items })
  const skin = readSkinProfile(profilPourIA(prefs))
  const verdict = relevanceVerdictForContext(ctx, skin, readSkinProfile(prefs))
  const deduites = deduitesPour((prefs[INFERRED] ?? []) as Deduite[], ctx)
  const trouvees = trouver({ items, restrictions: readUserRestrictions(prefs), mots: motsDuProfil(prefs), deduites, families: familles })
  const contre = verdict.kind === 'personal' ? detectForcedAgainst(items, skin, ctx) : []
  const productOnly = verdict.kind !== 'personal'
  const calcul = calculer({ items, note, trouvees, contre, productOnly })
  return habiller(calcul, 'hydrate ta peau', { productOnly, orange: 0, red: 0, forcedAgainst: contre }).score
}

describe('le score annoncé est celui de la vérification', () => {
  for (const [nom, prefs] of Object.entries(PROFILS)) {
    it(nom, () => {
      for (const p of produits) {
        const annonce = compatFor(draftFromProfile(prefs, scanned(p)), scanned(p), read(p))!
        if (!annonce.sure) continue
        for (const corrige of [false, true]) expect([p.name, annonce.score]).toEqual([p.name, serveur(p, prefs, analyse(p, corrige))])
      }
    })
  }

  it('presque tous s’annoncent : la règle ne se tient pas en se taisant', () => {
    const prefs = PROFILS['grasse, boutons']
    const sure = produits.filter((p) => compatFor(draftFromProfile(prefs, scanned(p)), scanned(p), read(p))!.sure)
    expect(sure.length / produits.length).toBeGreaterThan(0.6)
    expect(sure.filter((p) => p.analysed)).toHaveLength(produits.filter((p) => p.analysed).length)
  })

  it('le gel lavant Bepanthen : sa vraie note, pas celle de l’ancien import', () => {
    const prefs = profil({ skinTypeFace: 'grasse', skinTypeBody: 'normale' })
    const corrige = analyse(bepanthen, true)
    const analysed: Produit = { ...bepanthen, items: corrige, analysed: true }
    expect(compatFor(draftFromProfile(prefs, scanned(analysed)), scanned(analysed), read(analysed))!.score).toBe(89)
    expect(serveur(analysed, prefs, corrige)).toBe(89)
  })

  it('pendant le parcours, sans compte : le même que le profil qui en sort', () => {
    const draft: OnboardingDraft = {
      ...emptyDraft(new Date(0)),
      consent,
      skinTest: 'mixte',
      skinSensitive: true,
      skinTests: ['mixte', 'sensible'],
      bodySkin: 'seche',
      concerns: ['acne', 'rougeurs'],
      hair: ['gras'],
      restrictions: ['parfum', 'sulfates'],
      allergiesFreeform: 'je déteste la coco',
    }
    const prefs = buildOnboardingPreferences({}, draft, '2027-01-01T10:00:00Z')
    for (const p of produits) {
      const annonce = compatFor({ ...draft, scanned: scanned(p) }, scanned(p), read(p))!
      if (annonce.sure) expect([p.name, annonce.score]).toEqual([p.name, serveur(p, prefs, analyse(p, false))])
    }
  })
})

describe('ce qui ne s’annonce pas', () => {
  const prefs = PROFILS['grasse, boutons']
  const mine = { ...scanned(bepanthen), ean: '1', brand: 'Autre', name: 'Gel douche' }
  const better = (r: IngredientRead) =>
    keepBetter({
      draft: draftFromProfile(prefs, mine),
      mine: 0,
      read: [{ product: { ...scanned(bepanthen), ean: bepanthen.ean, scoreTone: null, countTotal: null, countOrange: 0, countRouge: 0 }, read: r }],
    })
  it('un score que l’analyse pourrait changer', () => {
    const r = { ...read(bepanthen), doubts: [] }
    expect(better(r)).toHaveLength(1)
    // Un nom mal écrit, qui serait un ingrédient rouge.
    const rouge: ScoreItem = { ...r.items[3], slug: 'x', name: 'X', colorRating: 'Rouge', tags: [] }
    expect(better({ ...r, doubts: [rouge] })).toEqual([])
    expect(better({ ...r, firm: false })).toEqual([])
  })
})

describe('un remplaçant déjà vérifié', () => {
  const b = { ean: bepanthen.ean, score: 90, label: '', tone: 'vert' } as BetterProduct
  it('porte le score de sa fiche, et sort de la liste s’il ne fait pas assez', () => {
    expect(withChecked([b], new Map([[bepanthen.ean, 82]]), 70)[0].score).toBe(82)
    expect(withChecked([b], new Map([[bepanthen.ean, 64]]), 70)).toEqual([])
    expect(withChecked([b], new Map(), 70)).toEqual([b])
  })
})

it('le serveur calcule avant d’appeler l’IA, et elle ne donne aucun point', () => {
  const src = (f: string) => fs.readFileSync(path.join(__dirname, '../../supabase/functions/personal-insights', f), 'utf8')
  const index = src('index.ts')
  expect(index.indexOf('const calcul = calculer(')).toBeGreaterThan(0)
  expect(index.indexOf('const calcul = calculer(')).toBeLessThan(index.indexOf('await generatePersonalBlocks('))
  expect(src('lib.ts')).not.toMatch(/composeCompatScore|buildCompatLines/)
  // Changer le calcul sans monter sa version resservirait d'anciens scores.
  expect(src('lib.ts')).toContain('|calcul=${CALCUL}')
})
