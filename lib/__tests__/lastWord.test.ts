/** La dernière marche : une vraie raison, jamais « rien ». Et « C'est quoi ? », d'un toucher. */
import { KINDS, MORE_KINDS } from '@/lib/catalog/kinds'
import { shelfTop } from '@/lib/catalog/shelfTop'
import { lastWord } from '@/lib/offer/lastWord'

const COLOGNE = 'parfum/parfum-pour-femme/eau-de-cologne-pour-femme'
const base = { name: 'Crème', category: 'soin-du-corps-et-visage/creme-hydratante/creme-visage', note: 9, mine: null, avoidsPerfume: false, noShelf: false }

describe('la dernière marche', () => {
  it('une eau de Cologne à 11,38 : parmi les mieux notées de son rayon ; pour qui évite le parfum, aucune', () => {
    const cologne = { ...base, name: 'Eau de Cologne Lavande', category: COLOGNE, note: 11.38 }
    expect(lastWord(cologne)).toBe('best')
    expect(lastWord({ ...cologne, avoidsPerfume: true, mine: 33 })).toBe('perfume')
  })
  it('« parmi les mieux notés » se prouve : sous le seuil de son rayon, on ne le dit pas', () => {
    const top = shelfTop(base.category)!
    expect(lastWord({ ...base, note: top })).toBe('best')
    expect(lastWord({ ...base, note: 14.2 })).toBe('good')
    expect(lastWord({ ...base, note: 12 })).toBe('seek')
  })
  it('vérifié, et il ne lui va pas : on dit quoi chercher, pas que son produit est bien noté', () => {
    expect(lastWord({ ...base, note: 20, mine: 45 })).toBe('seek')
    expect(lastWord({ ...base, note: 20, mine: 82 })).toBe('best')
  })
  it('un traitement va chez le pharmacien, un inconnu reçoit la question, un rasoir se choisit à l’usage', () => {
    expect(lastWord({ ...base, name: 'Pouxit Traitement Anti-poux', category: 'coiffure/soin-capillaire/soin-anti-poux' })).toBe('treatment')
    expect(lastWord({ ...base, name: '', category: null, noShelf: true })).toBe('what')
    expect(lastWord({ ...base, name: 'Rasoir jetable', category: 'rasage-et-epilation/rasoir-corps' })).toBe('tool')
  })
})

it('« C’est quoi ? » : douze choix courts, chacun dans un vrai rayon, sans doublon', () => {
  const all = [...KINDS, ...MORE_KINDS]
  expect(KINDS).toHaveLength(12)
  for (const k of all) {
    expect(shelfTop(k.shelf)).not.toBeNull()
    expect(k.say.length).toBeLessThanOrEqual(24)
  }
  expect(new Set(all.map((k) => k.shelf)).size).toBe(all.length)
  expect(new Set(all.map((k) => k.say)).size).toBe(all.length)
})
