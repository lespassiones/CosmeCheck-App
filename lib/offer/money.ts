/**
 * Ses deux réponses sur l'argent, posées à côté du prix : « ≈ 60 € · 3 à 5
 * produits arrêtés cette année » face à « 59,99 € par an avec Premium ».
 *
 * Pur. Le total vient de ses réponses, le prix du magasin. Un prix indicatif
 * (magasin muet) n'est jamais comparé.
 */
const NBSP = String.fromCharCode(0xa0)

export interface OfferMoney {
  /** Ses réponses multipliées, arrondies. */
  euros: number
  said: string
  premium: { value: string; caption: string } | null
}

export const formatEuros = (n: number): string => `≈${NBSP}${Math.round(n)}${NBSP}€`

export function offerMoney(p: {
  stopped: { said: string; euros: number } | null
  /** « 59,99 € », `null` si inconnu ou indicatif. */
  yearlyPrice: string | null
  /** « 0,16 € », `null` si inconnu ou indicatif. */
  yearlyPerDay: string | null
  /** Un essai est affiché : le montant prélevé reste alors le seul prix mis en avant. */
  trial: boolean
}): OfferMoney | null {
  if (!p.stopped || p.stopped.euros <= 0) return null
  const premium =
    p.yearlyPerDay && !p.trial
      ? { value: p.yearlyPerDay, caption: 'par jour avec Premium' }
      : p.yearlyPrice
        ? { value: p.yearlyPrice, caption: 'par an avec Premium' }
        : null
  return { euros: Math.round(p.stopped.euros), said: p.stopped.said, premium }
}
