/**
 * Deux étiquettes photographiées, sans code ni nom : chacune garde ses propres alternatives.
 *
 * Trouvé le 01/01/2027 : la mémoire du moteur reconnaissait un produit par son code, sinon
 * par son nom. Sans l'un ni l'autre, le deuxième montrait les alternatives du premier.
 */
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}))
jest.mock('@/lib/supabase/client', () => {
  const LIST = 'Aqua, Glycerin, Coco-Glucoside, Panthenol, Niacinamide, Betaine'
  const row = (ean: string, brand: string, name: string) => ({ ean, brand, name, image_url: `https://exemple.test/photos/products/${ean}.jpg`, score: 18, score_label: 'Excellent', score_tone: 'vert', count_total: 6, ingredients_text: LIST, count_orange: 0, count_rouge: 0 })
  const shelves: Record<string, unknown[]> = {
    'coiffure/shampooing/shampooing-classique': [row('3282770000016', 'Klorane', 'Shampooing doux')],
    'hygiene-du-corps/deodorant/deodorant-bille': [row('3517360000012', 'Nivea', 'Déodorant roll-on')],
  }
  // Toutes les autres lectures ne trouvent rien.
  const nothing: unknown = new Proxy(() => nothing, { get: (_, k) => (k === 'then' ? (ok: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok) : nothing), apply: () => nothing })
  return {
    db: () => nothing,
    supabase: {
      rpc: async (fn: string, p: { p_tokens?: string[]; p_category?: string; p_offset?: number }) => {
        if (fn === 'cosme_check_match_inci_batch')
          return { data: p.p_tokens!.map((t, i) => ({ input_token: t, position_idx: i, slug: t, name: t.toUpperCase(), translation_fr: null, color_rating: 'Vert', tags: [], all_functions: [], match_kind: 'exact' })), error: null }
        return { data: p.p_offset ? [] : (shelves[p.p_category ?? ''] ?? []), error: null }
      },
    },
  }
})

import { findBetter } from '@/lib/onboarding/alternative'
import { emptyDraft, type OnboardingDraft } from '@/lib/onboarding/draft'

const label = (category: string | null, ingredientsText: string): OnboardingDraft => ({
  ...emptyDraft(new Date('2027-01-01T10:00:00Z')),
  scanned: { ean: null, brand: null, name: '', imageUrl: null, ingredientsText, score: 8, scoreLabel: null, category },
})
const names = async (d: OnboardingDraft) => (await findBetter(d, 40, 'rated')).list.map((p) => p.name)

it('deux étiquettes sans nom ne partagent jamais leur réponse', async () => {
  expect(await names(label('coiffure/shampooing/shampooing-classique', 'Aqua, Sodium Laureth Sulfate, Parfum'))).toEqual(['Shampooing doux'])
  expect(await names(label('hygiene-du-corps/deodorant/deodorant-bille', 'Aqua, Aluminum Chlorohydrate, Parfum'))).toEqual(['Déodorant roll-on'])
})

it('le rayon choisi ensuite relance la recherche', async () => {
  const list = 'Aqua, Cetearyl Alcohol, Parfum'
  expect(await names(label(null, list))).toEqual([])
  expect(await names(label('coiffure/shampooing/shampooing-classique', list))).toEqual(['Shampooing doux'])
  expect(await names(label('hygiene-du-corps/deodorant/deodorant-bille', list))).toEqual(['Déodorant roll-on'])
})
