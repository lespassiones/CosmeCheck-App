/** La porte des remplaçants : un seul offert, jamais tout ouvert par erreur. */
import { ALL_REPLACEMENTS } from '@/lib/offer/rules'
import { localAccess, openedReplacements, readAccess, withOpened } from '@/lib/offer/replacementAccess'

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
