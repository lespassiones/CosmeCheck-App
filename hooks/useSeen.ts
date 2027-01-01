/**
 * « Vu » : le bloc est vraiment à l'écran, pas seulement dessiné plus bas (01/01/2027).
 *
 * Un bloc du bas de la fiche était compté comme vu à chaque ouverture : impossible de
 * savoir si la place du haut ou celle du bas fait mieux. Ici, il compte quand son titre et
 * le haut de ce qu'il montre sont dans la fenêtre, une fois par état.
 *
 * La page dit quand elle défile (`PageScroll`), le bloc mesure où il est. Rien ne se
 * redessine. Une fiche restée sous une autre garde ses mesures : elle ne compte pas.
 */
import { useCallback, useRef, type RefObject } from 'react'
import { Dimensions, type View } from 'react-native'
import { useFocusEffect } from 'expo-router'

/** Son titre et le haut des photos. */
const ENOUGH = 110
/** Le temps que la page se pose après un changement. */
const SETTLE_MS = 500

export interface PageScroll {
  /** À brancher sur `onScroll`. */
  moved: () => void
  listen: (fn: () => void) => () => void
}

export function createPageScroll(): PageScroll {
  const ears = new Set<() => void>()
  return {
    moved: () => ears.forEach((fn) => fn()),
    listen: (fn) => {
      ears.add(fn)
      return () => void ears.delete(fn)
    },
  }
}

/** `state` : ce qu'on voit du bloc. `null` : rien à voir encore. Un même état n'est dit qu'une fois. */
export function useSeen(block: RefObject<View | null>, page: PageScroll, state: string | null, onSeen: () => void): void {
  const said = useRef(new Set<string>())
  const tell = useRef(onSeen)
  tell.current = onSeen

  const watch = useCallback(() => {
    if (state === null || said.current.has(state)) return
    let stop = () => {}
    const look = () =>
      block.current?.measureInWindow((_x, y, _w, height) => {
        const shown = Math.min(y + height, Dimensions.get('window').height) - Math.max(y, 0)
        if (height <= 0 || shown < Math.min(ENOUGH, height) || said.current.has(state)) return
        said.current.add(state)
        stop()
        tell.current()
      })
    const settled = setTimeout(look, SETTLE_MS)
    const unlisten = page.listen(look)
    stop = () => {
      clearTimeout(settled)
      unlisten()
    }
    return () => stop()
  }, [block, page, state])
  useFocusEffect(watch)
}
