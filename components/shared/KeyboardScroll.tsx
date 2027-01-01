/**
 * Une page qui défile et que le clavier ne cache jamais : le bas remonte au-dessus de
 * lui, puis le champ actif revient sous les yeux. Même règle que le parcours d'arrivée
 * (`StepLayout`), pour les pages du profil. Détail : hooks/useKeyboardHeight.ts.
 */
import { createContext, useContext, useMemo, type FC, type ReactNode } from 'react'
import { ScrollView, StyleSheet, View, type ScrollViewProps, type TextInput } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { keyboardPadding, useKeyboardAwareScroll } from '@/hooks/useKeyboardHeight'

/**
 * Focus d'un champ placé bas dans l'écran (voir `prepareFocus` dans
 * hooks/useKeyboardHeight.ts) : jamais `autoFocus` sur un champ « Autre ».
 */
export const FieldFocus = createContext<{ prepareFocus: (input: TextInput | null) => void; prepareTouch: () => void }>({
  prepareFocus: (input) => input?.focus(),
  prepareTouch: () => {},
})
export const useFieldFocus = () => useContext(FieldFocus)

export const KeyboardScroll: FC<
  Omit<ScrollViewProps, 'onScroll' | 'onContentSizeChange'> & {
    /** Barre fixe sous la page : elle remonte avec le clavier. */
    footer?: ReactNode
    /** La page est déjà décollée du bas de l'écran (`SafeAreaView` avec le bord du bas). */
    insideSafeBottom?: boolean
  }
> = ({ children, footer, insideSafeBottom = false, ...rest }) => {
  const insets = useSafeAreaInsets()
  const { scrollRef, keyboardHeight, onScroll, onContentSizeChange, prepareFocus, prepareTouch } = useKeyboardAwareScroll()
  const focus = useMemo(() => ({ prepareFocus, prepareTouch }), [prepareFocus, prepareTouch])
  return (
    <FieldFocus.Provider value={focus}>
      <View style={[styles.flex, { paddingBottom: keyboardPadding(keyboardHeight, insets.bottom, insideSafeBottom) }]}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={32}
          {...rest}
          ref={scrollRef}
          onScroll={onScroll}
          onContentSizeChange={onContentSizeChange}
        >
          {children}
        </ScrollView>
        {footer}
      </View>
    </FieldFocus.Provider>
  )
}

const styles = StyleSheet.create({ flex: { flex: 1 } })
