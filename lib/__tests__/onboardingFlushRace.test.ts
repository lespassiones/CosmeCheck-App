/**
 * « Je me connecte et l'onboarding recommence » (12/12/2026).
 *
 * À la connexion, DEUX lectures du profil partent ensemble : celle de
 * `useProfile` et celle de l'écriture du brouillon. Quand celle de l'écran
 * répondait en dernier, elle remettait en cache le profil d'AVANT l'écriture
 * (`onboardingShown` absent) alors que le brouillon venait d'être effacé :
 * questionnaire repris de zéro. Rejoué ici avec le vrai QueryClient.
 */
import { QueryClient, QueryObserver } from '@tanstack/react-query'

let serverRow: Record<string, unknown> | null = null
let upsertFailures = 0
const upsert = jest.fn()

jest.mock('@/lib/supabase/client', () => ({
  db: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: serverRow && { ...serverRow }, error: null }) }) }),
      upsert: (payload: Record<string, unknown>) => {
        upsert(payload)
        const run = async () => {
          if (upsertFailures > 0) {
            upsertFailures -= 1
            return { data: null, error: new Error('Network request failed') }
          }
          serverRow = { ...serverRow, ...payload }
          return { data: serverRow, error: null }
        }
        return Object.assign(run(), { select: () => ({ single: run }) })
      },
    }),
  }),
}))
jest.mock('@/lib/analytics/posthog', () => ({ phCapture: jest.fn() }))
jest.mock('@/lib/notifications/pushToken', () => ({ registerPushToken: jest.fn(async () => {}) }))
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: jest.fn(async () => null), setItem: jest.fn(async () => {}), removeItem: jest.fn(async () => {}) },
}))

import { applyOnboardingDraft } from '@/lib/onboarding/applyDraft'
import { withRetries } from '@/lib/utils/withRetries'
import { emptyDraft, getDraft, saveDraft } from '@/lib/onboarding/draft'

const KEY = ['profile', 'u1']
const shown = (qc: QueryClient) =>
  (qc.getQueryData<{ preferences: Record<string, unknown> }>(KEY)?.preferences ?? {}).onboardingShown

describe('écriture du parcours à la connexion', () => {
  let qc: QueryClient
  beforeEach(() => {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    serverRow = { id: 'u1', tier: 'free', preferences: {} }
    upsertFailures = 0
    upsert.mockClear()
    saveDraft({ ...emptyDraft(), completed: true, firstName: 'Léa' })
  })
  afterEach(() => qc.clear())

  it("une lecture de profil plus lente que l'écriture ne ramène PAS le questionnaire", async () => {
    let answer: (v: unknown) => void = () => {}
    const slow = new Promise((r) => (answer = r))
    const observer = new QueryObserver(qc, { queryKey: KEY, queryFn: () => slow })
    const stop = observer.subscribe(() => {})

    await applyOnboardingDraft({ userId: 'u1', draft: getDraft()!, queryClient: qc })
    expect(shown(qc)).toBe(true)

    answer({ id: 'u1', tier: 'free', preferences: {} }) // le profil d'AVANT, arrivé en dernier
    await new Promise((r) => setTimeout(r, 20))
    expect(shown(qc)).toBe(true)
    expect(getDraft()).toBeNull()
    stop()
  })

  it('réseau coupé au retour de Google : on réessaie, rien ne se perd', async () => {
    upsertFailures = 2
    await withRetries(() => applyOnboardingDraft({ userId: 'u1', draft: getDraft()!, queryClient: qc }), [1, 1, 1])
    expect(shown(qc)).toBe(true)
    expect((serverRow?.preferences as Record<string, unknown>).onboardingShown).toBe(true)
  })

  it("les préférences d'un compte existant viennent du serveur, pas du cache", async () => {
    serverRow = { id: 'u1', tier: 'free', preferences: { onboardingShown: true, garde: 1 } }
    qc.setQueryData(KEY, { id: 'u1', tier: 'free', preferences: {} })
    await applyOnboardingDraft({ userId: 'u1', draft: getDraft()!, queryClient: qc })
    const prefs = serverRow?.preferences as Record<string, unknown>
    expect(prefs.garde).toBe(1)
    expect(prefs.hard_paywall).toBeUndefined()
  })
})
