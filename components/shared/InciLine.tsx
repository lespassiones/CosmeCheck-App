/**
 * Une ligne qui cite un ingrédient : son nom français se lit, celui de l'emballage
 * suit en petit et en gris (« huile de ricin hydrogénée (PEG-40 Hydrogenated Castor
 * Oil) »). Les mots viennent de `lib/inci/displayName.ts`.
 */
import type { FC } from 'react'
import { Text, type StyleProp, type TextStyle } from 'react-native'

import { colors } from '@/constants/colors'
import { splitSmall } from '@/lib/inci/displayName'

export const InciLine: FC<{ text: string; size: number; lineHeight?: number; style?: StyleProp<TextStyle> }> = ({
  text,
  size,
  lineHeight = Math.round(size * 1.34),
  style,
}) => (
  <Text style={[style, { fontSize: size, lineHeight }]}>
    {splitSmall(text).map((part, i) =>
      part.small ? (
        <Text key={i} style={{ fontSize: Math.round(size * 1.68) / 2, color: colors.inkMuted }}>
          {part.text}
        </Text>
      ) : (
        part.text
      ),
    )}
  </Text>
)
