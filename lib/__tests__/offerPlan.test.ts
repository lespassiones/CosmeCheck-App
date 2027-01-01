/** La suite, une seule chose à la fois : jamais un nombre qu'elle n'a pas donné. */
import { buildBilan, type CheckedProduct } from '@/lib/offer/bilan'
import { planFor, underTitle } from '@/lib/offer/plan'
import { bilanSlots } from '@/lib/offer/view'
import { AFTER_PURCHASE, PLAN } from '@/lib/offer/words'

const plain = (text: string) => text.replace(/\u00a0/g, ' ')
const product = (score: number, i: number): CheckedProduct => ({
  key: `p${i}`, brand: null, name: `p${i}`, imageUrl: null, score, analysisId: `a${i}`,
})
const bilan = (scores: number[], perDay: number | null) => buildBilan(scores.map(product), perDay)
const plan = (scores: number[], perDay: number | null, more: Partial<Parameters<typeof planFor>[0]> = {}) => {
  const p = planFor({ bilan: bilan(scores, perDay), personal: true, premium: false, answers: 2, when: 'lundi', ...more })
  expect(p.title.text).toContain(p.title.strong)
  if (p.short) expect(p.short.text).toContain(p.short.strong)
  return { ...p, title: plain(p.title.text), short: p.short && plain(p.short.text), button: plain(p.button) }
}

describe('ce qu il reste à faire', () => {
  it('il reste des produits : le suivant', () => {
    expect(plan([84], 5)).toMatchObject({
      action: 'verify', does: 'scan', title: '1 produit vérifié sur 5', button: 'Scanner mon 2e produit', line: null,
    })
  })
  it('plus de réponse gratuite : finir, ou le vrai jour', () => {
    expect(plan([84, 20], 5, { answers: 0 })).toMatchObject({
      action: 'verify', does: 'offer', button: "Finir aujourd'hui", line: 'Ta prochaine réponse gratuite arrive lundi.',
    })
    // Le solde n'est pas lu, ou elle est abonnée : on ne vend rien.
    expect(plan([84, 20], 5, { answers: null }).does).toBe('scan')
    expect(plan([84, 20], 5, { answers: 0, premium: true }).does).toBe('scan')
  })
  it('tout est vérifié : le moins bon d abord', () => {
    expect(plan([84, 30, 12], 3)).toMatchObject({
      action: 'replace', does: 'sheet', analysisId: 'a2',
      title: '3 produits vérifiés : 1 à garder, 2 à remplacer', button: 'Voir par quoi les remplacer',
    })
    expect(plan([84, 90, 12], 3).button).toBe('Voir par quoi le remplacer')
  })
  it('cherché partout, rien de mieux : le bouton ne promet plus de remplaçant', () => {
    expect(plan([84, 12], 2, { swappable: false })).toMatchObject({
      action: 'scan', does: 'scan', title: '2 produits vérifiés : 1 à garder, 1 à remplacer', button: 'Scanner avant mon prochain achat',
    })
  })
  it('trop long pour une ligne : les mêmes comptes, en plus court', () => {
    expect(plan([84, 90, 12], 3).short).toBe('2 à garder, 1 à remplacer')
    expect(plan([39, 0, 60], null).title).toBe('3 produits vérifiés : tous à remplacer')
    expect(plan([39, 0, 60], null).short).toBe('3 produits à remplacer')
    expect(plan([12], null).short).toBe('1 produit à remplacer')
    expect(plan([84, 90], 2).short).toBe('2 produits à garder')
    expect(plan([], 5).short).toBe('Tes 5 produits te vont-ils ?')
    expect(plan([], 11).short).toBe('Tes produits te vont-ils ?')
  })
  it('tout lui va : rien à remplacer', () => {
    expect(plan([84, 90], 2)).toMatchObject({ action: 'scan', does: 'scan', title: '2 produits vérifiés : tous à garder' })
  })
  it('un compte ancien, sans nombre déclaré : jamais « sur 5 »', () => {
    expect(plan([84], null).title).toBe('1 produit vérifié : à garder')
    expect(plan([], null).title).toBe('Tes produits sont-ils faits pour toi ?')
  })
  it('sans l accord santé : on ne parle pas d elle', () => {
    for (const perDay of [null, 1, 5, 11]) {
      const p = plan([], perDay, { personal: false })
      expect(`${p.title} ${p.short}`).not.toMatch(/pour toi|te vont|ta peau/)
    }
    expect(plan([], 11).title).toBe('Tu utilises plus de 10 produits. Lesquels te vont ?')
  })
})

describe('sous le titre de l accueil', () => {
  const under = (scores: number[], perDay: number | null, more: { personal?: boolean; mine?: null; concerns?: null } = {}) => {
    const text = underTitle({ bilan: bilan(scores, perDay), personal: true, mine: 'ta peau mixte', concerns: 'tes boutons', ...more })
    return text && plain(text)
  }
  const THEM = 'Scanne-les : Perle te dit lesquels garder, et par quoi remplacer les autres.'

  it('rien de vérifié : ce qu elle va savoir, et le titre parle bien de plusieurs produits', () => {
    for (const perDay of [null, 2, 5, 11]) {
      expect(under([], perDay)).toBe(THEM)
      expect(`${plan([], perDay).title} ${plan([], perDay).short}`).not.toMatch(/ton produit/i)
    }
    expect(under([], 5, { mine: null, concerns: null })).toBe(THEM)
  })
  it('un seul produit : le titre et la phrase au singulier', () => {
    expect(plan([], 1)).toMatchObject({ title: 'Ton produit est-il fait pour toi ?', short: 'Ton produit te va-t-il ?' })
    expect(under([], 1)).toBe('Scanne-le : Perle te dit si tu peux le garder, ou par quoi le remplacer.')
  })
  it('dès le premier produit vérifié : son souci, dans ses mots', () => {
    expect(under([84], 5)).toBe('Perle lit chaque liste pour ta peau mixte et tes boutons.')
  })
  it('sans l accord santé : rien', () => {
    for (const scores of [[], [84]]) expect(under(scores, 5, { personal: false })).toBeNull()
  })
})

it('les cases : ses produits, même quand il n en reste aucun', () => {
  expect(bilanSlots(bilan([], null))).toBeNull()
  expect(bilanSlots(bilan([], 3))).toMatchObject({ checked: [], closed: 3 })
  expect(bilanSlots(bilan([84, 20], 2))).toMatchObject({ closed: 0, more: 0 })
})

it('après l achat : le produit suivant, sur son vrai nombre', () => {
  expect(AFTER_PURCHASE.line(bilan([61], 5))).toBe("Scanne ton 2e produit sur 5. On finit aujourd'hui.")
  expect(AFTER_PURCHASE.line(bilan([61], 11))).toBe("Scanne ton 2e produit. On finit aujourd'hui.")
  expect(AFTER_PURCHASE.line(bilan([], null))).toContain('Scanne un produit')
  expect(AFTER_PURCHASE.line(bilan([20], 1))).toContain('remplacer')
})

it('son souci, avec ses mots ; rien de dit, rien d écrit', () => {
  const mind = (mine: string | null, concerns: string | null) => PLAN.mind({ mine, concerns })
  expect(mind('ta peau mixte', 'tes boutons')).toBe('Perle lit chaque liste pour ta peau mixte et tes boutons.')
  expect(mind('ta peau mixte', 'tes boutons et tes rougeurs')).toBe(
    'Perle lit chaque liste pour ta peau mixte, tes boutons et tes rougeurs.',
  )
  expect(mind('tes cheveux', null)).toBe('Perle lit chaque liste pour tes cheveux.')
  expect(mind(null, 'tes taches')).toBe('Perle lit chaque liste pour tes taches.')
  expect(mind(null, null)).toBeNull()
})
