/**
 * PromessesList : les promesses déjà vérifiées, dans l'onglet « Promesses » de
 * l'Historique.
 *
 * Les chiffres sont RECALCULÉS à la lecture (`computeMetrics`) : ceux qui sont stockés
 * datent du jour du calcul, un changement de règle s'applique donc à tout l'historique.
 *
 * Une ligne : l'anneau (part des promesses tenues), le produit, et le compte en mots.
 * Toucher ouvre le détail, appuyer longtemps propose de supprimer.
 */

import { type FC, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Circle } from 'react-native-svg'
import { promiseRingColor, promiseTextColor } from '@/components/promesses/tone'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ionicons } from '@expo/vector-icons'
import * as Haptics from 'expo-haptics'

import { colors } from '@/constants/colors'
import { cardEdge } from '@/constants/shadows'
import { spacing, radius } from '@/constants/spacing'
import { typography, fontFamilies } from '@/constants/typography'
import { ROUTES } from '@/constants/routes'
import { db } from '@/lib/supabase/client'
import { useAuth } from '@/hooks/useAuth'
import { computeMetrics } from '@/lib/coherence/engine'
import type { CoherenceResult } from '@/lib/coherence/types'
import { PressableScale, useCountUp } from '@/components/design/motion'
import { HistoryEmptyState } from '@/components/history/HistoryEmptyState'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { TAB_CONTENT_BOTTOM } from '@/components/navigation/BottomTabBar'
import { PromesseChooserSheet } from '@/components/promesses/PromesseChooserSheet'

interface CoherenceRow {
  id: string
  analysis_id: string | null
  description: string
  result_json: CoherenceResult
  created_at: string
  analyses?: {
    name: string | null
    product_label: string | null
    brand: string | null
  } | null
}

// ─── Anneau de progression (verdict %) ────────────────────────────────────────

const RING_SIZE = 60
const RING_STROKE = 6
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

const AnimatedCircle = Animated.createAnimatedComponent(Circle)

const PromesseRing: FC<{ pct: number; index?: number }> = ({ pct, index = 0 }) => {
  const safePct = Math.min(100, Math.max(0, pct))
  const color = promiseRingColor(safePct)

  // Remplissage animé de l'anneau (0 → pct) + count-up du % au centre,
  // échelonné selon la position de la carte dans la liste.
  const delay = 180 + Math.min(index, 8) * 70
  const progress = useSharedValue(0)
  useEffect(() => {
    progress.value = 0
    progress.value = withDelay(
      delay,
      withTiming(1, {
        duration: 900,
        easing: Easing.out(Easing.cubic),
        reduceMotion: ReduceMotion.System,
      }),
    )
  }, [safePct, delay, progress])
  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: RING_CIRCUMFERENCE * (1 - (safePct / 100) * progress.value),
  }))
  const shownPct = useCountUp(safePct, index, 900, delay)

  return (
    <View style={styles.ring}>
      <Svg width={RING_SIZE} height={RING_SIZE} style={StyleSheet.absoluteFill}>
        <Circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RING_RADIUS}
          stroke={colors.track}
          strokeWidth={RING_STROKE}
          fill="none"
        />
        <AnimatedCircle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RING_RADIUS}
          stroke={color}
          strokeWidth={RING_STROKE}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
          animatedProps={animatedProps}
          transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
        />
      </Svg>
      <View style={styles.ringTextRow}>
        <Text style={styles.ringPct}>{shownPct}</Text>
        <Text style={styles.ringUnit}>%</Text>
      </View>
    </View>
  )
}

// ─── Écran ────────────────────────────────────────────────────────────────────

/** « 3 promesses sur 5 confirmées ». */
const confirmed = (n: number, total: number): string => `${n} promesse${n > 1 ? 's' : ''} sur ${total} confirmée${n > 1 ? 's' : ''}`

export const PromessesList: FC = () => {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const insets = useSafeAreaInsets()
  const queryClient = useQueryClient()
  const [pendingDelete, setPendingDelete] = useState<CoherenceRow | null>(null)
  const [chooserOpen, setChooserOpen] = useState(false)

  const {
    data: rows = [],
    isLoading,
    refetch,
    isRefetching,
  } = useQuery<CoherenceRow[]>({
    queryKey: ['coherence', userId],
    enabled: Boolean(userId),
    staleTime: 60 * 1000,
    queryFn: async () => {
      if (!userId) return []
      const { data, error } = await db()
        .from('coherence_analyses')
        .select(
          'id,analysis_id,description,result_json,created_at,analyses(name,product_label,brand)',
        )
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(50)
      if (error) throw error
      return (data as unknown as CoherenceRow[] | null) ?? []
    },
  })

  const deleteMutation = useMutation<void, Error, string>({
    mutationFn: async (id) => {
      const { error } = await db().from('coherence_analyses').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      void queryClient.invalidateQueries({ queryKey: ['coherence', userId] })
    },
  })

  const renderItem = ({ item, index }: { item: CoherenceRow; index: number }) => {
    const productName =
      item.analyses?.product_label?.trim() ||
      item.analyses?.name?.trim() ||
      item.description.trim().slice(0, 48) ||
      'Produit'
    const brand = item.analyses?.brand?.trim() || null
    const metrics = computeMetrics(item.result_json?.promises ?? [])
    const supported = metrics.tenueCount + metrics.partielleCount

    return (
      <PressableScale
        onPress={() => router.push(ROUTES.PROMESSES.DETAIL(item.id))}
        haptic="secondary"
        onLongPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {})
          setPendingDelete(item)
        }}
        delayLongPress={350}
        scaleTo={0.98}
        style={styles.card}
        accessibilityRole="button"
        accessibilityLabel={[brand, productName, confirmed(supported, metrics.totalPromises)].filter(Boolean).join(', ')}
        accessibilityHint="Appuie longtemps pour supprimer"
      >
        <PromesseRing pct={metrics.tenuePct} index={index} />

        <View style={styles.itemMain}>
          {brand ? (
            <Text style={styles.itemBrand} numberOfLines={1}>
              {brand}
            </Text>
          ) : null}
          <Text style={styles.itemTitle} numberOfLines={2}>
            {productName}
          </Text>
          <Text style={[styles.itemCount, { color: promiseTextColor(metrics.tenuePct) }]} numberOfLines={1}>
            {confirmed(supported, metrics.totalPromises)}
          </Text>
        </View>

        <Ionicons name="chevron-forward" size={18} color={colors.inkLight} />
      </PressableScale>
    )
  }

  const listEmpty = () =>
    isLoading ? (
      <View style={styles.center}>
        <ActivityIndicator color={colors.rose} />
      </View>
    ) : (
      <HistoryEmptyState
        icon="megaphone-outline"
        title="Aucune promesse vérifiée"
        text="Le devant du flacon promet. Perle compare avec ce qu'il y a vraiment dedans."
        action="Vérifier une promesse"
        onAction={() => setChooserOpen(true)}
        primary
      />
    )

  return (
    <View style={styles.root}>
      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ListEmptyComponent={listEmpty}
        // Rien encore : l'écran vide propose déjà de commencer.
        ListHeaderComponent={
          rows.length > 0 ? (
            <View style={styles.verify}>
              <PrimaryButton compact label="Vérifier une promesse" onPress={() => setChooserOpen(true)} />
            </View>
          ) : null
        }
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: insets.bottom + TAB_CONTENT_BOTTOM },
          rows.length === 0 && styles.listContentEmpty,
        ]}
        ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
        showsVerticalScrollIndicator={false}
        refreshing={isRefetching}
        onRefresh={() => void refetch()}
      />

      <ConfirmDialog
        visible={pendingDelete !== null}
        title="Supprimer ce résultat ?"
        message="Il ne reviendra pas. Ton produit, lui, reste dans ton historique."
        confirmLabel="Supprimer"
        cancelLabel="Annuler"
        destructive
        onConfirm={() => {
          if (pendingDelete) deleteMutation.mutate(pendingDelete.id)
          setPendingDelete(null)
        }}
        onCancel={() => setPendingDelete(null)}
      />

      <PromesseChooserSheet
        visible={chooserOpen}
        onClose={() => setChooserOpen(false)}
        returnTo={ROUTES.TABS.PROMESSES}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  verify: { paddingBottom: spacing.base },
  listContent: { paddingHorizontal: spacing.base, paddingTop: spacing.xs },
  listContentEmpty: { flexGrow: 1 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.base,
    ...cardEdge,
  },
  ring: { width: RING_SIZE, height: RING_SIZE, alignItems: 'center', justifyContent: 'center' },
  ringTextRow: { flexDirection: 'row', alignItems: 'baseline' },
  ringPct: { fontFamily: fontFamilies.bold, fontSize: 18, lineHeight: 22, color: colors.ink, includeFontPadding: false },
  ringUnit: { fontFamily: fontFamilies.semiBold, fontSize: 12, color: colors.ink, marginLeft: 1, includeFontPadding: false },
  itemMain: { flex: 1, minWidth: 0 },
  itemBrand: { ...typography.xsMedium, lineHeight: 17, color: colors.inkMuted },
  itemTitle: { ...typography.bodySemiBold, lineHeight: 21, color: colors.ink },
  itemCount: { ...typography.xsSemiBold, marginTop: 4 },
  center: { paddingTop: spacing['3xl'], alignItems: 'center' },
})
