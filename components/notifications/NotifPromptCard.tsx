/**
 * NotifPromptCard — 2e (et dernière) sollicitation d'activation des
 * notifications, affichée sur l'écran d'analyse à partir du 2e scan réussi
 * quand l'étape d'onboarding a été passée.
 *
 * Même philosophie que l'étape d'onboarding : le dialogue système n'est
 * déclenché qu'après le « oui » explicite. « Plus tard » consomme la dernière
 * sollicitation : on ne redemandera plus jamais (réactivable dans le profil).
 */

import { type FC, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { QuietButton } from '@/components/design/QuietButton'
import { WhiteCard } from '@/components/design/WhiteCard'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'

interface Props {
  /** L'utilisateur accepte : le parent déclenche permission + enregistrement. */
  onAccept: () => void
  /** « Plus tard » : le parent consomme la sollicitation et ferme. */
  onDismiss: () => void
}

export const NotifPromptCard: FC<Props> = ({ onAccept, onDismiss }) => {
  const [busy, setBusy] = useState(false)

  const handleAccept = () => {
    if (busy) return
    setBusy(true)
    onAccept()
  }

  return (
    <WhiteCard padding={spacing.lg}>
      <Text style={styles.title} accessibilityRole="header">Ta peau a des choses à te dire</Text>
      <Text style={styles.sub}>Je te préviens quand un de tes produits mérite ton attention.</Text>
      {/* Au second rang : sur une fiche, le bouton rose est celui du produit suivant. */}
      <View style={styles.actions}>
        <QuietButton
          label="Oui, préviens-moi"
          accessibilityLabel="Activer les notifications"
          disabled={busy}
          onPress={handleAccept}
          style={styles.yes}
        />
        <Pressable onPress={onDismiss} disabled={busy} accessibilityRole="button" hitSlop={8} style={styles.later}>
          <Text style={styles.laterText}>Plus tard</Text>
        </Pressable>
      </View>
    </WhiteCard>
  )
}

const styles = StyleSheet.create({
  title: { ...typography.cardTitle, color: colors.ink },
  sub: { fontFamily: fontFamilies.regular, fontSize: 15, lineHeight: 21, color: colors.inkMuted, marginTop: 4 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.base },
  yes: { flex: 1 },
  later: { paddingHorizontal: spacing.md, paddingVertical: 12 },
  laterText: { fontFamily: fontFamilies.medium, fontSize: 15, color: colors.inkMuted },
})
