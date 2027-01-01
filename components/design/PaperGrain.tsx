/**
 * Le grain du papier, sur le fond des écrans clairs (Brian, 01/01/2027). Premier enfant d'un
 * fond `colors.bg` : il ne bouge pas quand la page défile, et les cartes posées dessus restent
 * blanches et unies. Sa force : `constants/paper.ts`.
 *
 * Une petite image posée bord à bord, un point de l'image sur un point de l'écran quelle que
 * soit sa densité : rien n'est agrandi, donc ni couture ni moiré. Toutes les copies partagent
 * la même image en mémoire (1 Mo), et rien n'est redessiné pendant le défilement.
 *
 * `bar` : un en-tête ou un pied d'écran, qui cache ce qui défile dessous. Bien moins haut,
 * il en pose moins.
 */
import { memo } from 'react'
import { Dimensions, Image, PixelRatio, StyleSheet, View } from 'react-native'

import { GRAIN } from '@/constants/paper'

// Deux finesses, `@2x` et `@3x` : le grain garde la même taille à l'œil.
const TILE = require('@/assets/images/paper/grain.webp')
/** Côté de l'image, en points réels de l'écran. */
const TILE_PIXELS = 512
/** Un en-tête avec sa recherche, en gros caractères. */
const BAR_MAX = 380

export const PaperGrain = memo(function PaperGrain({ bar = false }: { bar?: boolean }) {
  if (GRAIN <= 0) return null
  const screen = Dimensions.get('screen')
  const side = TILE_PIXELS / PixelRatio.get()
  const columns = Math.ceil(screen.width / side)
  const rows = Math.ceil((bar ? BAR_MAX : screen.height) / side)
  return (
    <View style={styles.paper} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {Array.from({ length: columns * rows }, (_, i) => (
        <Image
          key={i}
          source={TILE}
          fadeDuration={0}
          style={{
            position: 'absolute',
            left: (i % columns) * side,
            top: Math.floor(i / columns) * side,
            width: side,
            height: side,
            opacity: GRAIN,
          }}
        />
      ))}
    </View>
  )
})

const styles = StyleSheet.create({
  paper: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
})
