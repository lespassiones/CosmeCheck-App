/** Une demande, une réponse : ce qui fait partir une vérification, et ce qui ne la fait pas partir. */
import { checkStart, type CheckFacts } from '@/lib/analysis/checkStart'
import { pickMine } from '@/lib/analysis/myAnalysis'

jest.mock('@/lib/supabase/client', () => ({ db: jest.fn() }))

const facts = (f: Partial<CheckFacts> = {}): CheckFacts => ({
  ready: true,
  saved: null,
  free: false,
  asked: false,
  left: true,
  ...f,
})

describe('quand une vérification part', () => {
  it('fiche ouverte par curiosité : rien ne part, même avec des réponses', () => {
    expect(checkStart(facts())).toBe('stay')
    expect(checkStart(facts({ left: null }))).toBe('stay')
  })
  it('« Voir mon score » : elle part sans deuxième toucher', () => {
    expect(checkStart(facts({ asked: true }))).toBe('run')
  })
  it('on lit d abord ce qu il lui reste', () => {
    expect(checkStart(facts({ asked: true, left: null }))).toBe('wait')
  })
  it('plus de réponse : la demande tombe, rien ne charge', () => {
    expect(checkStart(facts({ asked: true, left: false }))).toBe('drop')
  })
  it('déjà vérifié : rien ne repart, demandé ou non', () => {
    expect(checkStart(facts({ asked: true, saved: { fresh: true } }))).toBe('stay')
    expect(checkStart(facts({ saved: { fresh: true } }))).toBe('stay')
  })
  it('vérifié par une ancienne version : rafraîchi en silence, même sans réponse', () => {
    expect(checkStart(facts({ saved: { fresh: false }, left: false }))).toBe('refresh')
  })
  it('Premium, produit du parcours, déjà en route : tout seul, sans compter', () => {
    expect(checkStart(facts({ free: true, left: false }))).toBe('run')
  })
  it('sans accord santé ou sans réponse sur elle, rien ne part', () => {
    expect(checkStart(facts({ ready: false, asked: true, free: true }))).toBe('stay')
  })
})

describe('son analyse déjà faite de ce produit', () => {
  it('celle qui est vérifiée passe devant la plus récente', () => {
    expect(pickMine([{ id: 'neuve', paid: null }, { id: 'payee', paid: 'v34:x' }])).toBe('payee')
  })
  it('sinon la plus récente', () => {
    expect(pickMine([{ id: 'neuve', paid: null }, { id: 'vieille', paid: null }])).toBe('neuve')
  })
  it('aucune', () => {
    expect(pickMine([])).toBeNull()
  })
})
