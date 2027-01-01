/**
 * ReportProductErrorSheet — modale « Signaler une information incorrecte ».
 *
 * Reformulation de la fonction « Une erreur sur ce produit ? ». L'utilisateur
 * décrit le problème (mauvais nom, mauvaise composition, etc.) ; le message
 * part dans `user_feedback` (kind='product_error') et arrive côté admin web
 * sous « Retours › Modération produit ».
 */
import { useState, type FC } from 'react'
import { Modal, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { PaperGrain } from '@/components/design/PaperGrain'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { KeyboardScroll } from '@/components/shared/KeyboardScroll'
import { SheetDone, SheetTop } from '@/components/shared/SheetParts'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { submitProductErrorReport } from '@/lib/productTools/reportError'

interface Props {
  visible: boolean
  onClose: () => void
  productEan: string | null
  productName: string | null
}

type Phase = 'form' | 'sending' | 'done' | 'error'

const MAX = 1000

export const ReportProductErrorSheet: FC<Props> = ({
  visible,
  onClose,
  productEan,
  productName,
}) => {
  const [message, setMessage] = useState('')
  const [phase, setPhase] = useState<Phase>('form')

  function reset() {
    setMessage('')
    setPhase('form')
  }

  function handleClose() {
    reset()
    onClose()
  }

  async function handleSend() {
    if (message.trim().length < 3) return
    setPhase('sending')
    const res = await submitProductErrorReport({
      ean: productEan,
      productName,
      message,
    })
    setPhase(res.ok ? 'done' : 'error')
  }

  const canSend = message.trim().length >= 3 && (phase === 'form' || phase === 'error')

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <PaperGrain />
        <SheetTop title="Signaler une information incorrecte" onClose={handleClose} />
        {phase === 'done' ? (
          <SheetDone
            title="Merci pour ton signalement"
            text="On a bien reçu ton message. Notre équipe le vérifie et corrige la fiche si besoin."
            onClose={handleClose}
          />
        ) : (
          <KeyboardScroll
            style={styles.scroll}
            contentContainerStyle={styles.body}
            insideSafeBottom
            footer={
              <View style={styles.footer}>
                {phase === 'error' ? (
                  <Text style={styles.errorText}>L'envoi a échoué. Vérifie ta connexion et réessaie.</Text>
                ) : null}
                <PrimaryButton
                  label="Envoyer"
                  disabled={!canSend}
                  loading={phase === 'sending'}
                  onPress={() => void handleSend()}
                />
              </View>
            }
          >
            <Text style={styles.intro}>
              Un nom, une marque ou une composition qui te semble fausse ?
              Dis-nous ce qui ne va pas{productName ? ` sur « ${productName} »` : ''}.
            </Text>
            <TextInput
              style={styles.input}
              value={message}
              onChangeText={setMessage}
              placeholder="Décris l'erreur que tu as repérée…"
              placeholderTextColor={colors.inkMuted}
              accessibilityLabel="Décris l'erreur"
              multiline
              maxLength={MAX}
              textAlignVertical="top"
              editable={phase !== 'sending'}
            />
          </KeyboardScroll>
        )}
      </SafeAreaView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { flex: 1 },
  body: { padding: spacing.base, gap: spacing.base },
  intro: { ...typography.small, color: colors.inkMuted },
  input: {
    ...typography.body,
    minHeight: 140,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.gray200,
    padding: spacing.base,
    color: colors.ink,
  },
  footer: { paddingHorizontal: spacing.base, paddingVertical: spacing.md, gap: spacing.sm },
  errorText: { ...typography.smallMedium, color: colors.rating.rouge.text, textAlign: 'center' },
})
