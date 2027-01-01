/**
 * ObjectivesScreen — édition dédiée des objectifs beauté (/profile/objectives).
 *
 * Page ciblée (créée pour le CTA « Remplis tes objectifs » du bloc Couverture) :
 * réutilise le sélecteur d'objectifs de l'onboarding (Step3Goals : chips par
 * groupe Visage/Corps/Cheveux/Routine, « Autre » compris), avec sauvegarde via
 * useProfile().saveSkin (merge non destructif de preferences.skin).
 */

import { type FC, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { router } from 'expo-router'

import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import type { SkinProfile } from '@/lib/skin/profile'
import { useProfile } from '@/hooks/useProfile'
import { PaperGrain } from '@/components/design/PaperGrain'
import { Reveal } from '@/components/design/Reveal'
import { KeyboardScroll } from '@/components/shared/KeyboardScroll'
import { OTHER_GOALS } from '@/lib/onboarding/other'
import { Step3Goals } from '@/components/onboarding/Step3Goals'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { PageTop } from '@/components/shared/PageTop'
import { showToast } from '@/components/shared/Toast'

const ObjectivesScreen: FC = () => {
  const { skin, saveSkin } = useProfile()
  const [isSaving, setIsSaving] = useState(false)

  // Brouillon local initialisé depuis le profil (objectifs + « Autre »).
  const [draft, setDraft] = useState<SkinProfile>(() => ({
    goals: skin.goals ?? [],
    otherGoals: skin.otherGoals ?? '',
    ...Object.fromEntries(OTHER_GOALS.map(({ key }) => [key, skin[key] ?? ''])),
  }))

  const onChange = (patch: Partial<SkinProfile>) => setDraft((prev) => ({ ...prev, ...patch }))

  const count = useMemo(
    () =>
      (draft.goals?.length ?? 0) +
      [draft.otherGoals, ...OTHER_GOALS.map(({ key }) => draft[key])].filter((t) => t?.trim()).length,
    [draft],
  )

  const save = async () => {
    if (isSaving) return
    setIsSaving(true)
    try {
      await saveSkin(draft)
      router.back()
      showToast('Tes objectifs sont à jour', 'success')
    } catch {
      // Le message est déjà affiché (`updateProfile`) : elle reste ici, rien n'est perdu.
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <View style={styles.root}>
      <PaperGrain />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <PageTop onBack={() => router.back()} title="Mes objectifs" />

        <KeyboardScroll
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          insideSafeBottom
          footer={
            <View style={styles.footer}>
              <PrimaryButton
                label={count > 0 ? `Enregistrer (${count})` : 'Enregistrer'}
                loading={isSaving}
                onPress={() => void save()}
              />
            </View>
          }
        >
          {/* Entrée douce du sélecteur d'objectifs. */}
          <Reveal>
            <Step3Goals value={draft} onChange={onChange} />
          </Reveal>
        </KeyboardScroll>
      </SafeAreaView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1 },
  content: { paddingHorizontal: spacing.base, paddingBottom: spacing.xl },
  footer: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
})

export default ObjectivesScreen

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
