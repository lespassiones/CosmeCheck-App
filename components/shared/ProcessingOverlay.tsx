/**
 * Pendant que l'analyse lit une composition : un code-barres, et le trait rose du lecteur
 * qui le parcourt. Juste après, la fiche s'ouvre et ce code est devenu la bande du produit
 * (`components/design/Band`) : l'étiquette de devant, puis celle de derrière.
 *
 * Plein écran : rien ne se touche tant que la réponse n'est pas là.
 */

import { type FC, useEffect } from 'react'
import { Modal, StyleSheet, Text, View } from 'react-native'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'

import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'

interface Props {
  visible: boolean
  message?: string
}

const WIDTH = 176
const HEIGHT = 52
const LINE = 3

/** Largeurs d'un vrai code-barres : une barre, un vide, une barre… Dessiné une fois pour toutes. */
const CODE = (() => {
  let x = 0
  let d = ''
  ;[...'11132112122214112311141113112312132111211'].forEach((module, i) => {
    const width = Number(module)
    if (i % 2 === 0) d += `M${x} 0h${width}v1h-${width}z`
    x += width
  })
  return { d, width: x }
})()

const Reading: FC = () => {
  const x = useSharedValue(0)
  useEffect(() => {
    x.value = withRepeat(
      withTiming(WIDTH - LINE, { duration: 950, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.System }),
      -1,
      true,
      undefined,
      ReduceMotion.System,
    )
  }, [x])
  const line = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))
  return (
    <View style={styles.code} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={WIDTH} height={HEIGHT} viewBox={`0 0 ${CODE.width} 1`} preserveAspectRatio="none">
        <Path d={CODE.d} fill={colors.ink} />
      </Svg>
      <Animated.View style={[styles.line, line]} />
    </View>
  )
}

export const ProcessingOverlay: FC<Props> = ({ visible, message = 'On lit sa composition…' }) => (
  <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
    <View style={styles.backdrop}>
      <View style={styles.card} accessibilityLiveRegion="polite">
        <Reading />
        <Text style={styles.message}>{message}</Text>
        <Text style={styles.note}>Garde l'appli ouverte.</Text>
      </View>
    </View>
  </Modal>
)

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  card: {
    width: 288,
    maxWidth: '100%',
    alignItems: 'center',
    paddingVertical: spacing['2xl'],
    paddingHorizontal: spacing.xl,
    borderRadius: radius.card,
    backgroundColor: colors.surface,
  },
  code: { width: WIDTH, height: HEIGHT },
  line: {
    position: 'absolute',
    top: -8,
    left: 0,
    width: LINE,
    height: HEIGHT + 16,
    borderRadius: LINE,
    backgroundColor: colors.rose,
  },
  message: { ...typography.h4, color: colors.ink, textAlign: 'center', marginTop: spacing.xl },
  note: { ...typography.small, color: colors.inkMuted, textAlign: 'center', marginTop: spacing.xs },
})
