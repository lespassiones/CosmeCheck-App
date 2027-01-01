/** Les portes de l'écran « Pour toi » (`OBJECTIFS.md`, 9.6) : où elles sont, et où elles mènent. */
import { readFileSync } from 'fs'
import { join } from 'path'

import { AFTER_PURCHASE, GOALS_SEARCH } from '@/lib/offer/words'

const source = (path: string) => readFileSync(join(__dirname, '..', '..', path), 'utf8')
const card = source('components/home/GoalsCard.tsx')

describe('la carte de l accueil', () => {
  it('juste sous la carte du haut, sans attendre ses produits', () => {
    const home = source('app/(tabs)/index.tsx')
    expect(home).toMatch(/<PlanCard where="home" \/>\s*<\/Reveal>\s*<Reveal>\s*<GoalsCard \/>\s*<\/Reveal>\s*\{recent\.ready/)
  })
  it('jamais de deuxième bouton rose, et elle ouvre l écran, pas l offre', () => {
    expect(card).not.toMatch(/PrimaryButton|openOffer|lock_/)
    expect(card).toMatch(/pathname: ROUTES\.GOALS, params: \{ from: 'home' \}/)
  })
  it('un produit fermé passe toujours par la rangée floutée', () => {
    expect(card).toMatch(/tiles\.some\(\(t\) => t\.closed\) \? \(\s*<BetterRow/)
  })
  it('aucune phrase écrite sur place, aucun tiret long', () => {
    expect(card).not.toMatch(/<Text[^>]*>\s*[A-Za-zÀ-ÿ]/)
    expect(card).not.toMatch(/[\u2013\u2014]/)
  })
  it('tirer pour rafraîchir ne relance pas la recherche', () => {
    expect(source('app/(tabs)/index.tsx')).not.toMatch(/goal-picks|GOAL_PICKS_KEY/)
  })
})

describe('les autres portes', () => {
  it('la routine y mène, seulement avec l accord santé', () => {
    const routine = source('components/routine/GoalsCoverageCard.tsx')
    expect(routine).toMatch(/pathname: ROUTES\.GOALS, params: \{ from: 'routine' \}/)
    expect(routine).toMatch(/dataConsentGiven \? search :/)
    expect(routine).toMatch(/dataConsentGiven && state !== 'no_goals' \?/)
    expect(GOALS_SEARCH).toBe('Chercher des produits pour toi')
  })
  it('après l achat, elle retrouve son écran ; les autres raisons ne changent pas', () => {
    expect(source('hooks/usePaywallCheckout.ts')).toMatch(/pathname: ROUTES\.PREMIUM\.WELCOME, params: \{ from: source \}/)
    const welcome = source('app/premium/index.tsx')
    expect(welcome).toMatch(/from === 'goal_products'/)
    expect(welcome).toMatch(/if \(fromGoals\) return router\.dismissTo\(ROUTES\.GOALS as Href\)/)
    expect(AFTER_PURCHASE.goals).toEqual({ line: 'Tes produits sont ouverts. Compare-les, puis choisis.', button: 'Voir mes produits' })
  })
})
