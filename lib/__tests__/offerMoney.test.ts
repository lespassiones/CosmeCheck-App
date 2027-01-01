/** Ses deux réponses à côté du prix : jamais un prix indicatif, jamais un total inventé. */
import { formatEuros, offerMoney } from '@/lib/offer/money'

const NB = String.fromCharCode(0xa0)
const stopped = { said: '3 à 5 produits arrêtés cette année', euros: 60 }
const prices = { yearlyPrice: '59,99 €', yearlyPerDay: '0,16 €' }

describe('argent', () => {
  it('le prix par jour, sauf quand un essai est affiché : le montant prélevé passe devant', () => {
    expect(offerMoney({ stopped, ...prices, trial: false })).toEqual({
      euros: 60,
      said: stopped.said,
      premium: { value: '0,16 €', caption: 'par jour avec Premium' },
    })
    expect(offerMoney({ stopped, ...prices, trial: true })?.premium).toEqual({ value: '59,99 €', caption: 'par an avec Premium' })
  })

  it('magasin muet : ses réponses seules', () => {
    expect(offerMoney({ stopped, yearlyPrice: null, yearlyPerDay: null, trial: false })?.premium).toBeNull()
  })

  it('aucun montant sans ses deux réponses', () => {
    expect(offerMoney({ stopped: null, ...prices, trial: false })).toBeNull()
    expect(offerMoney({ stopped: { ...stopped, euros: 0 }, ...prices, trial: false })).toBeNull()
  })

  it('le montant ne se coupe jamais en fin de ligne', () => {
    expect(formatEuros(59.6)).toBe(`≈${NB}60${NB}€`)
  })
})
