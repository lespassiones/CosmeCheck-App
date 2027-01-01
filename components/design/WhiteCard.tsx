/**
 * La carte de l'appli : du blanc plein posé sur le papier, un filet, aucune ombre
 * (01/01/2027). Avec `onPress`, toute la carte se touche. Sans marge (`padding={0}`), c'est
 * une liste : ses coins coupent la photo de la première et de la dernière ligne.
 */

import { type FC, type ReactNode } from 'react'
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native'
import * as Haptics from 'expo-haptics'

import { colors } from '@/constants/colors'
import { cardEdge } from '@/constants/shadows'
import { radius as radiusTokens } from '@/constants/spacing'

interface Props {
  children: ReactNode
  style?: StyleProp<ViewStyle>
  onPress?: () => void
  padding?: number
  borderRadius?: number
  /** Carte qui se touche : ce que le lecteur d'écran en dit, d'une traite. */
  accessibilityLabel?: string
}

export const WhiteCard: FC<Props> = ({
  children,
  style,
  onPress,
  padding = 20,
  borderRadius = radiusTokens.card,
  accessibilityLabel,
}) => {
  const base: ViewStyle = {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius,
    padding,
    overflow: padding === 0 ? 'hidden' : undefined,
    ...cardEdge,
  }

  if (!onPress) {
    return <View style={[base, style]}>{children}</View>
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPressIn={() => {
        Haptics.selectionAsync().catch(() => {})
      }}
      style={({ pressed }) => [
        base,
        pressed && { backgroundColor: colors.gray50 },
        style,
      ]}
    >
      {children}
    </Pressable>
  )
}
