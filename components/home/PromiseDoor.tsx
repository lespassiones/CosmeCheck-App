/**
 * « Est-ce qu'il tient sa promesse ? », sur toute la largeur de l'accueil, avec Perle qui
 * lit le flacon (Brian, 01/01/2027).
 *
 * La routine et « Demander à Perle » n'ont plus de carte ici (01/01/2027) : l'une a son
 * onglet en bas, l'autre sa bulle, toujours posée au-dessus.
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'

import { PressableScale } from '@/components/design/motion'
import { colors } from '@/constants/colors'
import { cardEdge } from '@/constants/shadows'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies } from '@/constants/typography'

const PERLE_READS = require('@/assets/images/onboarding/perle-loupe.webp')
const SUB = 'Perle compare le devant et le dos du flacon.'

export const PromiseDoor: FC<{ onPress: () => void }> = ({ onPress }) => (
  <PressableScale
    onPress={onPress}
    scaleTo={0.98}
    haptic="secondary"
    accessibilityRole="button"
    accessibilityLabel="Vérifier la promesse d'un produit"
    accessibilityHint={SUB}
    style={styles.door}
  >
    <Image source={PERLE_READS} style={styles.image} contentFit="contain" />
    <View style={styles.texts}>
      <Text style={styles.title}>{"Est-ce qu'il tient\nsa promesse\u00a0?"}</Text>
      <Text style={styles.sub}>{SUB}</Text>
    </View>
    <Ionicons name="chevron-forward" size={18} color={colors.inkLight} />
  </PressableScale>
)

const styles = StyleSheet.create({
  // Même surface que `WhiteCard`, avec l'effet de toucher des tuiles.
  door: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.block,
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
