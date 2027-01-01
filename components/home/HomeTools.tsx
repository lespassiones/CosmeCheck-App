/**
 * Les trois autres portes de l'accueil : sa routine, Perle, une promesse à vérifier.
 * Des cartes blanches comme toutes les autres, sans couleur à elles : la seule couleur
 * d'action est le rose, et elle est sur le bouton du haut.
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'

import { PressableScale } from '@/components/design/motion'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'

const ROUTINE = require('@/assets/images/routine.webp')
const PERLE = require('@/assets/images/onboarding/perle.webp')
const PERLE_READS = require('@/assets/images/onboarding/perle-loupe.webp')

const Title: FC<{ text: string }> = ({ text }) => (
  <View style={styles.head}>
    <Text style={styles.title}>{text}</Text>
    <Ionicons name="chevron-forward" size={18} color={colors.inkLight} style={styles.chevron} />
  </View>
)

export const HomeTools: FC<{ onPromise: () => void }> = ({ onPromise }) => (
  <View style={styles.tools}>
    <View style={styles.pair}>
      <PressableScale
        onPress={() => router.push(ROUTES.TABS.ROUTINE)}
        scaleTo={0.97}
        haptic="secondary"
        accessibilityRole="button"
        accessibilityLabel="Ma routine"
        style={[styles.card, styles.half]}
      >
        <Title text={'Ma\nroutine'} />
        <Image source={ROUTINE} style={styles.routine} contentFit="contain" />
      </PressableScale>
      <PressableScale
        onPress={() => router.push(ROUTES.ADVISOR.INDEX)}
        scaleTo={0.97}
        haptic="secondary"
        accessibilityRole="button"
        accessibilityLabel="Demander à Perle"
        style={[styles.card, styles.half]}
      >
        <Title text={'Demander\nà Perle'} />
        <Image source={PERLE} style={styles.perle} contentFit="contain" />
      </PressableScale>
    </View>
    <PressableScale
      onPress={onPromise}
      scaleTo={0.98}
      haptic="secondary"
      accessibilityRole="button"
      accessibilityLabel="Vérifier la promesse d'un produit"
      style={[styles.card, styles.wide]}
    >
      <Image source={PERLE_READS} style={styles.reads} contentFit="contain" />
      <View style={styles.wideTexts}>
        <Text style={styles.title}>{"Est-ce qu'il tient\nsa promesse ?"}</Text>
        <Text style={styles.sub}>Perle compare le devant et le dos du flacon.</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.inkLight} />
    </PressableScale>
  </View>
)

const styles = StyleSheet.create({
  tools: { marginTop: spacing.xl, gap: spacing.md },
  pair: { flexDirection: 'row', gap: spacing.md },
  // Même surface que `WhiteCard`, avec l'effet de toucher des tuiles.
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 6,
  },
  half: { flex: 1, minHeight: 156, padding: spacing.base, paddingBottom: spacing.md, justifyContent: 'space-between' },
  head: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  title: { ...typography.cardTitle, fontSize: 17.5, lineHeight: 22, color: colors.ink, flexShrink: 1 },
  chevron: { marginTop: 2 },
  routine: { alignSelf: 'center', width: 126, height: 80 },
  perle: { alignSelf: 'center', width: 76, height: 84 },
  wide: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.base },
  reads: { width: 78, height: 78 },
  wideTexts: { flex: 1, minWidth: 0 },
  sub: { fontFamily: fontFamilies.regular, fontSize: 14, lineHeight: 19, color: colors.inkMuted, marginTop: 3 },
})
