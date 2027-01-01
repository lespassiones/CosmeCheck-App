/** Ses deux réponses à côté du prix : jamais un prix indicatif, jamais un total inventé. */
import { formatEuros, offerMoney } from '@/lib/offer/money'

const NB = String.fromCharCode(0xa0)
const stopped = { said: 'Plus de 5 produits arrêtés cette année', euros: 120 }
const yearly = { label: '59,99 €', price: 59.99, currency: 'EUR' }
const prices = { yearly, yearlyPerDay: '0,16 €' }

describe('argent', () => {
  it('le prix par jour, sauf quand un essai est affiché : le montant prélevé passe devant', () => {
    expect(offerMoney({ stopped, ...prices, trial: false })).toEqual({
      euros: 120,
      said: stopped.said,
      premium: { value: '0,16 €', caption: 'par jour avec Premium' },
    })
    expect(offerMoney({ stopped, ...prices, trial: true })?.premium).toEqual({ value: '59,99 €', caption: 'par an avec Premium' })
  })

  it('seulement si ses pertes font au moins une fois et demie le prix', () => {
    const lost = (euros: number) => offerMoney({ stopped: { ...stopped, euros }, ...prices, trial: true })
    // « ≈ 60 € » à côté de « 59,99 € » disait que ça revient au même.
    expect(lost(60)).toBeNull()
    expect(lost(89)).toBeNull()
    expect(lost(90)).not.toBeNull()
  })

  it('magasin muet, ou autre monnaie : rien à comparer', () => {
    expect(offerMoney({ stopped, yearly: null, yearlyPerDay: null, trial: false })).toBeNull()
    expect(offerMoney({ stopped, yearly: { label: '$59.99', price: 59.99, currency: 'USD' }, yearlyPerDay: null, trial: false })).toBeNull()
  })

  it('aucun montant sans ses deux réponses', () => {
    expect(offerMoney({ stopped: null, ...prices, trial: false })).toBeNull()
    expect(offerMoney({ stopped: { ...stopped, euros: 0 }, ...prices, trial: false })).toBeNull()
  })

  it('le montant ne se coupe jamais en fin de ligne', () => {
    expect(formatEuros(59.6)).toBe(`≈${NB}60${NB}€`)
  })
})
