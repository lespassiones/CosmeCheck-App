import { isTrial } from '@/lib/reporting/trial'

const PRODUCTION = 'https://rogesnduejmqpxolhbif.supabase.co'
const phone = { dev: false, os: 'android', isDevice: true, names: ['SM-S918B', 'dm3qxxx'], server: PRODUCTION }

describe('nos essais se taisent, un vrai téléphone jamais', () => {
  it('la nuit du 01/01/2027 : émulateur Android, même avec une appli de production', () => {
    const names = ['sdk_gphone16k_x86_64', 'sdk_gphone16k_x86_64']
    expect(isTrial({ ...phone, isDevice: false, names })).toBe(true)
  })

  it('un vrai téléphone pris pour un émulateur par la bibliothèque continue d’alerter', () => {
    expect(isTrial({ ...phone, isDevice: false, names: ['JSN-L22', 'JSN-L22'] })).toBe(false)
    expect(isTrial({ ...phone, isDevice: false, names: [null, undefined] })).toBe(false)
  })

  it('une copie branchée à un serveur local se tait partout, même sur un vrai téléphone', () => {
    for (const server of ['http://10.0.2.2:55321', 'http://127.0.0.1:54321', 'http://localhost:54321', 'http://192.168.1.20:54321']) {
      expect(isTrial({ ...phone, server })).toBe(true)
    }
  })

  it('un vrai téléphone alerte, clé du magasin absente ou adresse du serveur vide comprises', () => {
    expect(isTrial(phone)).toBe(false)
    expect(isTrial({ ...phone, server: '' })).toBe(false)
    expect(isTrial({ ...phone, os: 'ios', names: ['iPhone 15', null] })).toBe(false)
    expect(isTrial({ ...phone, server: 'https://10.example.com' })).toBe(false)
  })

  it('le simulateur d’iPhone et le développement se taisent', () => {
    expect(isTrial({ ...phone, os: 'ios', isDevice: false, names: ['iPhone 16 Pro', null] })).toBe(true)
    expect(isTrial({ ...phone, dev: true })).toBe(true)
  })
})

describe('report.ts branche la règle sur Sentry', () => {
  const load = (device: { isDevice: boolean; modelName: string; productName: string }) => {
    jest.resetModules()
    const sentry = { init: jest.fn(), captureException: jest.fn(), captureMessage: jest.fn() }
    jest.doMock('@sentry/react-native', () => sentry, { virtual: true })
    jest.doMock('expo-device', () => device, { virtual: true })
    jest.doMock('react-native', () => ({ Platform: { OS: 'android' } }), { virtual: true })
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const report = require('@/lib/reporting/report') as typeof import('@/lib/reporting/report')
    report.initSentry()
    report.reportMessage('PAYWALL_SDK_UNAVAILABLE', { code: 'sans-cle' })
    report.reportError(new Error('essai'))
    return sentry
  }

  it('émulateur : rien ne part, partie native comprise', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const error = jest.spyOn(console, 'error').mockImplementation(() => {})
    const sentry = load({ isDevice: false, modelName: 'sdk_gphone16k_x86_64', productName: 'sdk_gphone16k_x86_64' })
    expect(sentry.init).toHaveBeenCalledWith(expect.objectContaining({ enabled: false, enableNative: false }))
    expect(sentry.captureMessage).not.toHaveBeenCalled()
    expect(sentry.captureException).not.toHaveBeenCalled()
    // L'essai garde quand même sa trace, dans le journal de l'appareil.
    expect(warn).toHaveBeenCalledTimes(1)
    expect(error).toHaveBeenCalledTimes(1)
    warn.mockRestore()
    error.mockRestore()
  })

  it('vrai téléphone : l’alerte part', () => {
    const sentry = load({ isDevice: true, modelName: 'SM-S918B', productName: 'dm3qxxx' })
    expect(sentry.init).toHaveBeenCalledWith(expect.objectContaining({ enabled: true, enableNative: true }))
    expect(sentry.captureMessage).toHaveBeenCalledTimes(1)
    expect(sentry.captureException).toHaveBeenCalledTimes(1)
  })
})

describe('posthog.ts branche la même règle sur la mesure', () => {
  const measure = (device: { isDevice: boolean; modelName: string; productName: string }) => {
    jest.resetModules()
    const posthog = { capture: jest.fn(), identify: jest.fn(), register: jest.fn(), flush: jest.fn(), reset: jest.fn() }
    jest.doMock('posthog-react-native', () => ({ PostHog: jest.fn(() => posthog) }), { virtual: true })
    jest.doMock('expo-device', () => device, { virtual: true })
    jest.doMock('react-native', () => ({ Platform: { OS: 'android' } }), { virtual: true })
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { phCapture, phIdentify } = require('@/lib/analytics/posthog') as typeof import('@/lib/analytics/posthog')
    phIdentify('6f1c2a7e')
    phCapture('lock_viewed', { source: 'replacement', place: 'top', case: 'below' })
    return posthog
  }

  it('émulateur : affiché, rien ne part', () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => {})
    const posthog = measure({ isDevice: false, modelName: 'sdk_gphone16k_x86_64', productName: 'sdk_gphone16k_x86_64' })
    expect(log).toHaveBeenCalledWith('[mesure]', 'lock_viewed', JSON.stringify({ source: 'replacement', place: 'top', case: 'below' }))
    expect(posthog.capture).not.toHaveBeenCalled()
    expect(posthog.identify).not.toHaveBeenCalled()
    log.mockRestore()
  })

  it('vrai téléphone : compté', () => {
    const posthog = measure({ isDevice: true, modelName: 'SM-S918B', productName: 'dm3qxxx' })
    expect(posthog.identify).toHaveBeenCalledTimes(1)
    expect(posthog.capture).toHaveBeenCalledWith('lock_viewed', expect.objectContaining({ place: 'top', case: 'below' }))
  })
})
