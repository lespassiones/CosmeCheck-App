/**
 * Coller la composition : la liste d'ingrédients d'abord, le nom du produit ensuite, s'il
 * y en a un à retenir.
 *
 * Les ingrédients se comptent EN TEMPS RÉEL avec le parseur de l'analyse
 * (`lib/inci/parser`) : le chiffre affiché est exactement ce qui sera lu.
 */

import { type FC, useMemo, useState } from 'react'
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { TAB_CONTENT_BOTTOM } from '@/components/navigation/BottomTabBar'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { keyboardPadding, useKeyboardAwareScroll } from '@/hooks/useKeyboardHeight'
import { parseInciList } from '@/lib/inci/parser'

interface Props {
  onInciReady: (inci: string, productName?: string) => void
  initialText?: string
  /** Désactive le bouton pendant une analyse en cours. */
  disabled?: boolean
}

const MIN_LEN = 10

const Count: FC<{ text: string; count: number }> = ({ text, count }) => {
  if (!text) return null
  if (count === 0) return <Text style={styles.none}>Je ne vois pas d'ingrédients. Sépare-les par des virgules.</Text>
  return (
    <>
      <Ionicons name="checkmark-circle" size={18} color={colors.success} />
      <Text style={styles.found}>{`${count} ingrédient${count > 1 ? 's trouvés' : ' trouvé'}`}</Text>
    </>
  )
}

export const ManualInciInput: FC<Props> = ({ onInciReady, initialText = '', disabled = false }) => {
  const insets = useSafeAreaInsets()
  // Sous le champ actif, on voit aussi le bouton.
  const { scrollRef, keyboardHeight, onScroll, onContentSizeChange } = useKeyboardAwareScroll(88)
  const [inciText, setInciText] = useState(initialText)
  const [productName, setProductName] = useState('')

  const tokenCount = useMemo(() => parseInciList(inciText).length, [inciText])
  const trimmed = inciText.trim()
  const canAnalyse = trimmed.length >= MIN_LEN && !disabled

  return (
    <View style={[styles.fill, { paddingBottom: keyboardPadding(keyboardHeight, insets.bottom, false) }]}>
      <ScrollView
        ref={scrollRef}
        onScroll={onScroll}
        onContentSizeChange={onContentSizeChange}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: keyboardHeight > 0 ? spacing.base : insets.bottom + TAB_CONTENT_BOTTOM }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.labelRow}>
          <Text style={styles.label}>La liste d'ingrédients</Text>
          {inciText.length > 0 ? (
            <Pressable onPress={() => setInciText('')} haptic="warning" style={styles.clear} accessibilityRole="button">
              <Text style={styles.clearText}>Effacer</Text>
            </Pressable>
          ) : null}
        </View>
        <TextInput
          style={[styles.field, styles.list]}
          value={inciText}
          onChangeText={setInciText}
          placeholder={'Colle-la ici. Elle est au dos du produit et commence souvent par « Aqua ».'}
          placeholderTextColor={colors.inkLight}
          selectionColor={colors.textSelection}
          multiline
          textAlignVertical="top"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="La liste d'ingrédients"
        />
        <View style={styles.count} accessibilityLiveRegion="polite">
          <Count text={trimmed} count={tokenCount} />
        </View>

        <Text style={styles.label}>Nom du produit (facultatif)</Text>
        <TextInput
          style={[styles.field, styles.name]}
          value={productName}
          onChangeText={(t) => setProductName(t.slice(0, 200))}
          placeholder="Pour le retrouver plus tard"
          placeholderTextColor={colors.inkLight}
          selectionColor={colors.textSelection}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="done"
          accessibilityLabel="Nom du produit, facultatif"
        />

        <PrimaryButton
          label="Analyser"
          disabled={!canAnalyse}
          onPress={() => {
            const name = productName.trim() || undefined
            setInciText('')
            setProductName('')
            onInciReady(trimmed, name)
          }}
        />
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  labelRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { ...typography.smallSemiBold, color: colors.ink },
  clear: { minHeight: 44, justifyContent: 'center', paddingLeft: spacing.base },
  clearText: { ...typography.smallSemiBold, color: colors.roseDeep },
  field: {
    ...typography.body,
    color: colors.ink,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
  },
  list: { minHeight: 148, maxHeight: 240 },
  // Hauteur gardée : la réponse arrive sans pousser le champ suivant.
  count: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: spacing.sm,
  },
  found: { ...typography.smallSemiBold, color: colors.successDeep },
  none: { ...typography.xsMedium, color: colors.rating.orange.text, flex: 1 },
  name: { minHeight: 52, marginTop: spacing.sm, marginBottom: spacing.xl },
})
