/**
 * Ses deux réponses sur l'argent, posées à côté du prix : « ≈ 120 € · 3 à 5
 * produits arrêtés cette année » face à « 59,99 € par an avec Premium ».
 *
 * Seulement si ses pertes font au moins une fois et demie le prix de l'année :
 * « ≈ 60 € » à côté de « 59,99 € » disait que ça revient au même.
 *
 * Pur. Le total vient de ses réponses, le prix du magasin. Un prix indicatif
 * (magasin muet) ou dans une autre monnaie n'est jamais comparé.
 */
const NBSP = String.fromCharCode(0xa0)

export interface OfferMoney {
  /** Ses réponses multipliées, arrondies. */
  euros: number
  said: string
  premium: { value: string; caption: string }
}

/** À partir de quand ses pertes pèsent vraiment plus lourd que l'abonnement. */
const WORTH_COMPARING = 1.5

export const formatEuros = (n: number): string => `≈${NBSP}${Math.round(n)}${NBSP}€`

export function offerMoney(p: {
  stopped: { said: string; euros: number } | null
  /** Le prix de l'année au magasin : « 59,99 € », 59.99, EUR. `null` si inconnu ou indicatif. */
  yearly: { label: string; price: number; currency: string | undefined } | null
  /** « 0,16 € », `null` si inconnu ou indicatif. */
  yearlyPerDay: string | null
  /** Un essai est affiché : le montant prélevé reste alors le seul prix mis en avant. */
  trial: boolean
}): OfferMoney | null {
  const { stopped, yearly } = p
  // Ses réponses sont en euros : face à un autre prix, rien à comparer.
  if (!stopped || !yearly || yearly.currency !== 'EUR') return null
  if (stopped.euros < yearly.price * WORTH_COMPARING) return null
  const premium =
    p.yearlyPerDay && !p.trial
      ? { value: p.yearlyPerDay, caption: 'par jour avec Premium' }
      : { value: yearly.label, caption: 'par an avec Premium' }
  return { euros: Math.round(stopped.euros), said: stopped.said, premium }
}
