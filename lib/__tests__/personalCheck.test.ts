/**
 * « Voir mon score » touché deux fois, ou rouvert pendant que Perle répond : un seul appel
 * au serveur, donc une seule réponse prise.
 */
import { checkForMe, isBeingChecked } from '@/lib/analysis/personalCheck'
import { cacheAnalysisRow, getCachedAnalysisRow } from '@/lib/storage/session'
import { supabase } from '@/lib/supabase/client'

jest.mock('@/lib/supabase/client', () => ({ supabase: { functions: { invoke: jest.fn() } } }))
jest.mock('@/lib/storage/session', () => ({
  getCachedAnalysisRow: jest.fn(async () => ({ id: 'a', result_json: { items: [] } })),
  cacheAnalysisRow: jest.fn(async () => undefined),
}))

const invoke = supabase.functions.invoke as unknown as jest.Mock
const block = { title: 't', description: 'd', tone: 'vert' }
const done = {
  data: { blocks: { goals: block, skin: block, watch: block }, compatibility: { score: 39 } },
  error: null,
}
const settle = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => jest.clearAllMocks())

describe('une vérification à la fois', () => {
  it('double toucher : un seul appel, la même réponse pour les deux', async () => {
    let answer: (v: unknown) => void = () => {}
    invoke.mockReturnValue(new Promise((r) => (answer = r)))
    const first = checkForMe('a')
    const second = checkForMe('a')
    expect(isBeingChecked('a')).toBe(true)
    answer(done)
    expect(await first).toEqual(await second)
    expect(invoke).toHaveBeenCalledTimes(1)
    await settle()
    expect(isBeingChecked('a')).toBe(false)
  })

  it('une fois répondue, l analyse gardée sur l appareil porte le score : rouvrir ne redemande rien', async () => {
    invoke.mockResolvedValue(done)
    await checkForMe('a')
    await settle()
    expect(getCachedAnalysisRow).toHaveBeenCalledWith('a')
    expect(cacheAnalysisRow).toHaveBeenCalledWith(
      expect.objectContaining({ result_json: expect.objectContaining({ compatibility: { score: 39 } }) }),
    )
  })

  it('réseau coupé : une erreur, rien de gardé, et on peut recommencer', async () => {
    invoke.mockRejectedValueOnce(new Error('Network request failed')).mockResolvedValueOnce(done)
    expect(await checkForMe('a')).toEqual({ status: 'error' })
    expect(cacheAnalysisRow).not.toHaveBeenCalled()
    expect((await checkForMe('a')).status).toBe('ready')
  })

  it('plus de réponse : fermé, sans rien garder', async () => {
    const body = { error: 'Crédits épuisés.', credits: { used: 1, limit: 1, remaining: 0 } }
    invoke.mockResolvedValue({ data: null, error: new Error('429'), response: new Response(JSON.stringify(body), { status: 429 }) })
    expect(await checkForMe('a')).toEqual({ status: 'locked' })
    expect(cacheAnalysisRow).not.toHaveBeenCalled()
  })
})
