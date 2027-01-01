/** Les mots de la fiche : accordés, comptés, et « pour toi » seulement avec son accord. */
import { buildBilan, type CheckedProduct } from '@/lib/offer/bilan'
import { DEFAULT_RULES } from '@/lib/offer/rules'
import { reminderDate } from '@/lib/notifications/freeAnswerReminder'
import { hasShades, isOtherFormat, shortFormat } from '@/lib/catalog/nextShelf'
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

/** « pour toi », « te va », « ta peau » : seulement quand c'est calculé avec ses réponses. */
const PERSONAL = /pour toi|te va|te vont|ta peau|tes (boutons|rougeurs)/

describe('ses derniers produits, sur l accueil', () => {
  it('sans score : on pose la question ; tous notés : la liste, simplement', () => {
    expect(W.HOME_LIST.title(true)).toBe('Vérifie ta compatibilité')
    expect(W.HOME_LIST.title(false)).toBe('Tes derniers produits')
  })
})

describe('remplacer', () => {
  const facts = (over: Partial<W.AlternativesFacts> = {}): W.AlternativesFacts => ({
    aim: 'better', count: 4, higher: true, personal: true, warned: false, skin: 'ta peau sèche', avoided: ['parfum'], helped: null, title: 1, ...over,
  })
  const title = (over: Partial<W.AlternativesFacts> = {}) => {
    const t = W.alternativesTitle(facts(over))
    expect(t.text).toContain(t.strong)
    return [plain(t.text), plain(t.sub ?? '')]
  }
  it('le sien ne lui va pas : mieux, et pour quelle peau', () => {
    expect(title()).toEqual(['4 produits te vont mieux', 'Vérifiés pour ta peau sèche, sans parfum.'])
    expect(title({ count: 1, avoided: null })).toEqual(['1 produit te va mieux', 'Vérifié pour ta peau sèche.'])
    // Un shampooing ne se vérifie pas pour sa peau.
    expect(title({ skin: null })[1]).toBe("Même usage, sans parfum, comme tu l'as demandé.")
    expect(title({ skin: null, avoided: null })[1]).toBe('Même usage que le tien.')
  })
  it('le sien lui va : « aussi », jamais « mieux »', () => {
    expect(title({ aim: 'also' })[0]).toBe('4 autres produits te vont aussi')
    expect(title({ aim: 'also', count: 1 })[0]).toBe('1 autre produit te va aussi')
    // Il contient ce qu'elle évite : les autres ne lui vont pas « aussi ».
    expect(title({ aim: 'also', warned: true })[0]).toBe('4 autres produits te vont')
  })
  it('rien de vérifié : cinq titres, le vrai nombre, et le singulier', () => {
    const all = (count: number) => ([1, 2, 3, 4, 5] as const).map((no) => title({ aim: 'rated', title: no, count })[0])
    expect(all(11)).toEqual([
      'Les alternatives faites pour toi',
      '11 alternatives pour toi',
      'Tes meilleures alternatives',
      'Mieux pour toi : 11 alternatives',
      'Des alternatives choisies pour toi',
    ])
    expect(all(1)).toEqual([
      'Une alternative faite pour toi',
      'Une alternative pour toi',
      'Ta meilleure alternative',
      'Mieux pour toi : une alternative',
      'Une alternative choisie pour toi',
    ])
    expect(title({ aim: 'rated' })[1]).toBe("Sans parfum, comme tu l'as demandé.")
    expect(W.offeredTitle(facts({ aim: 'rated', title: 5 })).text).toBe('Une alternative choisie pour toi')
    expect(W.alternativesTitle(facts({ aim: 'rated', avoided: null })).sub).toBeNull()
  })
  it('sans son accord : mieux notés, même sous 70', () => {
    expect(title({ personal: false, skin: null, avoided: null })[0]).toBe('4 produits sont mieux notés')
  })
  it('jamais « pour toi » quand rien n a été calculé avec ses réponses', () => {
    for (const over of [{ aim: 'rated' as const }, { personal: false }]) {
      for (const count of [1, 4]) {
        for (const higher of [true, false]) {
          const f = facts({ ...over, count, higher, helped: { count: 1, concern: 'tes boutons' } })
          const t = W.alternativesTitle(f)
          // Le titre d'un produit pas vérifié, lui, est choisi par Brian (`titleTurn.test.ts`).
          const titles = f.aim === 'rated' ? [] : [t.text, W.offeredTitle(f).text]
          for (const text of [...titles, t.sub ?? '', W.othersLine(f)]) expect(text).not.toMatch(PERSONAL)
        }
      }
    }
    for (const t of [W.keepTitle(false, false).text, W.ROUTINE_SWAPS.allGood(false)]) {
      expect(t).not.toMatch(PERSONAL)
    }
  })
  it('combien ont un ingrédient connu pour son souci : compté', () => {
    const helped = (count: number, over: Partial<W.AlternativesFacts> = {}) =>
      W.whyThese(facts({ skin: null, avoided: null, helped: { count, concern: 'tes boutons' }, ...over }))
    expect(helped(3)).toBe('Même usage que le tien. 3 ont un bon ingrédient pour tes boutons.')
    expect(helped(1)).toBe("Même usage que le tien. L'un d'eux a un bon ingrédient pour tes boutons.")
    expect(helped(4)).toBe('Même usage que le tien. Tous ont un bon ingrédient pour tes boutons.')
    expect(helped(1, { count: 1 })).toBe('Même usage que le tien. Il a un bon ingrédient pour tes boutons.')
  })
  it('deux lignes au plus : ce qui ne tient pas saute, ce qu elle évite passe devant quand le sien en contient', () => {
    const long = { skin: 'ta peau mixte et sensible', avoided: ['parfum', 'alcool'], helped: { count: 3, concern: 'tes boutons' } }
    expect(W.whyThese(facts(long))).toBe('Vérifiés pour ta peau mixte et sensible. 3 ont un bon ingrédient pour tes boutons.')
    expect(W.whyThese(facts({ ...long, warned: true }))).toBe('Sans parfum ni alcool. 3 ont un bon ingrédient pour tes boutons.')
    for (const skin of [null, 'ta peau sèche', 'ta peau très sèche et sensible']) {
      for (const avoided of [null, [], ['parfum'], ['huiles essentielles', 'conservateurs']]) {
        for (const concern of ['tes boutons', 'tes rides et ridules', 'tes cernes et tes poches']) {
          for (const warned of [true, false]) {
            const t = W.whyThese(facts({ skin, avoided, warned, helped: { count: 3, concern } }))!
            expect(t.length).toBeLessThanOrEqual(W.TWO_LINES)
            expect(t).toMatch(/^[A-ZÉ3].*\.$/)
          }
        }
      }
    }
  })
  it('aucune promesse : ni « parfait », ni « solution », ni « règle »', () => {
    const all = [...title(), ...title({ aim: 'also' }), ...title({ aim: 'rated' }), W.BETTER.gift, W.BETTER.open('better', 4)]
    for (const t of all) expect(t).not.toMatch(/parfait|solution|règle|guéri|garanti/i)
  })
  it('les autres, et l offert', () => {
    expect(plain(W.othersLine(facts({ count: 3 })))).toBe('Et 3 autres te vont mieux aussi.')
    expect(W.othersLine(facts({ count: 1 }))).toBe('Et un autre te va mieux aussi.')
    expect(plain(W.othersLine(facts({ count: 3, aim: 'also' })))).toBe('Et 3 autres te vont aussi.')
    expect(plain(W.othersLine(facts({ count: 3, aim: 'rated' })))).toBe('Et 3 autres sont mieux notés aussi.')
    expect(W.othersLine(facts({ count: 1, aim: 'rated', higher: false }))).toBe('Et un autre est bien noté aussi.')
    expect([W.offeredTitle(facts()).text, W.offeredTitle(facts({ personal: false })).text]).toEqual(['Mieux pour toi', 'Mieux noté'])
    expect(plain(W.offeredTitle(facts({ aim: 'also' })).text)).toBe('1 autre produit te va aussi')
  })
  it('le bouton : on ne remplace pas un bon produit', () => {
    expect(W.BETTER.open('better', 4)).toBe('Voir par quoi le remplacer')
    expect([W.BETTER.open('also', 4), W.BETTER.open('also', 1)]).toEqual(['Voir lesquels', 'Voir lequel'])
    expect([W.BETTER.open('rated', 4), W.BETTER.open('rated', 1)]).toEqual(['Voir mes alternatives', 'Voir mon alternative'])
  })
  it('rien trouvé : une phrase, jamais un trou', () => {
    const last = (word: Parameters<typeof W.lastLine>[0]['word'], over: Partial<Parameters<typeof W.lastLine>[0]> = {}) =>
      plain(W.lastLine({ word, aim: 'better', personal: true, warned: false, avoided: ['parfum', 'alcool'], category: null, ...over }))
    expect(last('treatment')).toBe("C'est un traitement : demande à ton pharmacien.")
    expect(last('best')).toBe('Il fait déjà partie des mieux notés de son rayon.')
    expect(last('good')).toBe("Il est déjà bien noté, et je n'ai pas trouvé mieux pour toi.")
    expect(last('good', { personal: false })).not.toMatch(PERSONAL)
    expect(last('seek')).toBe('En magasin, cherche 4 étoiles et plus, sans parfum ni alcool.')
    expect(last('seek', { avoided: null })).toBe('En magasin, cherche 4 étoiles et plus.')
    expect(last('seek', { aim: 'also' })).toBe("Il te va déjà, et je n'ai pas trouvé mieux.")
    expect(last('best', { warned: true })).toMatch(/^En magasin/)
    expect(last('perfume', { category: 'parfum/parfum-mixte/eau-de-cologne-mixte' })).toBe("Une eau de Cologne contient toujours du parfum, et tu l'évites.")
    expect(last('perfume', { category: 'parfum/parfum-pour-cheveux' })).toBe("C'est un parfum, et tu évites le parfum.")
    expect(last('tool', { category: 'rasage-et-epilation/rasoir-corps' })).toMatch(/^Un rasoir/)
  })
  it('un rayon voisin se dit d abord, un autre format sous le nom seulement', () => {
    const instead = 'une brume parfumée'
    for (const aim of ['better', 'rated'] as const) {
      expect(W.alternativesTitle(facts({ aim, instead })).text).toBe('Essaie plutôt une brume parfumée')
      expect(W.offeredTitle(facts({ aim, instead })).text).toBe('Essaie plutôt une brume parfumée')
    }
    expect(W.alternativesTitle(facts({ aim: 'also', instead })).text).toBe('Essaie aussi une brume parfumée')
    expect([isOtherFormat('un déodorant en stick'), isOtherFormat('une cire à épiler'), isOtherFormat(instead), isOtherFormat('un solaire')]).toEqual([true, true, false, false])
    expect([shortFormat('un déodorant en stick'), shortFormat('un déodorant à bille'), shortFormat(instead)]).toEqual(['En stick', 'À bille', 'Brume parfumée'])
    expect(W.formatLine({ instead: 'un déodorant en stick' })).toBe('Un déodorant en stick')
    expect(plain(W.formatLine({ less: 'sans exfoliant' })!)).toBe('Plus simple : sans exfoliant')
    expect(W.formatLine({})).toBeNull()
  })
  it('on choisit sa teinte là où il y en a', () => {
    for (const s of ['maquillage/fond-de-teint-et-poudre/fond-de-teint', 'maquillage/maquillage-a-levres/rouge-a-levres', 'manucure-et-pedicure/vernis-et-base-ongles/vernis-a-ongles', 'coiffure/coloration-capillaire/coloration-capillaire-vegetale']) expect([s, hasShades(s)]).toEqual([s, true])
    for (const s of ['maquillage/demaquillant/eau-micellaire', 'maquillage/maquillage-a-levres/base-levres', 'maquillage/fond-de-teint-et-poudre/papiers-matifiants', 'parfum/parfum-mixte/eau-fraiche-mixte', null]) expect([s, hasShades(s)]).toEqual([s, false])
  })
  it('sa routine : un seul produit, « le remplacer »', () => {
    expect(W.ROUTINE_SWAPS.button(1)).toBe('Voir par quoi le remplacer')
    expect(W.ROUTINE_SWAPS.button(4)).toBe('Voir par quoi les remplacer')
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

describe('les produits trouvés pour ses objectifs', () => {
  const facts = (over: Partial<W.OfferFacts> = {}): W.OfferFacts => ({
    firstName: 'Léa', personal: true, mine: 'ta peau mixte', concerns: null, avoids: true, goals: 5, bilan: buildBilan([], null), nextAnswer: null, count: 12, ...over,
  })
  const title = (over: Partial<W.OfferFacts> = {}) => {
    const t = W.offerTitle('goal_products', facts(over))
    expect(t.text).toContain(t.strong)
    return [plain(t.text), plain(t.strong), t.sub]
  }
  const THEY = 'Ils te vont, sans ce que tu évites. Premium te montre lesquels.'
  const IT = 'Il te va, sans ce que tu évites. Premium te montre lequel.'
  it('plusieurs, un seul, et « les autres » quand elle en voit déjà un', () => {
    expect(title()).toEqual(['On a trouvé 12 produits pour toi', '12 produits', THEY])
    expect(title({ count: 11, others: true })).toEqual(['On a trouvé 11 autres produits pour toi', '11 autres produits', THEY])
    expect(title({ count: 1 })).toEqual(['On a trouvé un produit pour toi', 'un produit', IT])
    expect(title({ count: 1, others: true })).toEqual(['On a trouvé un autre produit pour toi', 'un autre produit', IT])
  })
  it('elle n évite rien : on ne le dit pas', () => {
    expect(title({ avoids: false })[2]).toBe('Ils te vont. Premium te montre lesquels.')
    expect(title({ avoids: false, count: 1 })[2]).toBe('Il te va. Premium te montre lequel.')
  })
  it('sans nombre ou sans son accord : le titre général', () => {
    for (const over of [{ count: undefined }, { count: 0 }, { personal: false }]) {
      expect(W.offerTitle('goal_products', facts(over))).toEqual(W.offerTitle('profile', facts(over)))
    }
  })
})
