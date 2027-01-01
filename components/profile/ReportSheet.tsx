/**
 * ReportSheet — modale « Signaler un problème » (depuis le profil).
 *
 * L'utilisateur choisit un objet (l'assistant IA, une promesse, autre) puis
 * décrit le souci. Le signalement part dans `user_feedback` (kind='contact',
 * trigger_source='report', objet dans contact_subject) et arrive côté admin
 * sous « Retours », avec l'auteur, l'objet et le message.
 *
 * Les analyses de produits ne sont PAS listées ici : elles ont déjà leur propre
 * bouton « Signaler une information incorrecte » (ReportProductErrorSheet).
 */
import { useState, type FC } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'

import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { typography } from '@/constants/typography'
import { radius, spacing } from '@/constants/spacing'
import {
  REPORT_OBJECTS,
  submitReport,
  type ReportObjectKey,
} from '@/lib/feedback/submitReport'

interface Props {
  visible: boolean
  onClose: () => void
  /** Prénom de l'utilisateur (affiché côté admin). */
  firstName?: string | null
}

type Phase = 'form' | 'sending' | 'done' | 'error'

const MAX = 1000

export const ReportSheet: FC<Props> = ({ visible, onClose, firstName }) => {
  const [objectKey, setObjectKey] = useState<ReportObjectKey | null>(null)
  const [message, setMessage] = useState('')
  const [phase, setPhase] = useState<Phase>('form')

  function reset() {
    setObjectKey(null)
    setMessage('')
    setPhase('form')
  }

  function handleClose() {
    reset()
    onClose()
  }

  async function handleSend() {
    if (!objectKey || message.trim().length < 3) return
    setPhase('sending')
    const res = await submitReport({ objectKey, message, firstName })
    setPhase(res.ok ? 'done' : 'error')
  }

  // 'error' compris : après un échec d'envoi, le bouton restait grisé et le
  // texte figé (impossible de réessayer sans refermer la feuille).
  const canEdit = phase === 'form' || phase === 'error'
  const canSend = !!objectKey && message.trim().length >= 3 && canEdit

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            Signaler un problème
          </Text>
          <Pressable
            onPress={handleClose}
            accessibilityRole="button"
            accessibilityLabel="Fermer"
            style={styles.close}
          >
            <Ionicons name="close" size={24} color={colors.ink} />
          </Pressable>
        </View>

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.flex}
        >
          {phase === 'done' ? (
            <View style={styles.center}>
              <Ionicons name="checkmark-circle" size={64} color={colors.success} />
              <Text style={styles.statusTitle}>Merci pour ton signalement</Text>
              <Text style={styles.statusText}>On a bien reçu ton message, on s'en occupe.</Text>
              <View style={styles.wide}>
                <PrimaryButton label="Fermer" onPress={handleClose} />
              </View>
            </View>
          ) : (
            <ScrollView
              contentContainerStyle={styles.body}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.label}>Qu'est-ce qui te pose problème ?</Text>
              <View style={styles.options}>
                {REPORT_OBJECTS.map((opt) => {
                  const selected = objectKey === opt.key
                  return (
                    <Pressable
                      key={opt.key}
                      onPress={() => setObjectKey(opt.key)}
                      haptic="selection"
                      style={[styles.option, selected && styles.optionSelected]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                    >
                      <Ionicons
                        name={selected ? 'radio-button-on' : 'radio-button-off'}
                        size={22}
                        color={selected ? colors.rose : colors.inkLight}
                      />
                      <Text
                        style={[styles.optionText, selected && styles.optionTextSelected]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>

              <Text style={styles.label}>Ton message</Text>
              <TextInput
                style={styles.input}
                value={message}
                onChangeText={setMessage}
                placeholder="Raconte ce qui s'est passé…"
                accessibilityLabel="Ton message"
                placeholderTextColor={colors.inkLight}
                multiline
                maxLength={MAX}
                textAlignVertical="top"
                editable={canEdit}
              />
              {/* Le compte ne sert qu'à l'approche de la limite. */}
              {message.length > MAX - 200 ? (
                <Text style={styles.counter}>
                  {message.length}/{MAX}
                </Text>
              ) : null}

              {phase === 'error' ? (
                <Text style={styles.errorText}>
                  L'envoi a échoué. Vérifie ta connexion et réessaie.
                </Text>
              ) : null}

              <View style={styles.send}>
                <PrimaryButton
                  label="Envoyer"
                  onPress={() => void handleSend()}
                  disabled={!canSend}
                  loading={phase === 'sending'}
                />
              </View>
            </ScrollView>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: spacing.base,
    paddingRight: spacing.sm,
    paddingTop: spacing.sm,
  },
  title: { ...typography.h4, color: colors.ink, flex: 1 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { padding: spacing.base, paddingTop: spacing.xs, gap: spacing.sm },
  label: { ...typography.smallSemiBold, color: colors.ink, marginTop: spacing.sm },
  options: { gap: spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 54,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  optionSelected: {
    borderColor: colors.rose,
    backgroundColor: colors.roseSoft,
  },
  optionText: { ...typography.smallMedium, flex: 1, color: colors.ink },
  optionTextSelected: { color: colors.roseDeep },
  input: {
    minHeight: 130,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    ...typography.small,
    color: colors.ink,
  },
  counter: { ...typography.caption, alignSelf: 'flex-end', color: colors.inkMuted, marginTop: -spacing.xs },
  errorText: { ...typography.smallMedium, color: colors.rating.rouge.text },
  send: { marginTop: spacing.sm },
  wide: { alignSelf: 'stretch', marginTop: spacing.md },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  statusTitle: { ...typography.h4, color: colors.ink, textAlign: 'center' },
  statusText: { ...typography.small, color: colors.inkMuted, textAlign: 'center' },
})
