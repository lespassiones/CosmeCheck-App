/** Ses objectifs, choisis ou changés sur place : enregistrer relance la recherche. */
import { useState, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { choiceOf } from '@/components/goals/pages'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { Step3Goals } from '@/components/onboarding/Step3Goals'
import { KeyboardScroll } from '@/components/shared/KeyboardScroll'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { GOALS } from '@/lib/goals/words'
import type { SkinProfile } from '@/lib/skin/profile'

export const GoalChooser: FC<{
  draft: SkinProfile
  save: (draft: SkinProfile) => Promise<void>
  onSaved: () => void
}> = ({ draft: start, save, onSaved }) => {
  const [draft, setDraft] = useState(start)
  const [saving, setSaving] = useState(false)
  const { ready, hint } = choiceOf(draft)

  const submit = async () => {
    if (saving) return
    setSaving(true)
    try {
      await save(draft)
      onSaved()
    } catch {
      // Le message est déjà affiché : elle reste ici, rien n'est perdu.
    } finally {
      setSaving(false)
    }
  }

  return (
    <KeyboardScroll
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      insideSafeBottom
      footer={
        <View style={styles.footer}>
          {hint ? <Text style={styles.hint}>{GOALS.edit.hint}</Text> : null}
          <PrimaryButton label={GOALS.edit.button} disabled={!ready} loading={saving} onPress={() => void submit()} />
        </View>
      }
    >
      <Step3Goals intro={GOALS.edit.intro} value={draft} onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))} />
    </KeyboardScroll>
  )
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.base, paddingBottom: spacing.xl },
  footer: {
    gap: spacing.sm,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  hint: { ...typography.small, color: colors.inkMuted, textAlign: 'center' },
})
