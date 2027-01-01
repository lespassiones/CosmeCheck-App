/** Les mots de la fiche : accordés, comptés, et « pour toi » seulement avec son accord. */
import { buildBilan, type CheckedProduct } from '@/lib/offer/bilan'
import { DEFAULT_RULES } from '@/lib/offer/rules'
import { reminderDate } from '@/lib/notifications/freeAnswerReminder'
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
    // Ce qu'elle évite est déjà écrit en rouge : on ne compte que le reste.
    expect(W.pointsLine(1, false, true)).toBe('autre point à regarder pour ta peau')
    expect(W.pointsLine(2, false, true)).toBe('autres points à regarder pour ta peau')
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
    expect(title()).toEqual(['4 produits te vont mieux', "Même usage, sans ce que tu évites. Jusqu'à 88 % pour toi."])
    expect(title({ count: 1, avoids: false })).toEqual(['1 produit te va mieux', 'Même usage. Son score : 88 %.'])
  })
  it('sans son accord : la note, jamais « te » ni « ta peau »', () => {
    expect(title({ personal: false, best: 85 })).toEqual(['4 produits sont mieux notés', "Même usage. Jusqu'à 17 sur 20."])
    for (const t of [W.BETTER.nothing(false), W.othersLine(3, false), W.keepTitle(false, false).text, W.ROUTINE_SWAPS.allGood(false)]) {
      expect(t).not.toMatch(/pour toi|te va|te vont|ta peau/)
    }
  })
  it('les autres, et l offert', () => {
    expect(W.othersLine(3, true)).toBe('Et 3 autres te vont mieux aussi.')
    expect(W.othersLine(1, true)).toBe('Et un autre te va mieux aussi.')
    expect(W.BETTER.giftLine(1)).toBe("Tu en as 1 offert. Ensuite, c'est avec Premium.")
  })
  it('sa routine : un seul produit, « le remplacer »', () => {
    expect([W.ROUTINE_SWAPS.button(1), W.ROUTINE_SWAPS.title(1)]).toEqual(['Voir par quoi le remplacer', 'Par quoi le remplacer'])
    expect([W.ROUTINE_SWAPS.button(4), W.ROUTINE_SWAPS.title(4)]).toEqual(['Voir par quoi les remplacer', 'Par quoi les remplacer'])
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

describe('ton bilan, quand il n y a plus de réponse gratuite', () => {
  const product = (key: string, score: number): CheckedProduct => ({ key, brand: null, name: key, imageUrl: null, score })
  const sheet = (scores: number[], perDay: number | null, when: string | null = 'lundi') => {
    const s = W.bilanSheet({ bilan: buildBilan(scores.map((n, i) => product(`p${i}`, n)), perDay), when })
    expect(s.title.text).toContain(s.title.strong)
    return [plain(s.title.text), plain(s.sub), s.buy, s.later]
  }
  it('ses produits, ce qu il reste, et deux choix', () => {
    expect(sheet([84, 12, 26], 5)).toEqual([
      '3 produits vérifiés : 1 à garder, 2 à remplacer',
      "Il t'en reste 2 à vérifier. Ta prochaine réponse gratuite arrive lundi.",
      "Finir aujourd'hui",
      'Continuer lundi',
    ])
  })
  it('tout est vérifié et lui va : rien à « finir »', () => {
    expect(sheet([84, 90], 2).slice(1, 3)).toEqual(['Ta prochaine réponse gratuite arrive lundi.', 'Continuer avec Premium'])
  })
  it('elle a tout dépensé avec Perle : aucun produit inventé', () => {
    expect(sheet([], 5)).toEqual([
      'Tu as utilisé tes réponses gratuites',
      'Ta prochaine réponse gratuite arrive lundi.',
      'Continuer avec Premium',
      'Continuer lundi',
    ])
    expect(sheet([], null, null)[1]).toBe('Avec Premium, tu continues tout de suite.')
  })
  it('le rappel : lundi à midi et quart, après le retour des réponses', () => {
    const jeudi = reminderDate(new Date(2026, 11, 31, 22, 30))
    expect([jeudi.getDay(), jeudi.getDate(), jeudi.getHours(), jeudi.getMinutes()]).toEqual([1, 4, 12, 15])
    expect(reminderDate(new Date(2027, 0, 4, 9)).getDate()).toBe(11)
    expect(W.REMIND.push.body(1)).toContain('1')
  })
})

describe('le solde, dit en réponses de Perle', () => {
  it('la pastille et le profil', () => {
    expect([0, 1, 3].map((n) => plain(W.answersShort(n)))).toEqual(['0 réponse', '1 réponse', '3 réponses'])
    expect(W.BALANCE.refill(1, 'weekly')).toBe('Tu en reçois 1 chaque lundi.')
    expect(W.BALANCE.refill(50, 'daily')).toBe('Tu en reçois 50 chaque jour.')
    // Elles ne reviennent pas, ou on ne sait pas : rien à annoncer.
    expect(W.BALANCE.refill(0, 'weekly')).toBeNull()
    expect(W.BALANCE.refill(3, 'one_time')).toBeNull()
    expect(W.BALANCE.none('weekly')).toBe("Il ne t'en reste plus cette semaine")
  })
  it('un refus dit ce qui s est passé, et le jour du retour', () => {
    expect(W.noAnswerLine('lundi')).toBe('Tu as utilisé tes réponses gratuites. La prochaine arrive lundi.')
    expect(W.noAnswerLine(null)).toBe('Tu as utilisé tes réponses gratuites.')
  })
  it('un compte d avant : ce qu il garde, et les vrais cadeaux du serveur', () => {
    expect(W.ANSWERS_PAGE.before(DEFAULT_RULES)).toContain('tu as 2 réponses et 1 remplaçant en plus, une fois.')
    expect(W.ANSWERS_PAGE.before({ ...DEFAULT_RULES, welcome: 0, replacements: -1 })).toBe(
      'Tu étais déjà là : tout ce que tu as analysé reste ouvert, remplaçants compris.',
    )
  })
})
