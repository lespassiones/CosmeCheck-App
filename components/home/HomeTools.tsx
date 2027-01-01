/**
 * Les deux autres portes de l'accueil, chacune sur toute la largeur (Brian, 01/01/2027) :
 * sa routine, puis « Est-ce qu'il tient sa promesse ? » avec Perle qui lit le flacon. Une
 * image, un nom, et une ligne qui dit ce qu'on y trouve.
 *
 * « Demander à Perle » n'y est plus (01/01/2027) : sa bulle est déjà posée au-dessus, à
 * sa place habituelle, et deux Perle se cachaient l'une l'autre.
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'

import { PressableScale } from '@/components/design/motion'
import { colors } from '@/constants/colors'
import { cardEdge } from '@/constants/shadows'
import { ROUTES } from '@/constants/routes'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies } from '@/constants/typography'

const ROUTINE = require('@/assets/images/routine.webp')
const PERLE_READS = require('@/assets/images/onboarding/perle-loupe.webp')

const Door: FC<{ image: number; title: string; sub: string; label: string; onPress: () => void }> = ({
  image,
  title,
  sub,
  label,
  onPress,
}) => (
  <PressableScale
    onPress={onPress}
    scaleTo={0.98}
    haptic="secondary"
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityHint={sub}
    style={styles.door}
  >
    <Image source={image} style={styles.image} contentFit="contain" />
    <View style={styles.texts}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.sub}>{sub}</Text>
    </View>
    <Ionicons name="chevron-forward" size={18} color={colors.inkLight} />
  </PressableScale>
)

export const HomeTools: FC<{ onPromise: () => void }> = ({ onPromise }) => (
  <View style={styles.doors}>
    <Door
      image={ROUTINE}
      title="Ma routine"
      sub="Ce que tu utilises chaque jour, noté ensemble."
      label="Ma routine"
      onPress={() => router.push(ROUTES.TABS.ROUTINE)}
    />
    <Door
      image={PERLE_READS}
      title={"Est-ce qu'il tient\nsa promesse\u00a0?"}
      sub="Perle compare le devant et le dos du flacon."
      label="Vérifier la promesse d'un produit"
      onPress={onPromise}
    />
  </View>
)

const styles = StyleSheet.create({
  doors: { marginTop: spacing.block, gap: spacing.md },
  // Même surface que `WhiteCard`, avec l'effet de toucher des tuiles.
  door: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.base,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    ...cardEdge,
  },
  image: { width: 78, height: 78 },
  texts: { flex: 1, minWidth: 0 },
  title: { fontFamily: fontFamilies.bold, fontSize: 17, lineHeight: 22, letterSpacing: -0.2, color: colors.ink },
  sub: { fontFamily: fontFamilies.regular, fontSize: 14, lineHeight: 19, color: colors.inkMuted, marginTop: 3 },
})
