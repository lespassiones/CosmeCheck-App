/** La suite, une seule chose à la fois : jamais un nombre qu'elle n'a pas donné. */
import { buildBilan, type CheckedProduct } from '@/lib/offer/bilan'
import { planFor } from '@/lib/offer/plan'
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
  return { ...p, title: plain(p.title.text), button: plain(p.button) }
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
      title: '3 produits vérifiés : 1 à garder, 2 à remplacer', button: 'Commencer par le premier',
    })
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
      expect(plan([], perDay, { personal: false }).title).not.toMatch(/pour toi|te vont|ta peau/)
    }
    expect(plan([], 11).title).toBe('Tu utilises plus de 10 produits. Lesquels te vont ?')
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
