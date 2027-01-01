/**
 * Son score « pour toi » sur chaque produit déjà vérifié, par code-barres (ou par analyse
 * quand il n'y en a pas). Le même nombre partout : accueil, historique, routine.
 *
 * Vide sans son accord santé : la ligne montre alors les étoiles de la composition.
 */
import { useMemo } from 'react'

import { useOfferPerson } from '@/hooks/useOfferPerson'

export function useMyScores(): ReadonlyMap<string, number> {
  const { person } = useOfferPerson()
  return useMemo(
    () => new Map(person.personal ? person.bilan.checked.map((c) => [c.key, c.score]) : []),
    [person],
  )
}
