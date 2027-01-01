/**
 * ReviewPromptCard : carte "Tu aimes CosmeCheck ?" affichee au pic
 * d'engagement (juste apres l'apparition des 3 blocs IA post-scan).
 *
 * On maitrise nous-memes le timing et la frequence (cf. lib/review/prompt.ts) ;
 * le bouton d'acceptation delegue le VRAI dialogue de notation au module natif
 * (`requestStoreReview`, Google Play In-App Review), avec repli fiche Play.
 *
 * ⚠️ ANDROID SEULEMENT. Sur iPhone cette carte ne s'affiche jamais : Apple
 * interdit toute invite maison avant sa fenetre de notation (regle 5.6.1).
 * AnalysisResultPanel appelle alors `requestSystemReview` directement, au meme
 * moment (cf. `reviewChannel` dans lib/review/prompt.ts). Le texte de la carte
 * ne nomme donc aucun magasin.
 */

import { type FC, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { QuietButton } from '@/components/design/QuietButton'
import { WhiteCard } from '@/components/design/WhiteCard'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { requestStoreReview } from '@/lib/review/storeReview'

interface Props {
  /** Appele quand l'utilisateur lance la notation (-> etat 'done'). */
  onAccept: () => void
  /** Appele quand l'utilisateur repousse (-> carte fermee, re-proposable J+1). */
  onDismiss: () => void
}

export const ReviewPromptCard: FC<Props> = ({ onAccept, onDismiss }) => {
  const [busy, setBusy] = useState(false)

  const handleAccept = async () => {
    if (busy) return
    setBusy(true)
    try {
      await requestStoreReview()
    } finally {
      setBusy(false)
      onAccept()
    }
  }

  return (
    <WhiteCard padding={spacing.lg}>
      <Text style={styles.title} accessibilityRole="header">Tu aimes CosmeCheck ?</Text>
      <Text style={styles.sub}>Ton avis aide d'autres personnes à décrypter leurs cosmétiques. Ça prend 10 secondes.</Text>
      {/* Au second rang : sur une fiche, le bouton rose est celui du produit suivant. */}
      <View style={styles.actions}>
        <QuietButton
          label="Oui, je note"
          accessibilityLabel="Noter l'application"
          disabled={busy}
          onPress={() => void handleAccept()}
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
