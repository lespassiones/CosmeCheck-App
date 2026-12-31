/**
 * Une seule recherche de code-barres compte : la dernière lancée.
 *
 * POURQUOI : pendant la recherche d'un code mal lu, la caméra voit en général
 * le vrai code une seconde plus tard. C'est lui le bon : la réponse du premier
 * ne doit plus rien afficher, surtout pas « pas dans notre base ».
 *
 * POURQUOI un code remplacé ne revient pas : avec deux codes dans le cadre (un
 * rayon, une étiquette), les lectures alternent. Sans cette règle, chacun
 * remplacerait l'autre sans fin, et le serveur couperait à 20 recherches par
 * minute. Il redevient possible dès qu'une réponse est affichée.
 */
export interface LatestLookup {
  /**
   * Numéro de la recherche à lancer pour ce code, qui devient la seule à
   * compter. `null` si ce code est déjà cherché, ou déjà remplacé par un autre
   * pendant cette recherche.
   */
  start: (code: string) => number | null
  /**
   * À appeler quand la réponse arrive. `true` si elle compte encore ; `false`
   * si un autre code a pris la place, ou si la recherche a été abandonnée.
   */
  settle: (turn: number) => boolean
  /**
   * Abandonne la recherche en cours (écran quitté, caméra refermée, produit déjà
   * affiché relu). Rend `true` s'il y en avait une.
   */
  cancel: () => boolean
}

export function createLatestLookup(): LatestLookup {
  let turn = 0
  let current: number | null = null
  const tried = new Set<string>()

  const close = () => {
    current = null
    tried.clear()
  }

  return {
    start(code) {
      if (tried.has(code)) return null
      tried.add(code)
      turn += 1
      current = turn
      return turn
    },
    settle(answered) {
      if (current !== answered) return false
      close()
      return true
    },
    cancel() {
      const pending = current !== null
      close()
      return pending
    },
  }
}
