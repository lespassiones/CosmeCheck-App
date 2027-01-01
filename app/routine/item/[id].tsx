/**
 * Un produit de sa routine : combien de fois elle l'utilise, sa fiche, et de quoi le
 * retirer. Toute la ligne du produit ouvre sa fiche, comme partout.
 */
import { type FC, useCallback, useMemo, useState } from 'react'
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'

import { PaperGrain } from '@/components/design/PaperGrain'
import { WhiteCard } from '@/components/design/WhiteCard'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { MyProductLine } from '@/components/routine/MyProductLine'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { PageTop } from '@/components/shared/PageTop'
import { SegmentedControl } from '@/components/shared/SegmentedControl'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { useMyScores } from '@/hooks/useMyScores'
import { useRoutine } from '@/hooks/useRoutine'
import { runAfterModalClose, waitForModalClose } from '@/lib/navigation/afterModalClose'
import { EVERY_CHOICES } from '@/lib/routine/frequency'
import type { RoutineFrequency } from '@/lib/supabase/types'

const RoutineItemScreen: FC = () => {
  const insets = useSafeAreaInsets()
  const { id } = useLocalSearchParams<{ id: string }>()
  const { items, isLoading, updateFrequency, removeFromRoutine } = useRoutine()
  const scores = useMyScores()
  const item = useMemo(() => items.find((it) => it.id === id) ?? null, [items, id])
  const [asking, setAsking] = useState(false)
  // Le choix se voit tout de suite : la base répond après.
  const [chosen, setChosen] = useState<RoutineFrequency | null>(null)

  const choose = useCallback(
    (every: RoutineFrequency) => {
      if (!item) return
      setChosen(every)
      void updateFrequency(item.id, every).catch(() => setChosen(null))
    },
    [item, updateFrequency],
  )

  const remove = useCallback(() => {
    setAsking(false)
    if (!item) return
    // Retour et alerte APRÈS la sortie de la fenêtre de confirmation : l'écran quittait
    // la pile (ou l'alerte se présentait) pendant son fondu (iOS).
    void Promise.all([removeFromRoutine(item.id), waitForModalClose()])
      .then(() => {
        if (router.canGoBack()) router.back()
      })
      .catch(() => runAfterModalClose(() => Alert.alert('Erreur', 'La suppression a échoué.')))
  }, [item, removeFromRoutine])

  const open = () => item?.analysis && router.push(ROUTES.ANALYSE.DETAIL(item.analysis_id))

  return (
    <View style={styles.root}>
      <PaperGrain />
      <SafeAreaView style={styles.inside} edges={['top']}>
        <PageTop onBack={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.TABS.ROUTINE))} />
        {!item?.analysis ? (
          <View style={styles.none}>
            {isLoading ? (
              <ActivityIndicator color={colors.rose} />
            ) : (
              <Text style={styles.noneText}>Ce produit n&apos;est plus dans ta routine.</Text>
            )}
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
            showsVerticalScrollIndicator={false}
          >
            <WhiteCard padding={0}>
              <MyProductLine product={item.analysis} scores={scores} divided={false} onPress={open} />
            </WhiteCard>

            <View style={styles.every}>
              <Text style={styles.question} accessibilityRole="header">
                Je l&apos;utilise chaque…
              </Text>
              <SegmentedControl segments={EVERY_CHOICES} value={chosen ?? item.frequency} onChange={choose} />
              <Text style={styles.why}>Un produit de tous les jours compte plus dans la note de ta routine.</Text>
            </View>

            <PrimaryButton compact label="Voir sa fiche" onPress={open} />
            <Pressable onPress={() => setAsking(true)} style={styles.remove} accessibilityRole="button">
              <Text style={styles.removeText}>Retirer de ma routine</Text>
            </Pressable>
          </ScrollView>
        )}
      </SafeAreaView>

      <ConfirmDialog
        visible={asking}
        title="Retirer ce produit ?"
        message="Il ne comptera plus dans la note de ta routine."
        confirmLabel="Retirer"
        cancelLabel="Annuler"
        destructive
        centered
        onConfirm={remove}
        onCancel={() => setAsking(false)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  inside: { flex: 1 },
  none: { alignItems: 'center', padding: spacing['3xl'] },
  noneText: { ...typography.small, color: colors.inkMuted, textAlign: 'center' },
  content: { paddingHorizontal: spacing.base },
  every: { marginTop: spacing.block, marginBottom: spacing.block },
  question: { ...typography.cardTitle, color: colors.ink, marginBottom: spacing.md },
  why: { ...typography.xs, color: colors.inkMuted, marginTop: spacing.sm },
  remove: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: spacing.sm },
  removeText: { ...typography.smallSemiBold, color: colors.inkMuted },
})

export default RoutineItemScreen

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
