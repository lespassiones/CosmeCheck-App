/**
 * Rien à proposer, même en allant plus loin : la vraie raison, pour la dire au lieu de « rien ».
 * Aucun réseau, aucune IA. Sur 1 879 fiches ouvertes par de vraies personnes, 2,1 % arrivent ici
 * (01/01/2027).
 */
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { isTreatment } from '@/lib/catalog/sameUse'
import { shelfTop } from '@/lib/catalog/shelfTop'

export type LastWord =
  /** Un traitement (poux, verrue, brûlure) : rien à la place, on l'envoie chez son pharmacien. */
  | 'treatment'
  /** On ne sait pas ce que c'est : « C'est quoi ? », et la recherche repart. */
  | 'what'
  /** Un parfum, et elle évite le parfum : aucun ne lui ira. */
  | 'perfume'
  /** Il est parmi les 10 % les mieux notés de son rayon. */
  | 'best'
  /** Il est bien noté (14 sur 20 et plus). */
  | 'good'
  /** Un rasoir, un accessoire : il se choisit à l'usage, pas à sa composition. */
  | 'tool'
  /** Rien trouvé : ce qu'il faut chercher en magasin. */
  | 'seek'

export function lastWord(p: {
  name: string | null
  /** Le rayon où l'on a cherché. */
  category: string | null
  /** La note affichée sur sa fiche, sur 20. */
  note: number | null
  /** Son score à elle, une fois vérifié. `null` : pas encore. */
  mine: number | null
  avoidsPerfume: boolean
  /** La recherche n'a pas su dans quel rayon le ranger. */
  noShelf: boolean
}): LastWord {
  if (isTreatment({ name: p.name, category: p.category })) return 'treatment'
  if (p.noShelf || !p.category) return 'what'
  if (p.avoidsPerfume && p.category.startsWith('parfum/')) return 'perfume'
  if (/rasoir|accessoires/.test(p.category)) return 'tool'
  // Vérifié, et il ne lui va pas : le dire « parmi les mieux notés » la laisserait sans solution.
  const fits = p.mine === null || p.mine >= GOOD_FOR_YOU
  const top = shelfTop(p.category)
  if (fits && p.note !== null && top !== null && p.note >= top) return 'best'
  if (fits && p.note !== null && p.note >= 14) return 'good'
  return 'seek'
}
