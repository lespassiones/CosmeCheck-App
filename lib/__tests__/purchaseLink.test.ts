/** Achat avant le compte : qui a payé n'est jamais perdu, jamais renvoyé au paywall. */
import { PENDING_MAX_MS, linkStep, parsePending } from '@/lib/paywall/purchaseLink'
import { decideFromSubscriber } from '../../supabase/functions/_shared/rcSubscriber'

const NOW = Date.parse('2026-12-12T18:00:00Z')
const pending = { at: NOW - 60_000 }

describe('linkStep', () => {
  it('Premium confirmé par le serveur : terminé', () => {
    expect(linkStep({ pending, entitled: true, server: { premium: true }, now: NOW })).toBe('linked')
  })
  it('serveur muet (réseau) : on réessaie, même achat ancien', () => {
    const old = { at: NOW - 2 * PENDING_MAX_MS }
    expect(linkStep({ pending, entitled: true, server: null, now: NOW })).toBe('retry')
    expect(linkStep({ pending: old, entitled: false, server: null, now: NOW })).toBe('retry')
  })
  it('payé mais pas encore vu par RevenueCat : on réessaie', () => {
    const server = { premium: false, reason: 'aucun_achat' }
    expect(linkStep({ pending, entitled: true, server, now: NOW })).toBe('retry')
    expect(linkStep({ pending, entitled: false, server, now: NOW })).toBe('retry')
  })
  it('achat de test Apple : accès par le magasin, sans insister', () => {
    expect(linkStep({ pending, entitled: true, server: { premium: false, reason: 'bac_a_sable' }, now: NOW })).toBe('sandbox')
  })
  it("note ancienne que personne ne confirme : abandonnée", () => {
    const server = { premium: false, reason: 'expire' }
    expect(linkStep({ pending: { at: NOW - PENDING_MAX_MS - 1 }, entitled: false, server, now: NOW })).toBe('nothing')
  })
  it('note abîmée = pas de note', () => {
    expect(parsePending('{')).toBeNull()
    expect(parsePending('{"at":"x"}')).toBeNull()
    expect(parsePending('{"at":5}')).toEqual({ at: 5 })
  })
})

const subscriber = (ent: object, sub: object = {}) => ({
  subscriber: {
    entitlements: { premium: { product_identifier: 'premium_yearly', expires_date: '2027-12-12T18:00:00Z', ...ent } },
    subscriptions: { premium_yearly: { is_sandbox: false, period_type: 'normal', ...sub } },
  },
})

describe('decideFromSubscriber', () => {
  it('abonnement en cours : Premium, avec sa date de fin', () => {
    const d = decideFromSubscriber(subscriber({}), NOW)
    expect(d.active).toBe(true)
    expect(d.patch).toEqual({ subscription_status: 'active', current_period_end: '2027-12-12T18:00:00.000Z', trial_end: null })
  })
  it('résilié mais période payée : garde son accès', () => {
    const d = decideFromSubscriber(subscriber({}, { unsubscribe_detected_at: '2026-12-12T17:00:00Z' }), NOW)
    expect(d.active).toBe(true)
    expect(d.patch?.subscription_status).toBe('cancel_at_period_end')
  })
  it('expiré, remboursé, de test ou absent : rien', () => {
    expect(decideFromSubscriber(subscriber({ expires_date: '2026-12-01T00:00:00Z' }), NOW).reason).toBe('expire')
    expect(decideFromSubscriber(subscriber({}, { refunded_at: '2026-12-12T17:00:00Z' }), NOW).active).toBe(false)
    expect(decideFromSubscriber(subscriber({}, { is_sandbox: true }), NOW).reason).toBe('bac_a_sable')
    expect(decideFromSubscriber({ subscriber: { entitlements: {} } }, NOW).reason).toBe('aucun_achat')
    expect(decideFromSubscriber(null, NOW).active).toBe(false)
  })
  it('délai de grâce du magasin : accès conservé', () => {
    const d = decideFromSubscriber(subscriber({ expires_date: '2026-12-12T00:00:00Z', grace_period_expires_date: '2026-12-20T00:00:00Z' }), NOW)
    expect(d.active).toBe(true)
  })
})
