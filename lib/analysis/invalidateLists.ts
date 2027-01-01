/**
 * Listes qui affichent des analyses, à marquer périmées quand une analyse est
 * créée, renommée ou supprimée.
 *
 * POURQUOI : les onglets restent montés et `refetchOnWindowFocus` est coupé.
 * Seul le tableau de bord était rafraîchi après une analyse : l'Historique ne
 * montrait pas le nouveau produit, et après une suppression la tuile « Dernière
 * analyse », les Favoris ou la Routine gardaient un produit disparu.
 * Une liste sans observateur est seulement marquée périmée (rechargée à sa
 * prochaine ouverture) ; une liste d'un onglet monté (Historique, Accueil) est
 * relue tout de suite, une requête chacune.
 */
import type { QueryClient } from '@tanstack/react-query'

import { CHECKED_PRODUCTS_KEY } from '@/lib/offer/keys'

export const ANALYSIS_LIST_ROOT_KEYS = [
  'history',
  // Scans de l'Historique (hooks/useScanHistory) : relus à l'ouverture de l'onglet.
  'scan-history',
  'dashboard',
  'favorites',
  'has-analyses',
  'routine-eligible-analyses',
  // Le bilan : un produit vérifié puis supprimé n'y est plus.
  CHECKED_PRODUCTS_KEY,
] as const

export function invalidateAnalysisLists(
  queryClient: QueryClient,
  opts: { routine?: boolean } = {},
): void {
  for (const key of ANALYSIS_LIST_ROOT_KEYS) {
    void queryClient.invalidateQueries({ queryKey: [key] })
  }
  // Suppression : la routine peut référencer l'analyse retirée.
  if (opts.routine) void queryClient.invalidateQueries({ queryKey: ['routine'] })
}

/**
 * Cette vérification change-t-elle ce que les autres écrans montrent ? Un score prêt, toujours,
 * même recalculé en silence. Un refus, seulement quand elle l'a demandé.
 */
export const changesLists = (status: string, quiet: boolean): boolean =>
  status === 'ready' || (status === 'locked' && !quiet)

/** Un produit vient d'être vérifié pour elle : ses réponses restantes, son bilan et sa routine changent. */
export function invalidateAfterCheck(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: ['credits'] })
  // La routine garde le résultat de chaque produit : sans ça, il y restait « à vérifier ».
  void queryClient.invalidateQueries({ queryKey: ['routine'] })
  void queryClient.invalidateQueries({ queryKey: [CHECKED_PRODUCTS_KEY] })
}
