/**
 * OnboardingControls - sélecteurs de l'édition CIBLÉE du profil
 * (/profile/beauty, ouverte depuis la carte de compatibilité).
 *
 * Exporte :
 *   - SingleSelectStep : choix UNIQUE en puces (+ « Autre » libre).
 *   - MultiSelectStep  : choix MULTIPLE en puces (+ « Autre » libre).
 *   - FreeTextStep     : une saisie texte libre seule.
 *
 * Design « Profil beauté » (28/09/2026) : puces de ProfileFormKit (blanches
 * bordées, noires si choisies), rangées au mieux par PackedChips.
 */

import { type FC } from 'react'
import { StyleSheet, TextInput, View } from 'react-native'

import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { useOther } from '@/components/shared/OtherAnswer'
import { PackedChips } from '@/components/onboarding/PackedChips'
import { ChoiceChip, formInput } from '@/components/profile/ProfileFormKit'

export interface SelectOption {
  key: string
  label: string
}

/** « Autre », toujours le dernier choix : il s'ajoute aux cases, sans rien décocher. */
type OtherConfig = Parameters<typeof useOther>[0]

// ─── SingleSelectStep : choix unique (cartes, indicateur rond) ──────────────

interface SingleSelectProps {
  options: SelectOption[]
  selectedKey?: string
  onPickKey: (key: string) => void
  other: OtherConfig
}

export const SingleSelectStep: FC<SingleSelectProps> = ({ options, selectedKey, onPickKey, other }) => (
  <MultiSelectStep options={options} values={selectedKey ? [selectedKey] : []} onToggle={onPickKey} other={other} />
)

// ─── MultiSelectStep : choix multiple (mêmes puces) ─────────────────────────

interface MultiSelectProps {
  options: SelectOption[]
  values: string[]
  onToggle: (key: string) => void
  other: OtherConfig
}

export const MultiSelectStep: FC<MultiSelectProps> = ({ options, values, onToggle, other: config }) => {
  const other = useOther(config)
  return (
    <View style={styles.stack}>
      <PackedChips>
        {options.map((opt) => (
          <ChoiceChip
            key={opt.key}
            label={opt.label}
            selected={values.includes(opt.key)}
            onPress={() => onToggle(opt.key)}
          />
        ))}
        <ChoiceChip key="__other__" label={other.label} selected={other.open} onPress={other.toggle} />
      </PackedChips>
      {other.field}
    </View>
  )
}

// ─── FreeTextStep : saisie libre seule ──────────────────────────────────────

interface FreeTextProps {
  value?: string
  placeholder: string
  onChange: (text: string) => void
  maxLength?: number
}

export const FreeTextStep: FC<FreeTextProps> = ({
  value,
  placeholder,
  onChange,
  maxLength = 300,
}) => (
  <TextInput
    style={formInput.area}
    value={value ?? ''}
    onChangeText={onChange}
    placeholder={placeholder}
    placeholderTextColor={colors.inkLight}
    selectionColor={colors.textSelection}
    multiline
    maxLength={maxLength}
    textAlignVertical="top"
  />
)

const styles = StyleSheet.create({
  stack: { gap: spacing.md },
})
