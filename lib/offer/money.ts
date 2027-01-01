/**
 * Ses deux réponses sur l'argent, posées à côté du prix : « ≈ 120 € · 3 à 5
 * produits arrêtés cette année » face à « 29,99 € par an avec Premium ».
 *
 * Seulement si ses pertes font au moins une fois et demie le prix de l'année :
 * « ≈ 30 € » à côté de « 29,99 € » dirait que ça revient au même.
 *
 * Le prix montré est toujours celui de l'année, jamais un prix par jour : le
 * montant prélevé passe devant (Apple 3.1.2).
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
  /** Le prix de l'année au magasin : « 29,99 € », 29.99, EUR. `null` si inconnu ou indicatif. */
  yearly: { label: string; price: number; currency: string | undefined } | null
}): OfferMoney | null {
  const { stopped, yearly } = p
  // Ses réponses sont en euros : face à un autre prix, rien à comparer.
  if (!stopped || !yearly || yearly.currency !== 'EUR') return null
  if (stopped.euros < yearly.price * WORTH_COMPARING) return null
  return {
    euros: Math.round(stopped.euros),
    said: stopped.said,
    premium: { value: yearly.label, caption: 'par an avec Premium' },
  }
}
