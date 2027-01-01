/**
 * « Mes produits » : toute sa routine. Un filtre par partie du corps dès qu'elle en couvre
 * deux, et un toucher sur un produit pour ses réglages (`/routine/item/[id]`).
 *
 * En bas, toujours au même endroit : par quoi les remplacer, et ses favoris.
 */
import { type FC, useMemo, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'

import { PaperGrain } from '@/components/design/PaperGrain'
import { WhiteCard } from '@/components/design/WhiteCard'
import { HistoryEmptyState } from '@/components/history/HistoryEmptyState'
import { AddProductModal } from '@/components/routine/AddProductModal'
import { MyProductLine } from '@/components/routine/MyProductLine'
import { RoutineSwaps } from '@/components/routine/RoutineSwaps'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { PageTop } from '@/components/shared/PageTop'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { useMyScores } from '@/hooks/useMyScores'
import { useRoutine } from '@/hooks/useRoutine'
import { useRoutineFit } from '@/hooks/useRoutineFit'
import { EVERY } from '@/lib/routine/frequency'
import { presentZones, routineZonesOf, ROUTINE_ZONE_LABEL, type RoutineZone } from '@/lib/routine/zoneFilter'

type ZoneFilter = RoutineZone | 'tous'

const ProduitsScreen: FC = () => {
  const insets = useSafeAreaInsets()
  const { items: all, isLoading } = useRoutine()
  const items = useMemo(() => all.filter((it) => it.analysis), [all])
  const fit = useRoutineFit(items)
  const scores = useMyScores()
  const [adding, setAdding] = useState(false)

  const [picked, setPicked] = useState<ZoneFilter>('tous')
  const zonesById = useMemo(() => new Map(items.map((it) => [it.id, routineZonesOf(it.analysis)])), [items])
  const zones = useMemo(() => presentZones([...zonesById.values()]), [zonesById])
  // Zone disparue (produit retiré) : retour à « Tous ».
  const zone: ZoneFilter = picked !== 'tous' && zones.includes(picked) ? picked : 'tous'
  const shown = zone === 'tous' ? items : items.filter((it) => zonesById.get(it.id)?.includes(zone))

  return (
    <View style={styles.root}>
      <PaperGrain />
      <SafeAreaView style={styles.inside} edges={['top']}>
        <PageTop
          title="Mes produits"
          onBack={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.TABS.ROUTINE))}
          right={
            items.length > 0 ? (
              <Pressable onPress={() => setAdding(true)} style={styles.add} accessibilityRole="button" accessibilityLabel="Ajouter un produit">
                <Ionicons name="add" size={18} color={colors.roseDeep} />
                <Text style={styles.addText}>Ajouter</Text>
              </Pressable>
            ) : undefined
          }
        />

        {/* Sous deux zones, un filtre ne filtrerait rien. */}
        {zones.length >= 2 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.zones} contentContainerStyle={styles.zonesRow}>
            {(['tous', ...zones] as ZoneFilter[]).map((z) => (
              <Pressable
                key={z}
                haptic="selection"
                onPress={() => setPicked(z)}
                style={[styles.zone, z === zone && styles.zoneOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: z === zone }}
              >
                <Text style={[styles.zoneText, z === zone && styles.zoneTextOn]}>{z === 'tous' ? 'Tous' : ROUTINE_ZONE_LABEL[z]}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        {isLoading ? (
          <ActivityIndicator color={colors.rose} style={styles.waiting} />
        ) : items.length === 0 ? (
          <HistoryEmptyState
            icon="leaf-outline"
            title="Ta routine est vide"
            text="Ajoute ce que tu utilises : tu verras la note de ta routine, et les produits qui la font baisser."
            action="Ajouter mon premier produit"
            onAction={() => setAdding(true)}
            primary
          />
        ) : (
          <>
            <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              <WhiteCard padding={0}>
                {shown.map((it, i) =>
                  it.analysis ? (
                    <MyProductLine
                      key={it.id}
                      product={it.analysis}
                      scores={scores}
                      detail={EVERY[it.frequency]}
                      divided={i > 0}
                      onPress={() => router.push({ pathname: '/routine/item/[id]', params: { id: it.id } })}
                    />
                  ) : null,
                )}
              </WhiteCard>
            </ScrollView>
            <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.xs }]}>
              <PaperGrain bar />
              <RoutineSwaps items={items} fit={fit} />
              <Pressable onPress={() => router.push(ROUTES.ROUTINE.FAVORIS)} style={styles.favorites} accessibilityRole="link">
                <Text style={styles.favoritesText}>Voir mes favoris</Text>
              </Pressable>
            </View>
          </>
        )}
      </SafeAreaView>

      <AddProductModal
        visible={adding}
        onClose={() => setAdding(false)}
        onOpenScanner={() =>
          router.dismissTo({ pathname: ROUTES.TABS.SCAN, params: { mode: 'barcode', returnTo: ROUTES.ROUTINE.PRODUITS } })
        }
      />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  inside: { flex: 1 },
  add: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: spacing.sm },
  addText: { ...typography.smallSemiBold, color: colors.roseDeep },
  zones: { flexGrow: 0 },
  zonesRow: { gap: spacing.sm, paddingHorizontal: spacing.base, paddingBottom: spacing.md },
  zone: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 18,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  zoneOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  zoneText: { ...typography.smallMedium, color: colors.ink },
  zoneTextOn: { color: colors.surface },
  waiting: { paddingTop: spacing['3xl'] },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.base, paddingBottom: spacing.xl },
  footer: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.md,
    backgroundColor: colors.bg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  favorites: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  favoritesText: { ...typography.smallSemiBold, color: colors.roseDeep },
})

export default ProduitsScreen

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
