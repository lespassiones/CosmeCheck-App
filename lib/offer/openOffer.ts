/**
 * La seule porte vers l'offre : `openOffer('replacement', { count: 4 })`.
 *
 * POURQUOI une raison à chaque ouverture (31/12/2026) : l'offre reprend ce que
 * la personne voulait faire juste avant (son titre), et la même raison part avec
 * chaque évènement de l'achat. C'est ce qui dira quelle envie fait payer.
 *
 * Les nombres sont ceux de l'écran d'où l'on vient : ce qui est annoncé est
 * exactement ce qui s'ouvre. Jamais un nom de produit ni une réponse de santé.
 */
import { router } from 'expo-router'

import { ROUTES } from '@/constants/routes'
import { PAYWALL_SOURCES, type PaywallSource } from '@/lib/analytics/events'

export interface OfferNumbers {
  /** Le nombre du titre : remplaçants, produits scannés, points à regarder… */
  count?: number
  /** Le deuxième, s'il y en a un : produits sous 10 sur 20, produits à remplacer. */
  below?: number
  /** Le plus haut score, quand l'écran d'avant vient de l'annoncer : « Jusqu'à 100 % ». */
  best?: number
  /** Le produit en question est pour les cheveux : on dit « tes cheveux ». */
  hair?: boolean
  /** Elle vient d'en voir un en entier : « 10 autres produits ». */
  others?: boolean
  /** Ce que ces remplaçants ont de plus que le sien (`ReplacementKind`). Absent : ils lui vont mieux. */
  kind?: ReplacementKind
}

/**
 * Ce que l'offre a le droit de dire des remplaçants :
 *   - `also`  : le sien lui va déjà, eux aussi ;
 *   - `rated` : mieux notés que le sien, rien n'est vérifié pour elle ;
 *   - `noted` : bien notés, sans l'être plus que le sien ;
 *   - `each`  : un pour chacun de ses produits (« Tes remplacements »), pas plusieurs pour un seul.
 */
export const REPLACEMENT_KINDS = ['also', 'rated', 'noted', 'each'] as const
export type ReplacementKind = (typeof REPLACEMENT_KINDS)[number]

export function offerHref(source: PaywallSource, numbers: OfferNumbers = {}, extra: Record<string, string> = {}) {
  const params: Record<string, string> = { source, ...extra }
  if (numbers.count !== undefined) params.count = String(numbers.count)
  if (numbers.below !== undefined) params.below = String(numbers.below)
  if (numbers.best !== undefined) params.best = String(numbers.best)
  if (numbers.hair) params.hair = '1'
  if (numbers.others) params.others = '1'
  if (numbers.kind) params.kind = numbers.kind
  return { pathname: ROUTES.OFFRE.INDEX, params }
}

let opened = false

/** L'offre s'est ouverte pendant cette visite : ce n'est pas le moment de demander une note. */
export const offerOpened = (): boolean => opened

export function openOffer(source: PaywallSource, numbers?: OfferNumbers): void {
  opened = true
  router.push(offerHref(source, numbers) as never)
}

const readNumber = (value: unknown): number | undefined => {
  const n = typeof value === 'string' && /^\d{1,3}$/.test(value) ? Number(value) : NaN
  return Number.isFinite(n) ? n : undefined
}

/** Relit la raison d'une ouverture. Inconnue (vieux lien, notification) : `profile`. */
export function readOffer(params: Record<string, unknown>): { source: PaywallSource } & OfferNumbers {
  const source = PAYWALL_SOURCES.find((s) => s === params.source) ?? 'profile'
  return {
    source,
    count: readNumber(params.count),
    below: readNumber(params.below),
    best: readNumber(params.best),
    hair: params.hair === '1' ? true : undefined,
    others: params.others === '1' ? true : undefined,
    kind: REPLACEMENT_KINDS.find((k) => k === params.kind),
  }
}
