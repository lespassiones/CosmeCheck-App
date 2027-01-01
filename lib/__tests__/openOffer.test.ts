/** La porte vers l'offre porte toujours sa raison, et rien d'autre que des nombres. */
const push = jest.fn()
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => push(...a) } }), { virtual: true })

import { readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'

import { PAYWALL_SOURCES } from '@/lib/analytics/events'
import { REPLACEMENT_KINDS, offerHref, openOffer, readOffer } from '@/lib/offer/openOffer'

describe('ouvrir l offre', () => {
  it('garde la raison et les nombres de l écran d où l on vient', () => {
    openOffer('replacement', { count: 4 })
    expect(push).toHaveBeenLastCalledWith({ pathname: '/offre', params: { source: 'replacement', count: '4' } })
    expect(readOffer({ source: 'history', count: '12', below: '4' })).toEqual({ source: 'history', count: 12, below: 4 })
  })

  it('ce que les remplaçants ont de plus que le sien arrive entier, et rien d autre', () => {
    for (const kind of REPLACEMENT_KINDS) expect(readOffer(offerHref('replacement', { count: 4, kind }).params).kind).toBe(kind)
    expect(offerHref('replacement', { count: 4 }).params).not.toHaveProperty('kind')
    for (const kind of [undefined, '', 'parfait', ['also']]) expect(readOffer({ source: 'replacement', kind }).kind).toBeUndefined()
  })

  it.each(PAYWALL_SOURCES)('la raison %s se relit telle quelle', (source) => {
    expect(readOffer(offerHref(source).params).source).toBe(source)
  })

  it('un vieux lien ou une notification sans raison ne casse rien', () => {
    expect(readOffer({})).toEqual({ source: 'profile', count: undefined, below: undefined })
    expect(readOffer({ source: 'app', count: 'abc', below: '-2' })).toEqual({ source: 'profile', count: undefined, below: undefined })
    expect(readOffer({ source: ['credits'], count: ['3'] })).toEqual({ source: 'profile', count: undefined, below: undefined })
  })

  it('aucun écran n ouvre l offre sans dire pourquoi', () => {
    const files: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name)
        if (statSync(path).isDirectory()) {
          if (name !== '__tests__') walk(path)
        } else if (/\.tsx?$/.test(name)) files.push(path)
      }
    }
    for (const dir of ['app', 'components', 'hooks', 'lib']) walk(dir)
    const direct = files.filter((f) => /ROUTES\.OFFRE\.INDEX/.test(readFileSync(f, 'utf8')) && !f.endsWith('openOffer.ts'))
    expect(direct).toEqual([])
  })
})
