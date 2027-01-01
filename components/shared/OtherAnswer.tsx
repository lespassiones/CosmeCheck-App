/**
 * « Autre », le dernier choix de chaque question. Un seul comportement partout :
 *
 *   - la liste garde SES puces (Chip, ChoiceChip, carte, ligne) : elle en ajoute une
 *     dernière avec `label`, `open` et `toggle`, puis pose `field` sous la liste ;
 *   - toucher « Autre » ouvre un champ court, avec un exemple en gris ; le toucher à
 *     nouveau le referme et retire le texte, qui revient si on le rouvre ;
 *   - il s'ajoute aux autres choix. « Aucun » le referme (`close`), et l'ouvrir retire
 *     « Aucun » (`onOpen`) ;
 *   - facultatif : vide, il ne compte pas comme une réponse.
 *
 *     const other = useOther({ question: 'hair', value, onChange })
 *     <ChoiceChip label={other.label} selected={other.open} onPress={other.toggle} />
 *     {other.field}
 *
 * Exemples et longueur : lib/onboarding/other.ts.
 */
import { useEffect, useRef, useState, type FC, type ReactNode } from 'react'
import { Pressable, StyleSheet, TextInput, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated'

import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { useFieldFocus } from '@/components/shared/KeyboardScroll'
import { OTHER_EXAMPLE, OTHER_LABEL, OTHER_MAX, type OtherQuestion } from '@/lib/onboarding/other'

export interface OtherAnswer {
  label: string
  open: boolean
  toggle: () => void
  /** Pour « Aucun » : referme et retire le texte. */
  close: () => void
  /** Le champ, ou `null` tant que « Autre » n'est pas choisi. */
  field: ReactNode
}

export function useOther({
  question,
  value,
  onChange,
  onOpen,
}: {
  question: OtherQuestion
  value: string | undefined
  /** Une chaîne vide : la réponse est retirée. */
  onChange: (text: string) => void
  onOpen?: () => void
}): OtherAnswer {
  const filled = Boolean(value?.trim())
  const [open, setOpen] = useState(filled)
  // Ouvert d'un toucher : le clavier vient. Déjà rempli à l'arrivée : il reste fermé.
  const [touched, setTouched] = useState(false)
  const kept = useRef('')
  // Le profil peut arriver après l'écran.
  useEffect(() => {
    if (filled) setOpen(true)
  }, [filled])

  const close = () => {
    if (!open) return
    kept.current = value ?? ''
    setOpen(false)
    if (value) onChange('')
  }
  const toggle = () => {
    if (open) {
      close()
      return
    }
    setTouched(true)
    setOpen(true)
    if (kept.current) onChange(kept.current)
    onOpen?.()
  }
  return {
    label: OTHER_LABEL,
    open,
    toggle,
    close,
    field: open ? <OtherField question={question} value={value ?? ''} onChange={onChange} focus={touched} /> : null,
  }
}

const OtherField: FC<{ question: OtherQuestion; value: string; onChange: (text: string) => void; focus: boolean }> = ({
  question,
  value,
  onChange,
  focus,
}) => {
  const ref = useRef<TextInput>(null)
  const { prepareFocus, prepareTouch } = useFieldFocus()
  // Un texte d'avant, plus long, ne se coupe pas tout seul.
  const [max] = useState(() => Math.max(OTHER_MAX, value.length))
  useEffect(() => {
    if (!focus) return
    // Après l'entrée du champ : il doit être en page pour qu'on le mesure.
    const t = setTimeout(() => prepareFocus(ref.current), 80)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <Animated.View entering={FadeIn.duration(200).reduceMotion(ReduceMotion.System)} style={styles.box}>
      <TextInput
        ref={ref}
        value={value}
        onChangeText={onChange}
        onPressIn={prepareTouch}
        placeholder={OTHER_EXAMPLE[question]}
        placeholderTextColor={colors.inkMuted}
        cursorColor={colors.rose}
        style={styles.input}
        maxLength={max}
        multiline
        submitBehavior="blurAndSubmit"
        returnKeyType="done"
        selectionColor={colors.textSelection}
        accessibilityLabel={`Autre, avec tes mots. ${OTHER_EXAMPLE[question]}`}
      />
      {value ? (
        <View style={styles.clear}>
          <Pressable
            onPress={() => {
              onChange('')
              ref.current?.focus()
            }}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Effacer"
          >
            <Ionicons name="close-circle" size={20} color={colors.inkLight} />
          </Pressable>
        </View>
      ) : null}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.rose,
    backgroundColor: colors.surface,
    paddingLeft: 16,
    paddingRight: 12,
  },
  // Deux lignes au plus à l'œil : un exemple long ou une police agrandie y tient.
  input: {
    flex: 1,
    minHeight: 50,
    paddingVertical: 12,
    fontFamily: fontFamilies.regular,
    fontSize: 16,
    lineHeight: 22,
    color: colors.ink,
    textAlignVertical: 'center',
  },
  clear: { paddingLeft: 8 },
})
