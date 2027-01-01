/**
 * « Ma routine » : sa note, ses produits, par quoi les remplacer, et ce qu'elle fait pour
 * ses objectifs. Dans cet ordre, une idée par bloc (01/01/2027).
 *
 * Ses produits sont là, tout de suite : avant, il fallait ouvrir une page pour les voir. La
 * liste entière, ses filtres et ses favoris restent sur `app/routine/produits.tsx`, et ce
 * qui fait la note sur `app/routine/exposition.tsx`.
 */
import { type FC, useMemo, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { PaperGrain } from '@/components/design/PaperGrain'
import { SectionHead } from '@/components/design/SectionHead'
import { WhiteCard } from '@/components/design/WhiteCard'
import { HistoryEmptyState } from '@/components/history/HistoryEmptyState'
import { TAB_CONTENT_BOTTOM } from '@/components/navigation/BottomTabBar'
import { AddProductModal } from '@/components/routine/AddProductModal'
import { GoalsCoverageCard } from '@/components/routine/GoalsCoverageCard'
import { MyProductLine } from '@/components/routine/MyProductLine'
import { RoutineNoteCard } from '@/components/routine/RoutineNoteCard'
import { RoutineSwaps } from '@/components/routine/RoutineSwaps'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { ScreenHeader } from '@/components/shared/ScreenHeader'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { useAuth } from '@/hooks/useAuth'
import { useExposureChange } from '@/hooks/useExposureChange'
import { useMyScores } from '@/hooks/useMyScores'
import { useRoutineNote } from '@/hooks/useRoutineNote'
import { routineSignature } from '@/lib/routine/exposureDelta'

/** Montrés ici. Deux produits en médiane : presque tout le monde voit sa routine entière. */
const SHOWN = 3

const RoutineScreen: FC = () => {
  const insets = useSafeAreaInsets()
  const { user } = useAuth()
  const { isLoading, items, products, metrics, fit, note } = useRoutineNote()
  const scores = useMyScores()
  const [adding, setAdding] = useState(false)

  const signature = useMemo(
    () => routineSignature(products.map((p) => ({ analysisId: p.id, frequency: p.frequency }))),
    [products],
  )
  const change = useExposureChange(user?.id, metrics.exposureScore, products.length, signature, !isLoading)

  return (
    <View style={styles.root}>
      <PaperGrain />
      <ScreenHeader title="Ma routine" />
      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.rose} />
        </View>
      ) : items.length === 0 ? (
        <View style={[styles.empty, { paddingBottom: insets.bottom + TAB_CONTENT_BOTTOM }]}>
          <HistoryEmptyState
            icon="leaf-outline"
            title="Ta routine est vide"
            text="Ajoute ce que tu utilises : tu verras la note de ta routine, et les produits qui la font baisser."
            action="Ajouter mon premier produit"
            onAction={() => setAdding(true)}
            primary
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + TAB_CONTENT_BOTTOM }]}
          showsVerticalScrollIndicator={false}
        >
          {note ? (
            <RoutineNoteCard note={note} change={change} onPress={() => router.push(ROUTES.ROUTINE.EXPOSITION)} />
          ) : null}

          <View style={styles.block}>
            <SectionHead title="Mes produits" action="Ajouter" icon="add" onAction={() => setAdding(true)} />
            <WhiteCard padding={0}>
              {items.slice(0, SHOWN).map((it, i) =>
                it.analysis ? (
                  <MyProductLine
                    key={it.id}
                    product={it.analysis}
                    scores={scores}
                    divided={i > 0}
                    onPress={() => router.push({ pathname: '/routine/item/[id]', params: { id: it.id } })}
                  />
                ) : null,
              )}
              {items.length > SHOWN ? (
                <Pressable
                  onPress={() => router.push(ROUTES.ROUTINE.PRODUITS)}
                  style={styles.all}
                  accessibilityRole="button"
                >
                  <Text style={styles.allText}>{`Voir mes ${items.length} produits`}</Text>
                </Pressable>
              ) : null}
            </WhiteCard>
            <View style={styles.swaps}>
              <RoutineSwaps items={items} fit={fit} />
            </View>
          </View>

          <View style={styles.block}>
            <GoalsCoverageCard />
          </View>
        </ScrollView>
      )}

      <AddProductModal
        visible={adding}
        onClose={() => setAdding(false)}
        onOpenScanner={() =>
          router.push({ pathname: ROUTES.TABS.SCAN, params: { mode: 'barcode', returnTo: ROUTES.TABS.ROUTINE } })
        }
      />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', paddingTop: spacing['3xl'] },
  empty: { flex: 1 },
  content: { paddingHorizontal: spacing.base, paddingTop: spacing.xs },
  block: { marginTop: spacing.lg },
  all: { minHeight: 52, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: colors.borderMuted },
  allText: { ...typography.smallSemiBold, color: colors.roseDeep },
  swaps: { marginTop: spacing.md },
})

export default RoutineScreen

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
