/**
 * Ce qu'ouvre « Ma routine » sur la fiche quand le produit y est déjà : combien de fois et
 * quand elle l'utilise, et de quoi le retirer (Brian, 01/01/2027 : un produit de la routine
 * ouvre sa fiche, sans page entre les deux). La fiche, elle, ne montre rien de plus.
 */
import { useState, type FC } from 'react'
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { PaperGrain } from '@/components/design/PaperGrain'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { SegmentedControl } from '@/components/shared/SegmentedControl'
import { SheetTop } from '@/components/shared/SheetParts'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { useRoutine, type RoutineItem } from '@/hooks/useRoutine'
import { runAfterModalClose } from '@/lib/navigation/afterModalClose'
import { EVERY_CHOICES, WHEN_CHOICES } from '@/lib/routine/frequency'
import type { RoutineFrequency } from '@/lib/supabase/types'

export const InRoutineSheet: FC<{ item: RoutineItem; visible: boolean; onClose: () => void }> = ({ item, visible, onClose }) => {
  const insets = useSafeAreaInsets()
  const { updateFrequency, setTimeOfDay, removeFromRoutine } = useRoutine()
  // Le choix se voit tout de suite : la base répond après. Ratée, l'ancien revient et le crochet le dit.
  const [chosen, setChosen] = useState<RoutineFrequency | null>(null)

  const choose = (every: RoutineFrequency) => {
    setChosen(every)
    void updateFrequency(item.id, every).catch(() => setChosen(null))
  }
  // Après la sortie de la feuille : elle disparaît avec le produit (iOS gardait un calque).
  const remove = () => {
    onClose()
    runAfterModalClose(() => void removeFromRoutine(item.id).catch(() => {}))
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          haptic="none"
          pressScale={false}
          accessibilityRole="button"
          accessibilityLabel="Fermer"
        />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.base }]}>
          <PaperGrain />
          <SheetTop title="Dans ma routine" onClose={onClose} />
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <Text style={styles.question} accessibilityRole="header">Je l&apos;utilise chaque…</Text>
            <SegmentedControl segments={EVERY_CHOICES} value={chosen ?? item.frequency} onChange={choose} />
            <Text style={[styles.question, styles.next]} accessibilityRole="header">Plutôt…</Text>
            <SegmentedControl
              segments={WHEN_CHOICES}
              value={item.time_of_day}
              onChange={(when) => void setTimeOfDay(item.id, when).catch(() => {})}
            />
            <Pressable onPress={remove} style={styles.remove} accessibilityRole="button">
              <Text style={styles.removeText}>Retirer de ma routine</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  sheet: {
    // Le grain s'arrête aux coins arrondis.
    overflow: 'hidden',
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    maxHeight: '85%',
    paddingTop: spacing.sm,
  },
  scroll: { flexGrow: 0 },
  content: { paddingHorizontal: spacing.base, paddingTop: spacing.sm },
  question: { ...typography.smallSemiBold, color: colors.ink, marginBottom: spacing.sm },
  next: { marginTop: spacing.lg },
  remove: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: spacing.md },
  removeText: { ...typography.smallSemiBold, color: colors.inkMuted },
})
