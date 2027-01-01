/**
 * Table de prix de repli, GÉNÉRÉE depuis l'API App Store Connect.
 *
 * Pourquoi elle existe : le 04/09/2026, un iPhone affichait « … » à la place
 * des deux prix, badge d'économie et essai gratuit absents, bouton figé sur un
 * spinner. Le magasin n'avait pas répondu et le paywall n'avait rien à montrer.
 * Un écran d'abonnement sans prix ne vend rien, et un vérificateur d'Apple qui
 * le voit refuse la build (règle 3.1.2 : prix lisible avant l'achat).
 *
 * Ce que cette table n'est PAS : une source de vérité pour encaisser. Le prix
 * qui compte reste celui de la feuille de paiement, et lui vient de StoreKit.
 * Ces chiffres servent UNIQUEMENT à afficher un ordre de grandeur juste quand
 * le magasin est muet ; l'écran doit alors le dire (« prix indicatif ») et
 * proposer de réessayer, jamais faire croire à un achat possible.
 *
 * Source : GET /v1/subscriptions/{id}/prices sur les deux abonnements du groupe
 * « Cosme Check Premium » (premium_yearly, premium_monthly), 175 territoires.
 * Relevé du 2027-01-01.
 *
 * À RÉGÉNÉRER à chaque changement de tarif dans App Store Connect, sinon
 * l'écran affichera un ancien prix les jours où le magasin ne répond pas.
 * Procédure : `node scripts/fetch_appstore_prices.js`.
 *
 * Forme : `[annuel, mensuel]` dans la devise du territoire. Apple n'applique
 * qu'un palier par devise, sauf en USD et en EUR, et nous fixons à part le prix
 * de l'année en Afrique : d'où les dérogations par région plus bas.
 */

/** Date du relevé, vérifiable en revue. */
export const FALLBACK_PRICES_ASOF = '2027-01-01'

/** Nombre de territoires couverts par le relevé. */
export const FALLBACK_PRICES_TERRITORIES = 175

/** Palier courant de chaque devise : `[annuel, mensuel]`. */
export const PRICES_BY_CURRENCY: Record<string, readonly [number, number]> = {
  AED: [99.99, 34.99],
  AUD: [39.99, 14.99],
  BRL: [149.9, 59.9],
  CAD: [34.99, 11.99],
  CHF: [20, 8],
  CLP: [29990, 9990],
  CNY: [168, 58],
  COP: [99900, 39900],
  CZK: [699, 249],
  DKK: [199, 79],
  EGP: [849.99, 499.99],
  EUR: [29.99, 9.99],
  GBP: [24.99, 8.99],
  HKD: [188, 68],
  HUF: [9990, 3990],
  IDR: [499000, 149000],
  ILS: [79.9, 29.9],
  INR: [2499, 999],
  JPY: [4000, 1500],
  KRW: [44000, 15000],
  KZT: [14990, 4990],
  MXN: [499, 199],
  MYR: [119.9, 39.9],
  NGN: [21900, 14900],
  NOK: [299, 99],
  NZD: [49.99, 14.99],
  PEN: [99.9, 39.9],
  PHP: [1490, 599],
  PKR: [6900, 2500],
  PLN: [99.99, 39.99],
  QAR: [99.99, 29.99],
  RON: [129.99, 49.99],
  RUB: [2290, 799],
  SAR: [99.99, 39.99],
  SEK: [299, 119],
  SGD: [34.98, 12.98],
  THB: [999, 299],
  TRY: [1499.99, 499.99],
  TWD: [790, 290],
  TZS: [43900, 24900],
  USD: [24.99, 8.99],
  VND: [799000, 299000],
  ZAR: [289.99, 199.99],
}

/**
 * Dérogations par région (ISO 3166-1 alpha-2), pour les devises où Apple
 * applique plusieurs paliers : `[annuel, mensuel, devise]`.
 *
 * Exemple : le Monténégro paie en euros, mais un palier sous la zone euro, et
 * l'Ukraine paie en dollars un palier au-dessus des États-Unis.
 */
export const PRICES_BY_REGION: Record<string, readonly [number, number, string]> = {
  AL: [29.99, 9.99, 'USD'],
  AM: [29.99, 9.99, 'USD'],
  AO: [15.99, 8.99, 'USD'],
  AZ: [29.99, 9.99, 'USD'],
  BB: [29.99, 9.99, 'USD'],
  BF: [15.99, 8.99, 'USD'],
  BH: [29.99, 9.99, 'USD'],
  BJ: [15.99, 9.99, 'USD'],
  BS: [29.99, 9.99, 'USD'],
  BW: [15.99, 8.99, 'USD'],
  BY: [29.99, 9.99, 'USD'],
  CD: [15.99, 8.99, 'USD'],
  CG: [15.99, 8.99, 'USD'],
  CI: [15.99, 9.99, 'USD'],
  CM: [15.99, 9.99, 'USD'],
  CV: [15.99, 8.99, 'USD'],
  DZ: [15.99, 8.99, 'USD'],
  GA: [15.99, 8.99, 'USD'],
  GE: [29.99, 9.99, 'USD'],
  GH: [15.99, 9.99, 'USD'],
  GM: [15.99, 8.99, 'USD'],
  GW: [15.99, 8.99, 'USD'],
  IS: [29.99, 9.99, 'USD'],
  KE: [15.99, 9.99, 'USD'],
  KG: [29.99, 9.99, 'USD'],
  KH: [29.99, 9.99, 'USD'],
  LA: [29.99, 9.99, 'USD'],
  LR: [15.99, 8.99, 'USD'],
  LY: [15.99, 8.99, 'USD'],
  MA: [15.99, 8.99, 'USD'],
  MD: [29.99, 9.99, 'USD'],
  ME: [24.99, 7.99, 'EUR'],
  MG: [15.99, 8.99, 'USD'],
  ML: [15.99, 8.99, 'USD'],
  MR: [15.99, 8.99, 'USD'],
  MU: [15.99, 9.99, 'USD'],
  MW: [15.99, 8.99, 'USD'],
  MZ: [15.99, 8.99, 'USD'],
  NA: [15.99, 8.99, 'USD'],
  NE: [15.99, 8.99, 'USD'],
  NP: [29.99, 9.99, 'USD'],
  RW: [15.99, 8.99, 'USD'],
  SC: [15.99, 8.99, 'USD'],
  SL: [15.99, 8.99, 'USD'],
  SN: [15.99, 9.99, 'USD'],
  SR: [29.99, 9.99, 'USD'],
  ST: [15.99, 8.99, 'USD'],
  SZ: [15.99, 8.99, 'USD'],
  TD: [15.99, 8.99, 'USD'],
  TJ: [29.99, 9.99, 'USD'],
  TN: [15.99, 8.99, 'USD'],
  UA: [29.99, 9.99, 'USD'],
  UG: [15.99, 9.99, 'USD'],
  UZ: [29.99, 9.99, 'USD'],
  ZM: [15.99, 9.99, 'USD'],
  ZW: [15.99, 9.99, 'USD'],
}

/**
 * Devise servie quand ni la région ni la devise de l'appareil ne sont connues.
 * Le dollar est le palier « reste du monde » d'Apple, celui du plus grand
 * nombre de territoires, dont les États-Unis.
 */
export const DEFAULT_CURRENCY = 'USD'
