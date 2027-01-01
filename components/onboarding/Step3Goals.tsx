/**
 * Step3Goals — Étape 3 de l'onboarding : « Tes objectifs ».
 *
 * Reproduit à l'identique l'onboarding web : les objectifs (PROFILE_GOALS) sont
 * présentés en sections regroupées (PROFILE_GOAL_GROUPS : Visage / Corps /
 * Cheveux / Routine), chips multi-select → goals, avec un « Autre » par groupe
 * (OTHER_GOALS).
 *
 * Utilisé par l'édition du profil (BeautyProfileForm, écran Objectifs).
 */

import { useState, type FC } from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'

import {
  PROFILE_GOAL_GROUPS,
  PROFILE_GOAL_LABEL,
  type ProfileGoal,
  type SkinProfile,
} from '@/lib/skin/profile'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { Reveal } from '@/components/design/Reveal'
import { useOther } from '@/components/shared/OtherAnswer'
import { OTHER_GOALS } from '@/lib/onboarding/other'
import { PackedChips } from '@/components/onboarding/PackedChips'
import { ChoiceChip, FormGroupLabel, formInput } from '@/components/profile/ProfileFormKit'

interface Props {
  /** Ce que ses objectifs vont servir à faire, ici. */
  intro?: string
  value: SkinProfile
  onChange: (patch: Partial<SkinProfile>) => void
}

export const Step3Goals: FC<Props> = ({ intro = 'Perle en tient compte quand elle te répond.', value, onChange }) => {
  const goals = value.goals ?? []
  const [general] = useState(() => Boolean(value.otherGoals?.trim()))

  const toggleGoal = (key: ProfileGoal) => {
    const set = new Set<ProfileGoal>(goals)
    if (set.has(key)) set.delete(key)
    else set.add(key)
    onChange({ goals: Array.from(set) })
  }

  return (
    <View style={styles.root}>
      <Text style={styles.intro}>{intro}</Text>

      {/* Groupes (Visage / Corps / Cheveux / Routine) : sous-libellé gris + puces. */}
      <Reveal stagger={80} style={styles.groups}>
        {PROFILE_GOAL_GROUPS.map((group, i) => (
          <GoalGroup
            key={group.label}
            {...group}
            other={OTHER_GOALS[i]}
            value={value}
            onChange={onChange}
            onToggle={toggleGoal}
          />
        ))}

        {/* L'ancienne case, pour tous les groupes : elle reste à qui l'a remplie. */}
        {general ? (
          <View style={styles.group}>
            <FormGroupLabel>Autre objectif</FormGroupLabel>
            <TextInput
              style={formInput.line}
              value={value.otherGoals ?? ''}
              onChangeText={(t) => onChange({ otherGoals: t })}
              placeholder="Un objectif qui n'est pas dans la liste ?"
              placeholderTextColor={colors.inkLight}
              maxLength={300}
            />
          </View>
        ) : null}
      </Reveal>
    </View>
  )
}

/** Un groupe d'objectifs, avec son « Autre » en dernier. */
const GoalGroup: FC<
  (typeof PROFILE_GOAL_GROUPS)[number] & {
    other: (typeof OTHER_GOALS)[number]
    value: SkinProfile
    onChange: (patch: Partial<SkinProfile>) => void
    onToggle: (key: ProfileGoal) => void
  }
> = ({ label, goals, other, value, onChange, onToggle }) => {
  const own = useOther({ question: other.question, value: value[other.key], onChange: (t) => onChange({ [other.key]: t }) })
  return (
    <View style={styles.group}>
      <FormGroupLabel>{label}</FormGroupLabel>
      <PackedChips last={<ChoiceChip label={own.label} selected={own.open} onPress={own.toggle} />}>
        {goals.map((key) => (
          <ChoiceChip
            key={key}
            label={PROFILE_GOAL_LABEL[key]}
            selected={value.goals?.includes(key) ?? false}
            onPress={() => onToggle(key)}
          />
        ))}
      </PackedChips>
      {own.field}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: spacing.base },
  intro: { ...typography.small, color: colors.inkMuted },
  groups: { gap: spacing.lg },
  group: { gap: spacing.sm },
})
