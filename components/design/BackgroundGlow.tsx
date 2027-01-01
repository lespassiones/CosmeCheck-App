/**
 * Le fond de chaque écran : uni, et le même partout (01/01/2027).
 *
 * C'étaient de grands ronds pastel roses, violets et bleus. Retirés : l'appli avait un
 * autre air que le parcours d'arrivée, et une note se lit mieux sur un fond calme.
 */

import { memo } from 'react'
import { StyleSheet, View } from 'react-native'

import { colors } from '@/constants/colors'

export const BackgroundGlow = memo(function BackgroundGlow() {
  return <View pointerEvents="none" style={styles.fill} />
})

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.bg, zIndex: -1 },
})
