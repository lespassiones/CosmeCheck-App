/**
 * ObjectivesScreen — édition dédiée des objectifs beauté (/profile/objectives).
 *
 * Page ciblée (créée pour le CTA « Remplis tes objectifs » du bloc Couverture) :
 * réutilise le sélecteur d'objectifs de l'onboarding (Step3Goals : chips par
 * groupe Visage/Corps/Cheveux/Routine + champ « Autre »), avec sauvegarde via
 * useProfile().saveSkin (merge non destructif de preferences.skin).
 */

import { type FC, useMemo, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { router } from 'expo-router'

import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import type { SkinProfile } from '@/lib/skin/profile'
import { useProfile } from '@/hooks/useProfile'
import { Reveal } from '@/components/design/Reveal'
import { Step3Goals } from '@/components/onboarding/Step3Goals'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { PageTop } from '@/components/shared/PageTop'
import { showToast } from '@/components/shared/Toast'

const ObjectivesScreen: FC = () => {
  const insets = useSafeAreaInsets()
  const { skin, saveSkin } = useProfile()
  const [isSaving, setIsSaving] = useState(false)

  // Brouillon local initialisé depuis le profil (objectifs + « Autre »).
  const [draft, setDraft] = useState<SkinProfile>(() => ({
    goals: skin.goals ?? [],
    otherGoals: skin.otherGoals ?? '',
  }))

  const onChange = (patch: Partial<SkinProfile>) => setDraft((prev) => ({ ...prev, ...patch }))

  const count = useMemo(
    () => (draft.goals?.length ?? 0) + (draft.otherGoals?.trim() ? 1 : 0),
    [draft.goals, draft.otherGoals],
  )

  const save = async () => {
    if (isSaving) return
    setIsSaving(true)
    try {
      await saveSkin({ goals: draft.goals ?? [], otherGoals: draft.otherGoals ?? '' })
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
      <SafeAreaView style={styles.safe} edges={['top']}>
        <PageTop onBack={() => router.back()} title="Mes objectifs" />

        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 96 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Entrée douce du sélecteur d'objectifs. */}
          <Reveal>
            <Step3Goals value={draft} onChange={onChange} />
          </Reveal>
        </ScrollView>

        {/* CTA sticky en bas */}
        <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.sm }]}>
          <PrimaryButton
            label={count > 0 ? `Enregistrer (${count})` : 'Enregistrer'}
            loading={isSaving}
            onPress={() => void save()}
          />
        </View>
      </SafeAreaView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1 },
  content: { paddingHorizontal: spacing.base },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm,
    backgroundColor: colors.bg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
})

export default ObjectivesScreen

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
