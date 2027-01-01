/** La page d'un produit de sa routine : quoi montrer, ce qui reste caché, et le gain sur la note. */
import { cleanEvent } from '@/lib/analytics/events'
import type { ReplacementAccess } from '@/lib/offer/replacementAccess'
import type { SwapSearch } from '@/lib/offer/swapList'
import { ROUTINE_ITEM } from '@/lib/offer/words'
import type { BetterProduct } from '@/lib/onboarding/alternative'
import { computeRoutineMetrics, type Frequency, type RoutineProduct } from '@/lib/routine/engine'
import { itemSwap } from '@/lib/routine/itemSwap'
import { noteText } from '@/lib/routine/note'
import { swapGain } from '@/lib/routine/swapGain'

jest.mock('@/lib/supabase/client', () => ({ db: jest.fn(), supabase: {} }))

const alt = (name: string, score: number, more: Partial<BetterProduct> = {}): BetterProduct => ({
  ean: `ean-${name}`, brand: 'Avène', name, imageUrl: null, score, label: '', tone: 'vert', goodPoints: [], promise: null, sure: true, note: 17, ...more,
})
const read = (...list: BetterProduct[]): SwapSearch => ({ kind: 'read', list, noShelf: false })
const LIST = read(alt('Secret', 95), alt('Deuxième', 90))
const see = (p: { score?: number | null; search?: SwapSearch; access?: ReplacementAccess | null; given?: string; sure?: boolean; mine?: string[] }) =>
  itemSwap({
    ask: { code: 'p', score: p.score === undefined ? 39 : p.score, search: p.search ?? LIST, access: p.access === undefined ? 'none' : p.access, given: p.given ?? null },
    sure: p.sure ?? true,
    inRoutine: new Set(p.mine ?? []),
  })

describe('ce que montre la page', () => {
  it('fermée : ni nom, ni marque, ni code ne sortent', () => {
    for (const access of ['none', 'free'] as const) {
      const shown = see({ access })
      expect(shown).toMatchObject({ kind: 'closed', face: { score: 95, note: 17 } })
      expect(JSON.stringify(shown)).not.toMatch(/Secret|Avène|ean-/)
    }
  })
  it('son alternative offerte est à ce produit : la même reste nette', () => {
    expect(see({ access: 'one', given: 'ean-Deuxième' })).toMatchObject({ kind: 'open', offered: true, product: { name: 'Deuxième' } })
  })
  it('offerte et déjà dans sa routine : on n en ouvre pas une deuxième', () => {
    expect(see({ access: 'one', given: 'ean-Secret', mine: ['ean-Secret'] })).toMatchObject({ kind: 'open', product: { name: 'Secret' } })
  })
  it('Premium : la meilleure, nette', () => {
    expect(see({ access: 'all' })).toMatchObject({ kind: 'open', offered: false, product: { name: 'Secret' } })
  })
  it('jamais un produit déjà dans sa routine', () => {
    expect(see({ access: 'all', mine: ['ean-Secret'] })).toMatchObject({ product: { name: 'Deuxième' } })
    expect(see({ access: 'all', mine: ['ean-Secret', 'ean-Deuxième'] })).toEqual({ kind: 'already' })
  })
  it('à 70 et plus : garde-le, seulement si c est vérifié', () => {
    expect(see({ score: 70 })).toEqual({ kind: 'keep' })
    expect(see({ score: 70, sure: false })).toEqual({ kind: 'silent' })
    expect(see({ score: 69 }).kind).toBe('closed')
  })
  it('les autres cas', () => {
    expect(see({ score: null })).toEqual({ kind: 'silent' })
    expect(see({ search: read() })).toEqual({ kind: 'none' })
    expect(see({ search: { kind: 'read', list: [], noShelf: true } })).toEqual({ kind: 'shelf' })
    expect(see({ search: { kind: 'unread' } })).toEqual({ kind: 'unread' })
    expect(see({ search: { kind: 'loading' } })).toEqual({ kind: 'loading' })
    // On ne sait pas encore si c'est ouvert : ni flou, ni net.
    expect(see({ access: null })).toEqual({ kind: 'loading' })
  })
})

describe('ce que ça change dans la note de sa routine', () => {
  const product = (id: string, score: number | null, frequency: Frequency = 'daily'): RoutineProduct => ({
    id, name: id, frequency, score, result: { items: [], counts: {} } as unknown as RoutineProduct['result'],
  })
  const routine = [product('a', 6), product('b', 16), product('c', 12, 'weekly')]
  const swapped = (id: string, note: number, frequency: Frequency) =>
    computeRoutineMetrics(routine.map((p) => (p.id === id ? { ...p, score: note, frequency } : p))).exposureScore

  it('les deux nombres sont ceux de l onglet, avant et après', () => {
    const gain = swapGain({ products: routine, id: 'a', frequency: 'daily', note: 17 })!
    expect(noteText(gain.from)).toBe(noteText(computeRoutineMetrics(routine).exposureScore))
    expect(noteText(gain.to)).toBe(noteText(swapped('a', 17, 'daily')))
  })
  it('suit la fréquence choisie', () => {
    const daily = swapGain({ products: routine, id: 'a', frequency: 'daily', note: 17 })!
    const monthly = swapGain({ products: routine, id: 'a', frequency: 'monthly', note: 17 })!
    expect(monthly.to - monthly.from).toBeLessThan(daily.to - daily.from)
    expect(noteText(monthly.from)).toBe(noteText(swapped('a', 6, 'monthly')))
  })
  it('rien sous 0,1, rien si elle baisse, rien sans note', () => {
    const near = [product('a', 11.14), product('b', 11.14)]
    expect(swapGain({ products: near, id: 'a', frequency: 'daily', note: 11.3 })).toBeNull()
    expect(swapGain({ products: near, id: 'a', frequency: 'daily', note: 11.34 })).not.toBeNull()
    expect(swapGain({ products: routine, id: 'b', frequency: 'daily', note: 15 })).toBeNull()
    expect(swapGain({ products: routine, id: 'a', frequency: 'daily', note: null })).toBeNull()
    expect(swapGain({ products: [product('a', null)], id: 'a', frequency: 'daily', note: 17 })).toBeNull()
    expect(swapGain({ products: routine, id: 'absent', frequency: 'daily', note: 17 })).toBeNull()
  })
})

describe('les mots et la mesure', () => {
  it('sans accord santé, jamais « ta peau »', () => {
    const ticks = ROUTINE_ITEM.ticks({ avoided: null, helps: null, skin: 'ta peau mixte', personal: false })
    expect(ticks).toEqual(['Même usage que le tien'])
  })
  it('trois faits au plus', () => {
    expect(ROUTINE_ITEM.ticks({ avoided: ['parfum', 'alcool'], helps: 'tes boutons', skin: 'ta peau mixte', personal: true })).toEqual([
      'Sans parfum ni alcool', 'Un bon ingrédient pour tes boutons', 'Vérifié pour ta peau mixte',
    ])
  })
  it('chaque geste part, sans un mot du produit', () => {
    for (const action of ['promise', 'promise_again', 'sheet', 'alternative']) {
      expect(cleanEvent('routine_product_tapped', { action })!.problems).toEqual([])
    }
    expect(cleanEvent('lock_tapped', { source: 'replacement', place: 'routine', case: 'below' })!.problems).toEqual([])
    expect(cleanEvent('check_started', { from: 'routine' })!.problems).toEqual([])
  })
})
