/**
 * Le numéro du titre des alternatives d'un produit pas encore vérifié (`lib/offer/titleTurn.ts`).
 * `null` : le téléphone n'a pas encore rendu la mémoire des titres. On attend sans rien
 * écrire, pour que le titre ne change jamais sous les yeux.
 */
import { useEffect, useState } from 'react'

import { currentTurn, loadTurn, pickTitle, rememberTitle, type TitleNo, type TitleTruth } from '@/lib/offer/titleTurn'

export function useAlternativeTitle(p: TitleTruth & { code: string; /** Le titre est à l'écran : il est retenu. */ shown: boolean }): TitleNo | null {
  const [, setReady] = useState(currentTurn() !== null)
  useEffect(() => {
    let here = true
    void loadTurn().then(() => here && setReady(true))
    return () => {
      here = false
    }
  }, [])

  const turn = currentTurn()
  const title = turn && pickTitle(turn, p.code, p)
  useEffect(() => {
    if (p.shown && title) rememberTitle(p.code, title)
  }, [p.shown, p.code, title])
  return title
}
