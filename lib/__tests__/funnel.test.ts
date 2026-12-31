import { readFileSync } from 'fs'

const capture = jest.fn()
const flush = jest.fn(() => Promise.resolve())
const reset = jest.fn()
const register = jest.fn()
jest.mock(
  'posthog-react-native',
  () => ({ PostHog: jest.fn(() => ({ capture, flush, reset, register, identify: jest.fn() })) }),
  { virtual: true },
)

import { resetFunnelForTests, trackOnboardingStep, trackPaywall } from '@/lib/analytics/funnel'
import { phReset } from '@/lib/analytics/posthog'

beforeEach(() => {
  resetFunnelForTests()
  jest.clearAllMocks()
})

describe('mesure du parcours et du paywall', () => {
  it('compte chaque étape une seule fois par lancement, même après un retour', () => {
    trackOnboardingStep('pain', 4, 'guest')
    trackOnboardingStep('motivation', 5, 'guest')
    trackOnboardingStep('pain', 4, 'guest')
    expect(capture.mock.calls).toEqual([
      ['onboarding_step_viewed', { step: 'pain', index: 4, mode: 'guest', offer: 2 }],
      ['onboarding_step_viewed', { step: 'motivation', index: 5, mode: 'guest', offer: 2 }],
    ])
  })

  it('envoie le paywall tout de suite, à chaque fois', () => {
    trackPaywall('paywall_viewed', { source: 'onboarding', trial: true })
    trackPaywall('checkout_failed', {
      plan: 'yearly',
      guest: true,
      trial: true,
      source: 'onboarding',
      outcome: 'store',
      code: '2',
      name: 'STORE_PROBLEM',
      native: 'SKErrorDomain 0',
      storefront: 'FR',
    })
    expect(capture).toHaveBeenCalledTimes(2)
    expect(flush).toHaveBeenCalledTimes(2)
  })

  it('une panne de la mesure ne casse jamais l achat', () => {
    capture.mockImplementationOnce(() => {
      throw new Error('boom')
    })
    flush.mockImplementationOnce(() => Promise.reject(new Error('hors ligne')))
    expect(() => trackPaywall('checkout_started', { plan: 'monthly', guest: true, trial: false, retry: false, source: 'credits' })).not.toThrow()
  })

  it('la déconnexion garde la plateforme', () => {
    phReset()
    expect(reset).toHaveBeenCalledTimes(1)
    expect(register).toHaveBeenLastCalledWith({ platform: 'mobile' })
  })

  it('un visiteur garde le même identifiant d un lancement à l autre', () => {
    const src = readFileSync('hooks/useAuth.ts', 'utf8')
    expect(src).toContain("else if (event === 'SIGNED_OUT') phReset()")
    expect(src.match(/phReset\(\)/g)).toHaveLength(1)
  })
})
