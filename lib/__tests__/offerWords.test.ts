/** Les mots de la fiche : accordés, comptés, et « pour toi » seulement avec son accord. */
import { DEFAULT_RULES } from '@/lib/offer/rules'
import * as W from '@/lib/offer/words'

const NB = String.fromCharCode(0xa0)
const plain = (t: string) => t.split(NB).join(' ')

describe('vérifier', () => {
  it('sa peau, son souci et ce qu elle évite', () => {
    expect(W.checkLine({ hair: false, mine: 'ta peau sèche', concerns: 'tes rougeurs', avoids: true })).toBe(
      'Perle lit sa liste pour ta peau sèche, tes rougeurs, et cherche ce que tu évites.',
    )
    expect(W.checkLine({ hair: false, mine: null, concerns: null, avoids: false })).toBe('Perle lit sa liste pour ta peau.')
    expect(W.checkLine({ hair: true, mine: null, concerns: null, avoids: false })).toBe('Perle lit sa liste pour tes cheveux.')
  })
  it('les réponses qui restent', () => {
    expect(plain(W.answersLeftLine(2, 'weekly'))).toBe('Il te reste 2 réponses de Perle cette semaine')
    expect(plain(W.answersLeftLine(1, 'daily'))).toBe("Il te reste 1 réponse de Perle aujourd'hui")
  })
  it('les points à regarder, comptés', () => {
    expect(W.pointsLine(2, false)).toBe('points à regarder pour ta peau')
    expect(W.pointsLine(1, true)).toBe('point à regarder pour tes cheveux')
    expect([0, 1, 2].map(W.pointsButton)).toEqual(['Le vérifier maintenant', 'Voir lequel', 'Voir lesquels'])
  })
  it('une abonnée n a rien à acheter', () => {
    expect(plain(W.premiumUsedLine({ ...DEFAULT_RULES, premiumPerDay: 50 }))).toBe(
      "Tu as utilisé tes 50 réponses d'aujourd'hui. Elles reviennent demain.",
    )
  })
})

describe('remplacer', () => {
  const title = (over: Partial<Parameters<typeof W.betterTitle>[0]> = {}) => {
    const t = W.betterTitle({ count: 4, best: 88, personal: true, avoids: true, ...over })
    expect(t.text).toContain(t.strong)
    return [plain(t.text), plain(t.sub ?? '')]
  }
  it('avec son accord', () => {
    expect(title()).toEqual(['4 produits te vont mieux', 'Même usage, sans ce que tu évites. Le meilleur : 88 %.'])
    expect(title({ count: 1, avoids: false })).toEqual(['1 produit te va mieux', 'Même usage. Son score : 88 %.'])
  })
  it('sans son accord : la note, jamais « te » ni « ta peau »', () => {
    expect(title({ personal: false, best: 85 })).toEqual(['4 produits sont mieux notés', 'Même usage. Le meilleur : 17 sur 20.'])
    for (const t of [W.BETTER.nothing(false), W.othersLine(3, false), W.keepTitle(false, false).text, W.ROUTINE_SWAPS.allGood(false)]) {
      expect(t).not.toMatch(/pour toi|te va|te vont|ta peau/)
    }
  })
  it('les autres, et l offert', () => {
    expect(W.othersLine(3, true)).toBe('Et 3 autres te vont mieux aussi.')
    expect(W.othersLine(1, true)).toBe('Et un autre te va mieux aussi.')
    expect(W.BETTER.giftLine(1)).toBe("Tu en as 1 offert. Ensuite, c'est avec Premium.")
  })
  it('celui qui lui va : on ne vend rien', () => {
    expect(W.keepTitle(true, false).text).toBe('Celui-là te va. Garde-le.')
    expect(W.keepTitle(true, true).text).toBe('Celui-là va à tes cheveux. Garde-le.')
  })
  it('ses objectifs', () => {
    expect(W.GOALS_CLOSED.text(3)).toMatch(/^Tes 3 objectifs sont-ils couverts \?/)
    expect(W.GOALS_CLOSED.text(1)).toMatch(/^Ton objectif est-il couvert \?/)
  })
})
