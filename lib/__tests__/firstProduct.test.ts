/**
 * Le produit du parcours à l'inscription : dans l'historique, vérifié une seule fois,
 * et repris à l'ouverture suivante si quelque chose a raté.
 */
import { QueryClient } from '@tanstack/react-query'

const store = new Map<string, string>()
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (k: string) => store.get(k) ?? null),
    setItem: jest.fn(async (k: string, v: string) => void store.set(k, v)),
    removeItem: jest.fn(async (k: string) => void store.delete(k)),
  },
}))

let saved: { id: string }[] = []
const invoke = jest.fn()
const rpc = jest.fn(async (..._args: unknown[]) => ({ data: { ok: true, access: 'one', why: 'claimed' }, error: null }))
jest.mock('@/lib/supabase/client', () => {
  const query = { select: () => query, eq: () => query, in: () => query, order: () => query, limit: async () => ({ data: saved, error: null }) }
  return { db: () => ({ from: () => query }), supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) }, rpc: (...a: unknown[]) => rpc(...a) } }
})
const runAnalysis = jest.fn()
jest.mock('@/lib/analysis/analyser', () => ({ runAnalysis: (...a: unknown[]) => runAnalysis(...a) }))
jest.mock('@/lib/utils/withRetries', () => ({ withRetries: (work: () => Promise<unknown>) => work() }))

import { emptyDraft, type OnboardingDraft } from '@/lib/onboarding/draft'
import { FIRST_PRODUCT_KEY, flushFirstProduct, isFirstAnswerPending, queueFirstProduct } from '@/lib/onboarding/firstProduct'

const draft = (patch: Partial<OnboardingDraft> = {}): OnboardingDraft => ({
  ...emptyDraft(),
  consent: { granted: true, at: 'x', version: 2 },
  scanned: {
    ean: '3141380054911',
    brand: 'Cottage',
    name: 'Douche huile précieuse',
    imageUrl: null,
    ingredientsText: 'AQUA, SODIUM LAURETH SULFATE',
    score: 11,
    scoreLabel: 'Correct',
  },
  better: [{ ean: '1', brand: 'B', name: 'Gel', imageUrl: null, score: 90, label: '', tone: 'vert', goodPoints: [], promise: null }],
  ...patch,
})
const block = { title: '', description: '', tone: 'vert' }
const checkedAnswer = { data: { blocks: { goals: block, skin: block, watch: block }, compatibility: { score: 52 } }, error: null }
const qc = new QueryClient()

beforeEach(() => {
  store.clear()
  saved = []
  invoke.mockReset().mockResolvedValue(checkedAnswer)
  rpc.mockClear()
  runAnalysis.mockReset().mockResolvedValue({ analysisId: 'a1', response: {} })
})
afterAll(() => qc.clear())

it("l'analyse est créée sans compter comme un scan, le produit vérifié, son remplaçant noté", async () => {
  await queueFirstProduct('u1', draft())
  expect(isFirstAnswerPending()).toBe(true)
  await flushFirstProduct('u1', qc)
  expect(runAnalysis).toHaveBeenCalledWith(expect.objectContaining({ barcode: '3141380054911', userId: 'u1', quiet: true }))
  expect(rpc).toHaveBeenCalledWith('cosme_check_replacement_access', { p_ean: '3141380054911', p_claim: true })
  expect(invoke).toHaveBeenCalledTimes(1)
  expect(invoke).toHaveBeenCalledWith('personal-insights', { body: { analysisId: 'a1', compat: true } })
  expect(isFirstAnswerPending()).toBe(false)
  expect(store.has(FIRST_PRODUCT_KEY)).toBe(false)
})

it('accord refusé : dans l historique, mais rien n est vérifié ni compté', async () => {
  await queueFirstProduct('u1', draft({ consent: { granted: false, at: 'x', version: 2 }, better: undefined }))
  expect(isFirstAnswerPending()).toBe(false)
  await flushFirstProduct('u1', qc)
  expect(runAnalysis).toHaveBeenCalledTimes(1)
  expect(invoke).not.toHaveBeenCalled()
  expect(rpc).not.toHaveBeenCalled()
})

it('réseau coupé pendant la vérification : reprise sans recréer l analyse', async () => {
  await queueFirstProduct('u1', draft())
  invoke.mockResolvedValueOnce({ data: null, error: new Error('réseau') })
  await flushFirstProduct('u1', qc)
  expect(store.has(FIRST_PRODUCT_KEY)).toBe(true)
  expect(isFirstAnswerPending()).toBe(false)
  await flushFirstProduct('u1', qc)
  expect(runAnalysis).toHaveBeenCalledTimes(1)
  expect(invoke).toHaveBeenCalledTimes(2)
  expect(store.has(FIRST_PRODUCT_KEY)).toBe(false)
})

it('trois ouvertures ratées : on arrête, la fiche proposera de le vérifier', async () => {
  await queueFirstProduct('u1', draft())
  runAnalysis.mockRejectedValue(new Error('réseau'))
  for (let i = 0; i < 4; i++) await flushFirstProduct('u1', qc)
  expect(runAnalysis).toHaveBeenCalledTimes(3)
  expect(store.has(FIRST_PRODUCT_KEY)).toBe(false)
})

it('déjà dans ce compte : pas de doublon', async () => {
  saved = [{ id: 'ancienne' }]
  await queueFirstProduct('u1', draft())
  await flushFirstProduct('u1', qc)
  expect(runAnalysis).not.toHaveBeenCalled()
  expect(invoke).toHaveBeenCalledWith('personal-insights', { body: { analysisId: 'ancienne', compat: true } })
})

it('un autre compte sur le même téléphone ne touche à rien', async () => {
  await queueFirstProduct('u1', draft())
  await flushFirstProduct('u2', qc)
  expect(runAnalysis).not.toHaveBeenCalled()
  expect(store.has(FIRST_PRODUCT_KEY)).toBe(true)
})

it('sans produit scanné : rien', async () => {
  await queueFirstProduct('u1', draft({ scanned: null }))
  expect(store.size).toBe(0)
})
