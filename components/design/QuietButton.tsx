/**
 * Un bouton de second rang : blanc, un filet, le texte en encre (01/01/2027).
 *
 * Un écran n'a qu'UN bouton rose, celui qui fait avancer. Tout le reste est ici :
 * visible, jamais en concurrence.
 */
import type { FC } from 'react'
import { StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'

type IconName = keyof typeof Ionicons.glyphMap

export const QuietButton: FC<{
  label: string
  onPress: () => void
  icon?: IconName
  iconColor?: string
  /** Une flèche après le mot : « ça ouvre la suite ». */
  after?: IconName
  disabled?: boolean
  accessibilityLabel?: string
  expanded?: boolean
  style?: StyleProp<ViewStyle>
}> = ({ label, onPress, icon, iconColor = colors.ink, after, disabled = false, accessibilityLabel, expanded, style }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel ?? label}
    accessibilityState={{ disabled, ...(expanded === undefined ? {} : { expanded }) }}
    style={[styles.button, style]}
  >
    {icon ? <Ionicons name={icon} size={18} color={iconColor} /> : null}
    <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
      {label}
    </Text>
    {after ? <Ionicons name={after} size={16} color={colors.inkLight} /> : null}
  </Pressable>
)

const styles = StyleSheet.create({
  button: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.gray300,
    backgroundColor: colors.surface,
  },
  label: { flexShrink: 1, fontFamily: fontFamilies.semiBold, fontSize: 15, color: colors.ink },
})
