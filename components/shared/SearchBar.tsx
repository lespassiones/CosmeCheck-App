/**
 * Le champ de recherche : une pilule blanche, une loupe, et de quoi tout effacer dès qu'il
 * y a du texte. Contrôlé par l'écran.
 */

import { type FC, type RefObject, useState } from 'react'
import {
  ActivityIndicator,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { radius } from '@/constants/spacing'

interface Props {
  value: string
  onChangeText: (text: string) => void
  placeholder?: string
  onClear?: () => void
  /** Pour ouvrir le clavier en arrivant. */
  inputRef?: RefObject<TextInput | null>
  /** La réponse arrive : une attente à la place de la croix. */
  busy?: boolean
  style?: StyleProp<ViewStyle>
}

export const SearchBar: FC<Props> = ({
  value,
  onChangeText,
  placeholder = 'Rechercher…',
  onClear,
  inputRef,
  busy = false,
  style,
}) => {
  const [isFocused, setIsFocused] = useState(false)

  const handleClear = () => {
    onChangeText('')
    onClear?.()
  }

  return (
    <View style={[styles.container, isFocused && styles.focused, style]}>
      <Ionicons name="search" size={18} color={colors.inkMuted} style={styles.leadingIcon} />
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.inkLight}
        selectionColor={colors.textSelection}
        accessibilityLabel={placeholder}
        style={styles.input}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="never"
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
      />
      {busy ? <ActivityIndicator size="small" color={colors.rose} style={styles.clearBtn} /> : null}
      {value.length > 0 && !busy && (
        <Pressable
          onPress={handleClear}
          style={styles.clearBtn}
          haptic="selection"
          accessibilityRole="button"
          accessibilityLabel="Effacer"
        >
          <Ionicons name="close-circle" size={20} color={colors.inkLight} />
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    paddingLeft: 16,
    paddingRight: 4,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  focused: {
    borderColor: colors.rose,
  },
  leadingIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    color: colors.ink,
    padding: 0,
    paddingRight: 8,
  },
  clearBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
})
