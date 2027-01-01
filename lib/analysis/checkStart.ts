/**
 * Quand une vérification « pour toi » part. Pur, essayé dans `lib/__tests__/checkStart.test.ts`.
 *
 * Une réponse gratuite ne part que d'un toucher : le bouton vert de la fiche, ou « Voir mon
 * score » sur l'accueil, qui vaut ce bouton (Brian, 01/01/2027). Une demande, une réponse :
 * elle ne sert qu'une fois, et elle tombe s'il n'en reste plus. Sinon une fiche restée
 * ouverte prendrait toute seule la réponse du lundi.
 */
export interface CheckFacts {
  /** Profil lu, accord santé donné, sa peau ou ses cheveux dits. */
  ready: boolean
  /** Déjà vérifié. Pas `fresh` : à rafraîchir en silence, sans rien prendre. */
  saved: { fresh: boolean } | null
  /** Ne prend rien, ou déjà promis : Premium, produit du parcours, déjà payé, déjà en route. */
  free: boolean
  /** Elle a touché « Voir mon score », et rien n'est encore parti. */
  asked: boolean
  /** Il lui reste une réponse. `null` : pas encore lu. */
  left: boolean | null
}

/**
 *   - `run`     : elle part, l'anneau tourne ;
 *   - `refresh` : elle part sans rien changer à l'écran ;
 *   - `wait`    : demandée, on lit d'abord ce qu'il lui reste ;
 *   - `drop`    : demandée, mais plus de réponse. La carte se ferme ;
 *   - `stay`    : rien ne part.
 */
export type CheckStart = 'run' | 'refresh' | 'wait' | 'drop' | 'stay'

export function checkStart(f: CheckFacts): CheckStart {
  if (!f.ready) return 'stay'
  if (f.saved) return f.saved.fresh ? 'stay' : 'refresh'
  if (f.free) return 'run'
  if (!f.asked) return 'stay'
  if (f.left === null) return 'wait'
  return f.left ? 'run' : 'drop'
}
