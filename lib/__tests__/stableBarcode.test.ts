/**
 * Lecture stable d'un code-barres et « une seule recherche compte ».
 *
 * Les codes sont ceux du relevé du 31/12/2026 : de vraies lectures fausses de la
 * caméra, suivies du vrai code du produit une ou deux secondes plus tard.
 */
import { createLatestLookup } from '@/lib/scan/latestLookup'
import {
  STABLE_READ_WINDOW_MS,
  STRUGGLE_AFTER_MS,
  STRUGGLE_FORGET_MS,
  createStableBarcodeReader,
} from '@/lib/scan/stableBarcode'

const EVOLUDERM = '3760100681192'
const CADUM = '3600551187303'

/** Joue une suite de lectures et rend celles que le lecteur accepte. */
function accepted(reads: [code: string, at: number][], windowMs?: number): (string | null)[] {
  const reader = createStableBarcodeReader(windowMs)
  return reads.map(([code, at]) => reader.read(code, at))
}

describe('createStableBarcodeReader', () => {
  it("n'accepte pas une lecture seule", () => {
    expect(accepted([[EVOLUDERM, 0]])).toEqual([null])
  })

  it('accepte à la deuxième lecture identique de suite', () => {
    expect(accepted([[EVOLUDERM, 0], [EVOLUDERM, 33]])).toEqual([null, EVOLUDERM])
  })

  it('ignore les lectures fausses qui précèdent le vrai code (relevé réel)', () => {
    expect(
      accepted([
        ['8794100183412', 0],
        ['9790200183412', 900],
        [EVOLUDERM, 1800],
        [EVOLUDERM, 1840],
      ]),
    ).toEqual([null, null, null, EVOLUDERM])
    expect(accepted([['545111188303', 0], [CADUM, 1000], [CADUM, 1035]])).toEqual([null, null, CADUM])
    expect(accepted([['6590720746530', 0], ['8590790703530', 40]])).toEqual([null, null])
  })

  it('repart de zéro quand une autre lecture se glisse entre les deux', () => {
    expect(
      accepted([
        [EVOLUDERM, 0],
        ['8794100183412', 30],
        [EVOLUDERM, 60],
        [EVOLUDERM, 90],
      ]),
    ).toEqual([null, null, null, EVOLUDERM])
  })

  it("laisse passer la deuxième lecture d'un téléphone immobile (retenue de 500 ms d'expo-camera)", () => {
    expect(STABLE_READ_WINDOW_MS).toBeGreaterThan(700)
    expect(accepted([[EVOLUDERM, 0], [EVOLUDERM, 520]])).toEqual([null, EVOLUDERM])
    expect(accepted([[EVOLUDERM, 0], [EVOLUDERM, 700]])).toEqual([null, EVOLUDERM])
  })

  it('refuse deux lectures trop éloignées, puis accepte la suivante', () => {
    const late = STABLE_READ_WINDOW_MS + 1
    expect(accepted([[EVOLUDERM, 0], [EVOLUDERM, late], [EVOLUDERM, late + 30]])).toEqual([
      null,
      null,
      EVOLUDERM,
    ])
    // Borne comprise.
    expect(accepted([[EVOLUDERM, 0], [EVOLUDERM, STABLE_READ_WINDOW_MS]])).toEqual([null, EVOLUDERM])
  })

  it('rend encore le code tant qu’il reste dans le cadre', () => {
    expect(accepted([[EVOLUDERM, 0], [EVOLUDERM, 30], [EVOLUDERM, 60], [EVOLUDERM, 90]])).toEqual([
      null,
      EVOLUDERM,
      EVOLUDERM,
      EVOLUDERM,
    ])
  })

  it("supporte une horloge qui recule, et n'accepte jamais une lecture vide", () => {
    expect(accepted([[EVOLUDERM, 5000], [EVOLUDERM, 100], [EVOLUDERM, 130]])).toEqual([null, null, EVOLUDERM])
    expect(accepted([['', 0], ['', 10], ['', 20]])).toEqual([null, null, null])
  })

  it('oublie la dernière lecture après reset (retour sur l’écran)', () => {
    const reader = createStableBarcodeReader()
    reader.read(EVOLUDERM, 0)
    reader.reset()
    expect(reader.read(EVOLUDERM, 30)).toBeNull()
    expect(reader.read(EVOLUDERM, 60)).toBe(EVOLUDERM)
  })

  it('deux lecteurs ne partagent rien', () => {
    const a = createStableBarcodeReader()
    const b = createStableBarcodeReader()
    a.read(EVOLUDERM, 0)
    expect(b.read(EVOLUDERM, 10)).toBeNull()
  })
})

/**
 * 26 lectures fausses et leur vrai code, scans des 27 et 31/12/2026 (les deux autres du relevé sont des morceaux de code)
 * (deux confirmées par une photo du flacon, les autres déduites du scan voisin).
 * Toutes ont une clé de contrôle juste : la caméra ne les écarte pas d'elle-même.
 */
const MISREADS: [read: string, real: string][] = [
  ['560460716717', '3564700716717'],
  ['3574665853655', '3574661853611'],
  ['604593582471', '3600523582471'],
  ['6434520158318', '3450970158312'],
  ['3616305024398', '3616305924308'],
  ['045944366560', '4005900368560'],
  ['045900483966', '4005900148544'],
  ['3534665853611', '3574661853611'],
  ['6594740003390', '3564700206690'],
  ['6590720746530', '3564700746530'],
  ['8590790703530', '3564700746530'],
  ['9712581471704', '8720181471704'],
  ['545111188303', '3600551187303'],
  ['181821763197', '8718951763197'],
  ['727371706149', '8718951706149'],
  ['745351801912', '8718951801912'],
  ['044422550132', '3045206501453'],
  ['3045202757588', '3045206501958'],
  ['7003521013040', '8003520013040'],
  ['495804706010', '3450601029011'],
  ['3564700713662', '3564700726662'],
  ['9790200183412', '3760100183412'],
  ['8794100183412', '3760100183412'],
  ['3308843677845', '3564706677845'],
  ['3571849030567', '3331849030567'],
  ['6357820048519', '3337875548519'],
]
/** Lues une seule fois, entre deux vrais scans, sans produit voisin net. */
const ORPHANS = ['000950074069', '6967499581622', '679372680587', '6009924420110', '2493901465906', '24056540']

describe('les vraies lectures fausses du 27 et du 31/12/2026', () => {
  it.each(MISREADS)('%s est écarté, %s est accepté', (wrong, real) => {
    expect(wrong).not.toBe(real)
    expect(accepted([[wrong, 0], [real, 40], [real, 75]])).toEqual([null, null, real])
    // Le faux code se glisse aussi APRÈS la première bonne lecture.
    expect(accepted([[real, 0], [wrong, 33], [real, 66], [real, 99]])).toEqual([null, null, null, real])
  })

  it('deux faux codes différents pour le même flacon ne se confirment pas entre eux', () => {
    const reader = createStableBarcodeReader()
    const real = '3760100183412'
    expect(reader.read('8794100183412', 0)).toBeNull()
    expect(reader.read('9790200183412', 900)).toBeNull()
    expect(reader.read(real, 1800)).toBeNull()
    expect(reader.read(real, 1840)).toBe(real)
    expect(reader.tally()).toEqual({ reads: 4, contradictions: 2, helped: false })
  })

  it.each(ORPHANS)('%s, lu une seule fois, ne part jamais au serveur', (code) => {
    const reader = createStableBarcodeReader()
    expect(reader.read(code, 0)).toBeNull()
    expect(reader.struggling(STRUGGLE_AFTER_MS)).toBe(true)
  })
})

describe('« Approche un peu »', () => {
  it('attend quelques secondes, puis disparaît dès que le code est lu', () => {
    const reader = createStableBarcodeReader()
    expect(reader.struggling(0)).toBe(false)
    reader.read('8794100183412', 0)
    expect(reader.struggling(STRUGGLE_AFTER_MS - 1)).toBe(false)
    reader.read('9790200183412', 2000)
    expect(reader.struggling(STRUGGLE_AFTER_MS)).toBe(true)
    reader.read(EVOLUDERM, 3000)
    expect(reader.struggling(3010)).toBe(true)
    expect(reader.read(EVOLUDERM, 3040)).toBe(EVOLUDERM)
    expect(reader.struggling(9000)).toBe(false)
    expect(reader.tally()).toEqual({ reads: 4, contradictions: 2, helped: true })
  })

  it('ne reste pas affiché quand plus rien n est lu, et une vieille lecture ne le déclenche pas', () => {
    const reader = createStableBarcodeReader()
    reader.read('8794100183412', 0)
    expect(reader.struggling(STRUGGLE_FORGET_MS)).toBe(true)
    expect(reader.struggling(STRUGGLE_FORGET_MS + 1)).toBe(false)
    // Dix secondes plus tard, une bonne lecture : on ne dit pas « approche » tout de suite.
    reader.read(EVOLUDERM, 10000)
    expect(reader.struggling(10010)).toBe(false)
    expect(reader.read(EVOLUDERM, 10040)).toBe(EVOLUDERM)
    expect(reader.tally()).toEqual({ reads: 2, contradictions: 0, helped: false })
  })

  it('rien à dire après un reset', () => {
    const reader = createStableBarcodeReader()
    reader.read(EVOLUDERM, 0)
    reader.reset()
    expect(reader.struggling(STRUGGLE_AFTER_MS)).toBe(false)
  })
})

describe('décompte des lectures (mesure, sans le code)', () => {
  it('ne compte pas les relectures du produit déjà affiché', () => {
    const reader = createStableBarcodeReader()
    reader.read(EVOLUDERM, 0)
    reader.read(EVOLUDERM, 30)
    for (let t = 60; t < 3000; t += 30) expect(reader.read(EVOLUDERM, t)).toBe(EVOLUDERM)
    expect(reader.tally()).toEqual({ reads: 2, contradictions: 0, helped: false })
    // Le produit suivant repart de zéro.
    expect(reader.read(CADUM, 3030)).toBeNull()
    expect(reader.read(CADUM, 3060)).toBe(CADUM)
    expect(reader.tally()).toEqual({ reads: 2, contradictions: 0, helped: false })
  })

  it('ne rend jamais le code', () => {
    const reader = createStableBarcodeReader()
    reader.read(EVOLUDERM, 0)
    reader.read(EVOLUDERM, 30)
    expect(JSON.stringify(reader.tally())).not.toContain(EVOLUDERM)
  })
})

describe('createLatestLookup', () => {
  it('la réponse du seul code cherché compte, une seule fois', () => {
    const lookups = createLatestLookup()
    const turn = lookups.start(EVOLUDERM)
    expect(turn).not.toBeNull()
    expect(lookups.settle(turn as number)).toBe(true)
    expect(lookups.settle(turn as number)).toBe(false)
  })

  it('un autre code prend la place : la réponse du premier est ignorée', () => {
    const lookups = createLatestLookup()
    const wrong = lookups.start('545111188303') as number
    const right = lookups.start(CADUM) as number
    expect(lookups.settle(wrong)).toBe(false)
    expect(lookups.settle(right)).toBe(true)
  })

  it('la réponse tardive du premier reste ignorée après celle du second', () => {
    const lookups = createLatestLookup()
    const wrong = lookups.start('545111188303') as number
    const right = lookups.start(CADUM) as number
    expect(lookups.settle(right)).toBe(true)
    expect(lookups.settle(wrong)).toBe(false)
  })

  it('ne relance pas le code déjà cherché', () => {
    const lookups = createLatestLookup()
    const turn = lookups.start(EVOLUDERM) as number
    expect(lookups.start(EVOLUDERM)).toBeNull()
    expect(lookups.settle(turn)).toBe(true)
  })

  it('deux codes dans le cadre ne se remplacent pas sans fin', () => {
    const lookups = createLatestLookup()
    lookups.start(EVOLUDERM)
    const second = lookups.start(CADUM) as number
    // Le premier est relu : il a déjà été remplacé, le second garde sa place.
    expect(lookups.start(EVOLUDERM)).toBeNull()
    expect(lookups.start(CADUM)).toBeNull()
    expect(lookups.settle(second)).toBe(true)
    // La réponse est affichée : le premier peut être cherché de nouveau.
    expect(lookups.start(EVOLUDERM)).not.toBeNull()
  })

  it('après cancel, la réponse en attente ne compte plus et le même code peut repartir', () => {
    const lookups = createLatestLookup()
    const left = lookups.start(EVOLUDERM) as number
    expect(lookups.cancel()).toBe(true)
    expect(lookups.settle(left)).toBe(false)
    const back = lookups.start(EVOLUDERM) as number
    expect(back).not.toBe(left)
    expect(lookups.settle(left)).toBe(false)
    expect(lookups.settle(back)).toBe(true)
  })

  it("cancel dit s'il restait une recherche en cours", () => {
    const lookups = createLatestLookup()
    expect(lookups.cancel()).toBe(false)
    const turn = lookups.start(EVOLUDERM) as number
    expect(lookups.settle(turn)).toBe(true)
    // Réponse déjà affichée : plus rien à abandonner.
    expect(lookups.cancel()).toBe(false)
    lookups.start(CADUM)
    expect(lookups.cancel()).toBe(true)
    expect(lookups.cancel()).toBe(false)
  })
})
