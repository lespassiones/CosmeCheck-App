/** Les cinq titres tournent, un produit garde le sien, et rien de faux ne s'affiche. */
const memory = new Map<string, string>()
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (k: string) => memory.get(k) ?? null),
    setItem: jest.fn(async (k: string, v: string) => void memory.set(k, v)),
  },
}))

import { FIRST_TURN, pickTitle, readTurn, withTitle, type TitleTruth, type TitleTurn } from '@/lib/offer/titleTurn'

const HERS: TitleTruth = { sorted: true, higher: true }

/** Ouvre des produits l'un après l'autre. */
function open(codes: string[], truth = HERS, from: TitleTurn = FIRST_TURN) {
  let turn = from
  const titles = codes.map((code) => {
    const title = pickTitle(turn, code, truth)
    turn = withTitle(turn, code, title)
    return title
  })
  return { titles, turn }
}

describe('le titre des alternatives', () => {
  it('un nouveau produit prend le suivant, puis on recommence', () => {
    expect(open(['a', 'b', 'c', 'd', 'e', 'f']).titles).toEqual([1, 2, 3, 4, 5, 1])
  })
  it('un produit rouvert garde le sien et ne fait pas avancer', () => {
    expect(open(['a', 'b', 'a', 'a', 'c', 'b']).titles).toEqual([1, 2, 1, 1, 3, 2])
  })
  it('rien d elle n a servi au tri : les titres 2 et 3 seulement', () => {
    expect(open(['a', 'b', 'c', 'd'], { sorted: false, higher: true }).titles).toEqual([2, 3, 2, 3])
  })
  it('pas mieux notées que le sien : jamais « Mieux pour toi »', () => {
    expect(open(['a', 'b', 'c', 'd', 'e'], { sorted: true, higher: false }).titles).toEqual([1, 2, 3, 5, 1])
  })
  it('elle retire son accord : un titre qui n est plus vrai s en va', () => {
    const { turn } = open(['a'])
    expect(pickTitle(turn, 'a', { sorted: false, higher: true })).toBe(2)
  })
  it('mémoire illisible : on repart du premier ; les plus anciens s oublient', () => {
    for (const raw of [null, '', '{', '[]', '{"next":9,"given":[]}', '{"next":2}']) expect(readTurn(raw)).toEqual(FIRST_TURN)
    const { turn } = open(Array.from({ length: 620 }, (_, i) => `p${i}`))
    expect(turn.given).toHaveLength(500)
    expect(readTurn(JSON.stringify(turn))).toEqual(turn)
  })
})

describe('sur le téléphone', () => {
  const start = () => {
    let m!: typeof import('@/lib/offer/titleTurn')
    jest.isolateModules(() => {
      m = jest.requireActual('@/lib/offer/titleTurn')
    })
    return m
  }
  it('garde les titres après un redémarrage, et repart de zéro après une déconnexion', async () => {
    const first = start()
    expect(first.currentTurn()).toBeNull()
    await first.loadTurn()
    first.rememberTitle('a', 1)
    first.rememberTitle('b', 2)

    const again = start()
    await again.loadTurn()
    expect(pickTitle(again.currentTurn()!, 'a', HERS)).toBe(1)
    expect(pickTitle(again.currentTurn()!, 'nouveau', HERS)).toBe(3)

    again.forgetTitles()
    expect(again.currentTurn()).toEqual(FIRST_TURN)
  })
})
