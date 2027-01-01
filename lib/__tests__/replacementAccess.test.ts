/** La porte des remplaçants : un seul offert, jamais tout ouvert par erreur. */
import { ALL_REPLACEMENTS } from '@/lib/offer/rules'
import { accessCode, localAccess, madeBefore, openedReplacements, readAccess, withOpened } from '@/lib/offer/replacementAccess'

describe('réponse du serveur', () => {
  it.each([
    [{ ok: true, access: 'all', why: 'premium' }, 'all'],
    [{ ok: true, access: 'all', why: 'open' }, 'all'],
    [{ ok: true, access: 'one', why: 'claimed' }, 'one'],
    [{ ok: true, access: 'one', why: 'already' }, 'one'],
    [{ ok: true, access: 'none', why: 'free_available' }, 'free'],
    [{ ok: true, access: 'none', why: 'used' }, 'none'],
  ])('%j', (data, expected) => {
    expect(readAccess(data)).toBe(expected)
  })

  it('illisible : la mémoire du profil décide, rien ne s ouvre', () => {
    for (const data of [null, undefined, '', {}, { ok: false, error: 'invalid_ean' }, { ok: true, access: 'tout' }]) {
      expect(readAccess(data)).toBeNull()
    }
  })
})

describe('serveur muet', () => {
  const ask = (opened: string[], over: Partial<Parameters<typeof localAccess>[0]> = {}) =>
    localAccess({ premium: false, offered: 1, opened, ean: '3141380054911', ...over })

  it('rien pris encore : le sien l attend, fermé', () => expect(ask([])).toBe('free'))
  it('pris sur ce produit : il reste ouvert', () => expect(ask(['3141380054911'])).toBe('one'))
  it('pris ailleurs : fermé', () => expect(ask(['3600542663199'])).toBe('none'))
  it('Premium, ou verrou retiré à distance : tout', () => {
    expect(ask(['3600542663199'], { premium: true })).toBe('all')
    expect(ask(['3600542663199'], { offered: ALL_REPLACEMENTS })).toBe('all')
  })
  it('aucun offert : fermé', () => expect(ask([], { offered: 0 })).toBe('none'))
  it('un code court est le même produit', () => {
    const opened = withOpened([], '30159839')
    expect(opened).toEqual(['0000030159839'])
    expect(ask(opened, { ean: '30159839' })).toBe('one')
    expect(withOpened(opened, '0000030159839')).toHaveLength(1)
  })
})

it('mémoire abîmée : vide, jamais un plantage', () => {
  for (const prefs of [null, undefined, {}, { replacements: 'x' }, { replacements: [1, null] }]) {
    expect(openedReplacements(prefs)).toEqual([])
  }
  expect(openedReplacements({ replacements: ['1'] })).toEqual(['1'])
})

describe('le code d un produit', () => {
  it('son code-barres, toujours écrit pareil', () => {
    expect(accessCode('3141380054911', 'x')).toBe('3141380054911')
    expect(accessCode('30159839', 'x')).toBe('0000030159839')
  })
  it('sans code-barres : 13 chiffres à lui, qu aucun produit vendu ne porte', () => {
    const a = accessCode(null, 'f3b0c0de-0000-4000-8000-000000000001')
    const b = accessCode(null, 'f3b0c0de-0000-4000-8000-000000000002')
    expect(a).toMatch(/^2\d{12}$/)
    expect(a).not.toBe(b)
    expect(accessCode('', 'f3b0c0de-0000-4000-8000-000000000001')).toBe(a)
  })
})

describe('analyse d avant la nouvelle règle', () => {
  const prefs = { offer_since: '2027-01-02T09:00:00.000Z' }
  it('avant : ouverte ; après : la règle', () => {
    expect(madeBefore(prefs, '2026-12-20T10:00:00.000Z')).toBe(true)
    expect(madeBefore(prefs, '2027-01-02T09:00:01.000Z')).toBe(false)
  })
  it('une date manque ou est abîmée : rien ne s ouvre par erreur', () => {
    for (const p of [null, {}, { offer_since: 12 }, { offer_since: 'hier' }]) expect(madeBefore(p, '2026-12-20T10:00:00.000Z')).toBe(false)
    for (const d of [null, undefined, '', 'hier']) expect(madeBefore(prefs, d)).toBe(false)
  })
})
