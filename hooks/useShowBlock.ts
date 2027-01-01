/**
 * « Voir mon score » lance la vérification : l'anneau doit se voir. Sous la carte du produit
 * il est déjà à l'écran sur la plupart des téléphones, et rien ne bouge. Sinon (petit écran,
 * grands caractères) la page descend doucement jusqu'à lui, sans déplacer un seul bloc.
 *
 * Le haut de la fiche arrive par morceaux (photo, note, catégorie) : on le suit, jusqu'à
 * ce que la personne touche l'écran.
 */
import { useRef } from 'react'
import type { LayoutChangeEvent, ScrollView } from 'react-native'

import { scrollToShow } from '@/lib/navigation/showBlock'

export function useShowBlock(wanted: boolean) {
  const scrollRef = useRef<ScrollView>(null)
  const seen = useRef({ view: 0, parent: 0, block: 0, height: 0 })
  const touched = useRef(!wanted)

  const learn = (part: Partial<typeof seen.current>) => {
    Object.assign(seen.current, part)
    if (touched.current) return
    const { view, parent, block, height } = seen.current
    const y = scrollToShow({ view, start: parent + block, height })
    if (y > 0) scrollRef.current?.scrollTo({ y, animated: true })
  }
  return {
    scrollRef,
    /** Sur la page qui défile. */
    onView: (e: LayoutChangeEvent) => learn({ view: e.nativeEvent.layout.height }),
    /** Sur ce qui contient le bloc, s'il n'est pas posé directement dans la page. */
    onParent: (e: LayoutChangeEvent) => learn({ parent: e.nativeEvent.layout.y }),
    onBlock: (e: LayoutChangeEvent) => learn({ block: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height }),
    onTouch: () => {
      touched.current = true
    },
  }
}
