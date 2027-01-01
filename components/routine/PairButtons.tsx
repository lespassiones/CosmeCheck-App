/**
 * Deux boutons côte à côte : sa promesse, en vert (Brian, 01/01/2027), et sa fiche. Chacun
 * prend la place de son mot ; en gros caractères, le deuxième passe dessous au lieu de couper.
 */
import type { FC } from 'react'
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native'

import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { radius } from '@/constants/spacing'
import { fontFamilies } from '@/constants/typography'
import { ROUTINE_ITEM } from '@/lib/offer/words'

export const PairButtons: FC<{
  /** `undefined` : pas encore lu. Le bouton garde sa place, sans mot qui change sous le doigt. */
  promised: boolean | undefined
  onPromise: () => void
  onSheet: () => void
}> = ({ promised, onPromise, onSheet }) => {
  const { width } = useWindowDimensions()
  const narrow = width < 350
  const size = narrow ? styles.small : styles.normal
  const label = ROUTINE_ITEM.promise(promised ?? false)
  return (
    <View style={styles.pair}>
      <Pressable
        onPress={onPromise}
        disabled={promised === undefined}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[styles.button, narrow && styles.tight, styles.green]}
      >
        <Text style={[styles.text, size, styles.onGreen, promised === undefined && styles.hidden]}>{label}</Text>
      </Pressable>
      <Pressable onPress={onSheet} accessibilityRole="button" accessibilityLabel={ROUTINE_ITEM.sheet} style={[styles.button, narrow && styles.tight]}>
        <Text style={[styles.text, size]}>{ROUTINE_ITEM.sheet}</Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  button: {
    flexGrow: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.gray200,
    backgroundColor: colors.surface,
  },
  tight: { paddingHorizontal: 8 },
  green: { backgroundColor: colors.verify, borderColor: colors.verify },
  text: { fontFamily: fontFamilies.semiBold, color: colors.ink, textAlign: 'center' },
  normal: { fontSize: 15, lineHeight: 20 },
  small: { fontSize: 14, lineHeight: 19 },
  onGreen: { color: colors.surface },
  hidden: { opacity: 0 },
})
