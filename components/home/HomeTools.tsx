/**
 * Les deux autres portes de l'accueil : sa routine, et une promesse à vérifier. Le mot en
 * haut, pour qu'on le lise avant de faire défiler ; l'image dessous.
 *
 * « Demander à Perle » n'y est plus (01/01/2027) : sa bulle est déjà posée au-dessus, à
 * sa place habituelle, et deux Perle se cachaient l'une l'autre.
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { router } from 'expo-router'

import { PressableScale } from '@/components/design/motion'
import { colors } from '@/constants/colors'
import { cardEdge } from '@/constants/shadows'
import { ROUTES } from '@/constants/routes'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies } from '@/constants/typography'

const ROUTINE = require('@/assets/images/routine.webp')
/** Ce que dit le devant du flacon, et ce que dit sa liste. */
const PROMISE = require('@/assets/images/onboarding/labels-collage.webp')

export const HomeTools: FC<{ onPromise: () => void }> = ({ onPromise }) => (
  <View style={styles.tools}>
    {[
      { label: 'Ma\nroutine', image: ROUTINE, open: () => router.push(ROUTES.TABS.ROUTINE) },
      { label: 'Tient-il sa\npromesse ?', image: PROMISE, open: onPromise },
    ].map(({ label, image, open }) => (
      <PressableScale
        key={label}
        onPress={open}
        haptic="secondary"
        accessibilityRole="button"
        accessibilityLabel={label.replace('\n', ' ')}
        style={styles.card}
      >
        <Text style={styles.label}>{label}</Text>
        <Image source={image} style={styles.image} contentFit="contain" />
      </PressableScale>
    ))}
  </View>
)

const styles = StyleSheet.create({
  tools: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.block },
  // Même surface que `WhiteCard`, avec l'effet de toucher des tuiles.
  card: {
    flex: 1,
    gap: spacing.md,
    padding: spacing.base,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    ...cardEdge,
  },
  label: { fontFamily: fontFamilies.bold, fontSize: 17, lineHeight: 22, color: colors.ink },
  image: { width: '100%', height: 92 },
})
