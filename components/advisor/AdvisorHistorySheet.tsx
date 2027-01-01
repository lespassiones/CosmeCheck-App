/**
 * Mes conversations avec Perle : toucher une ligne la reprend, la corbeille l'efface
 * après une confirmation (elle ne revient pas).
 *
 * ⚠️ `SafeAreaView` vient de `react-native-safe-area-context`, JAMAIS de
 * `react-native` : celui de React Native ne fait rien sur Android, et le haut de la
 * feuille passait sous la barre de notifications (constaté le 31/08/2026).
 */
import { useEffect, useState, type FC } from 'react'
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'

import { PaperGrain } from '@/components/design/PaperGrain'
import { WhiteCard } from '@/components/design/WhiteCard'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { SheetTop } from '@/components/shared/SheetParts'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { deleteConversation, listConversations, type ConversationSummary } from '@/lib/advisor/conversations'
import { dayIndex, dayLabel, deviceOffsetAt } from '@/lib/history/days'

interface Props {
  visible: boolean
  onClose: () => void
  onSelect: (conversationId: string) => void
}

const dayOf = (iso: string): string =>
  dayLabel(dayIndex(Date.parse(iso), deviceOffsetAt), dayIndex(Date.now(), deviceOffsetAt))

export const AdvisorHistorySheet: FC<Props> = ({ visible, onClose, onSelect }) => {
  const [rows, setRows] = useState<ConversationSummary[] | null>(null)
  const [toDelete, setToDelete] = useState<string | null>(null)

  useEffect(() => {
    if (!visible) return
    void listConversations().then(setRows)
  }, [visible])

  const confirmDelete = () => {
    const id = toDelete
    setToDelete(null)
    if (!id) return
    setRows((prev) => prev?.filter((r) => r.id !== id) ?? null)
    void deleteConversation(id)
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <PaperGrain />
        <SheetTop title="Mes conversations" onClose={onClose} />
        {rows === null ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.rose} />
          </View>
        ) : rows.length === 0 ? (
          <View style={styles.center}>
            <Text style={styles.empty}>Tes questions à Perle se rangeront ici.</Text>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.list}>
            <WhiteCard padding={0}>
              {rows.map((r, i) => (
                <View key={r.id} style={[styles.row, i > 0 && styles.divided]}>
                  <Pressable onPress={() => onSelect(r.id)} style={styles.open} accessibilityRole="button">
                    <Text style={styles.title} numberOfLines={2}>
                      {r.title ?? 'Conversation'}
                    </Text>
                    <Text style={styles.day}>{dayOf(r.updated_at)}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setToDelete(r.id)}
                    style={styles.delete}
                    accessibilityRole="button"
                    accessibilityLabel={`Supprimer « ${r.title ?? 'Conversation'} »`}
                  >
                    <Ionicons name="trash-outline" size={20} color={colors.inkMuted} />
                  </Pressable>
                </View>
              ))}
            </WhiteCard>
          </ScrollView>
        )}
      </SafeAreaView>
      <ConfirmDialog
        visible={toDelete !== null}
        title="Supprimer cette conversation ?"
        message="Tu ne pourras plus la relire."
        confirmLabel="Supprimer"
        destructive
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </Modal>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  empty: { ...typography.small, color: colors.inkMuted, textAlign: 'center' },
  list: { padding: spacing.base },
  row: { flexDirection: 'row', alignItems: 'stretch' },
  divided: { borderTopWidth: 1, borderTopColor: colors.borderMuted },
  open: { flex: 1, minWidth: 0, minHeight: 64, justifyContent: 'center', gap: 2, paddingLeft: spacing.base, paddingVertical: spacing.md },
  title: { ...typography.smallMedium, color: colors.ink },
  day: { ...typography.xs, color: colors.inkMuted },
  delete: { width: 52, alignItems: 'center', justifyContent: 'center' },
})
