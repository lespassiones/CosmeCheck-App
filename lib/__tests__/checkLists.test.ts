/**
 * Un score recalculé en silence à l'ouverture d'une fiche (01/01/2027 : 82 % sur la fiche,
 * encore 70 % dans la routine) : tous les écrans relisent le nouveau nombre.
 */
import { QueryClient } from '@tanstack/react-query'

import { changesLists, invalidateAfterCheck } from '@/lib/analysis/invalidateLists'
import { CHECKED_PRODUCTS_KEY } from '@/lib/offer/keys'

it('un score prêt prévient les autres écrans, même recalculé en silence', () => {
  expect(changesLists('ready', true)).toBe(true)
  expect(changesLists('ready', false)).toBe(true)
  expect(changesLists('locked', false)).toBe(true)
  expect(changesLists('locked', true)).toBe(false)
  expect(changesLists('error', true)).toBe(false)
})

it('la routine et les scores gardés sont à relire', () => {
  const client = new QueryClient()
  const keys = [['routine', 'u'], [CHECKED_PRODUCTS_KEY, 'u']]
  keys.forEach((k) => client.setQueryData(k, []))
  invalidateAfterCheck(client)
  expect(keys.map((k) => client.getQueryState(k)?.isInvalidated)).toEqual([true, true])
  client.clear()
})
