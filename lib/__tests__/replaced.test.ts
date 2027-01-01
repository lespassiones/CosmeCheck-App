/** Un produit remplacé dans sa routine n'est plus « à remplacer », et y revient si elle annule. */
import { buildBilan, type CheckedProduct } from '@/lib/offer/bilan'
import { readOfferPerson } from '@/lib/offer/person'
import { productKey, readReplaced, withReplaced } from '@/lib/offer/replaced'

const p = (key: string, score: number): CheckedProduct => ({ key, brand: null, name: key, imageUrl: null, score })
const mine = [p('a', 39), p('b', 60), p('c', 0), p('d', 82)]
const counts = (preferences: unknown, checked = mine) => {
  const { keep, replace } = readOfferPerson(preferences, { firstName: null, checked }).bilan
  return [keep, replace]
}

it('remplacé, il sort du compte ; annulé, il y revient', () => {
  expect(counts({})).toEqual([1, 3])
  const after = withReplaced({}, { out: 'a', back: 'neuf' })
  expect(counts(after)).toEqual([1, 2])
  expect(counts(withReplaced(after, { back: 'a' }))).toEqual([1, 3])
})

it('le remplaçant compte à garder une fois vérifié, à 70 ou plus', () => {
  const after = withReplaced({}, { out: 'a', back: 'neuf' })
  expect(counts(after, [p('neuf', 89), ...mine])).toEqual([2, 2])
  expect(counts(after, [p('neuf', 55), ...mine])).toEqual([1, 3])
})

it('son score reste connu : l historique le montre encore', () => {
  const person = readOfferPerson(withReplaced({}, { out: 'a' }), { firstName: null, checked: mine })
  expect(person.scored.map((c) => c.key)).toEqual(['a', 'b', 'c', 'd'])
})

it('remplacer puis remettre l ancien à la main ne laisse aucune trace de lui', () => {
  const after = withReplaced({ replaced: ['x'] }, { out: 'a', back: 'b' })
  expect(withReplaced(after, { out: 'b', back: 'a' }).replaced).toEqual(['x', 'b'])
  expect(readReplaced({ replaced: 'abîmé' })).toEqual([])
})

it('tout était vérifié : on ne redemande pas de scanner', () => {
  expect(buildBilan(mine, 4, ['a'])).toMatchObject({ replace: 2, left: 0 })
  expect(buildBilan(mine, 6, ['a'])).toMatchObject({ replace: 2, left: 3 })
})

it('la clé : le code-barres sur 13 chiffres, sinon l analyse', () => {
  expect(productKey({ analysisId: 'z', ean: '30159839' })).toBe('0000030159839')
  expect(productKey({ analysisId: 'z', ean: null })).toBe('z')
})
