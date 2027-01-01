/**
 * Les trois autres portes de l'accueil : sa routine, Perle, une promesse à vérifier.
 * Trois petites cartes sur une ligne, sans couleur à elles : la seule couleur d'action
 * est le rose, et elle est sur le bouton du haut.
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
const PERLE = require('@/assets/images/onboarding/perle.webp')
const PERLE_READS = require('@/assets/images/onboarding/perle-loupe.webp')

export const HomeTools: FC<{ onPromise: () => void }> = ({ onPromise }) => (
  <View style={styles.tools}>
    {[
      { label: 'Ma\nroutine', image: ROUTINE, open: () => router.push(ROUTES.TABS.ROUTINE) },
      { label: 'Demander\nà Perle', image: PERLE, open: () => router.push(ROUTES.ADVISOR.INDEX) },
      { label: 'Tient-il sa\npromesse ?', image: PERLE_READS, open: onPromise },
    ].map(({ label, image, open }) => (
      <PressableScale
        key={label}
        onPress={open}
        haptic="secondary"
        accessibilityRole="button"
        accessibilityLabel={label.replace('\n', ' ')}
        style={styles.card}
      >
        <Image source={image} style={styles.image} contentFit="contain" />
        <Text style={styles.label}>{label}</Text>
      </PressableScale>
    ))}
  </View>
)

const styles = StyleSheet.create({
  tools: { flexDirection: 'row', gap: 10, marginTop: spacing.block },
  // Même surface que `WhiteCard`, avec l'effet de toucher des tuiles.
  card: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: 6,
    paddingVertical: spacing.base,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    ...cardEdge,
  },
  image: { width: '100%', height: 64 },
  label: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.ink, textAlign: 'center' },
})
