/**
 * La bande : le dos du flacon en une ligne. Un trait par ingrédient, dans l'ordre de
 * l'étiquette, à la couleur de sa note (`lib/analysis/band`).
 *
 * C'est le détail qui fait reconnaître CosmeCheck : elle suit un produit partout, de son
 * scan à son historique. Elle ne s'affiche que pour une liste vraiment lue.
 *
 * Un tracé par couleur, étiré à la largeur : cinq formes au plus, même dans une longue
 * liste. `draw` la fait se dessiner une fois, de gauche à droite : réservé à l'écran qui
 * l'annonce, jamais dans une liste.
 */
import { memo, useEffect, useMemo } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'

import { colors } from '@/constants/colors'
import { bandLabel, bandPaths, type BandTone } from '@/lib/analysis/band'

interface Props {
  band: readonly BandTone[]
  height?: number
  /** Se dessine une fois, après ce délai (ms). */
  draw?: number
  style?: StyleProp<ViewStyle>
  /** Dans une ligne déjà lue en entier par le lecteur d'écran. */
  silent?: boolean
}

export const Band = memo(function Band({ band, height = 10, draw, style, silent = false }: Props) {
  const { width, paths } = useMemo(() => bandPaths(band), [band])
  const grow = useSharedValue(draw === undefined ? 1 : 0)
  useEffect(() => {
    if (draw === undefined) return
    grow.value = withDelay(
      draw,
      withTiming(1, { duration: 620, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System }),
      ReduceMotion.System,
    )
  }, [draw, grow])
  const bar = useAnimatedStyle(() => ({ transform: [{ scaleX: grow.value }] }))

  return (
    <View
      style={[{ height }, style]}
      accessible={!silent}
      accessibilityRole={silent ? undefined : 'image'}
      accessibilityLabel={silent ? undefined : bandLabel(band)}
    >
      <Animated.View style={[styles.bar, bar]}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${width} 1`} preserveAspectRatio="none">
          {paths.map(({ tone, d }) => (
            <Path key={tone ?? 'inconnu'} d={d} fill={tone ? colors.halfDonut[tone] : colors.halfDonut.empty} />
          ))}
        </Svg>
      </Animated.View>
    </View>
  )
})

const styles = StyleSheet.create({
  bar: { flex: 1, transformOrigin: 'left' },
})
