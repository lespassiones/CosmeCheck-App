/**
 * GlassCard : une carte blanche PLEINE (01/01/2027). Elle était en verre (flou et fond
 * translucide) ; elle a maintenant le même air que `WhiteCard`, sans en forcer la
 * largeur. Son nom est resté, pour les écrans qui s'en servent.
 */

import { type FC, type ReactNode } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'

import { colors } from '@/constants/colors'
import { radius as radiusTokens } from '@/constants/spacing'

interface Props {
  children: ReactNode
  style?: StyleProp<ViewStyle>
  padding?: number
}

export const GlassCard: FC<Props> = ({ children, style, padding = 20 }) => (
  <View style={[styles.card, { padding }, style]}>{children}</View>
)

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radiusTokens.card,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 6,
  },
})
