/**
 * Perle : lui poser une question.
 *
 * Une seule question par écran : sans profil, on propose de le remplir ; sinon, la
 * discussion. Ce que Perle sait déjà tient en une ligne sous les exemples, et le détail
 * est dans le profil beauté.
 *
 * Entrée échelonnée (fondu, légère montée, sans rebond) : le haut de page, la
 * discussion, puis la saisie (pas ADVISOR_ENTER_STEP). Depuis la bulle de Perle, elle
 * prend le relais du cercle d'ouverture (`components/navigation/AdvisorReveal`).
 */

import { useState, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { router } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'

import { ADVISOR_ENTER_STEP, AdvisorChat } from '@/components/advisor/AdvisorChat'
import { AdvisorHistorySheet } from '@/components/advisor/AdvisorHistorySheet'
import { PaperGrain } from '@/components/design/PaperGrain'
import { WhiteCard } from '@/components/design/WhiteCard'
import { listEntering } from '@/components/design/motion'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { PageTop, TopAction } from '@/components/shared/PageTop'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { useAppConfig } from '@/hooks/useAppConfig'
import { useProfile } from '@/hooks/useProfile'
import { loadConversationMessages, type StoredMessage } from '@/lib/advisor/conversations'
import { isProfileStarted } from '@/lib/skin/profile'
import { beautyProfileSummary } from '@/lib/skin/profileSummary'

const AdvisorScreen: FC = () => {
  const { skin, firstName, isLoading } = useProfile()
  const { config } = useAppConfig()
  const [historyOpen, setHistoryOpen] = useState(false)
  // Réponse en cours : pas de changement de conversation (voir AdvisorChat).
  const [chatBusy, setChatBusy] = useState(false)
  // Conversation active : id (null = nouvelle) + messages chargés depuis l'historique.
  // chatKey force le remontage de AdvisorChat quand on change de conversation.
  const [activeConv, setActiveConv] = useState<{
    id: string | null
    messages: StoredMessage[] | null
    chatKey: number
  }>({ id: null, messages: null, chatKey: 0 })

  function startNewConversation() {
    setActiveConv((c) => ({ id: null, messages: null, chatKey: c.chatKey + 1 }))
  }

  async function openConversation(conversationId: string) {
    setHistoryOpen(false)
    const messages = await loadConversationMessages(conversationId)
    setActiveConv((c) => ({ id: conversationId, messages, chatKey: c.chatKey + 1 }))
  }

  const open = config.flag_advisor && isProfileStarted(skin)
  const toProfile = () => router.push(ROUTES.PROFILE.BEAUTY)

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <PaperGrain />
      <Animated.View entering={listEntering(1, ADVISOR_ENTER_STEP)}>
        <PageTop
          inline
          onBack={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.TABS.HOME))}
          title="Perle"
          subtitle="Une IA qui connaît ton profil et ta routine."
          right={
            open ? (
              <>
                {activeConv.id ? (
                  <TopAction
                    icon="create-outline"
                    label="Nouvelle"
                    accessibilityLabel="Nouvelle conversation"
                    onPress={startNewConversation}
                    disabled={chatBusy}
                  />
                ) : null}
                <TopAction
                  icon="time-outline"
                  label="Historique"
                  accessibilityLabel="Mes conversations avec Perle"
                  onPress={() => setHistoryOpen(true)}
                  disabled={chatBusy}
                />
              </>
            ) : null
          }
        />
      </Animated.View>

      {isLoading ? null : open ? (
        <View style={styles.chat}>
          <AdvisorChat
            key={activeConv.chatKey}
            firstName={firstName}
            profile={beautyProfileSummary(skin)}
            onProfile={toProfile}
            conversationId={activeConv.id}
            initialMessages={activeConv.messages}
            onConversationCreated={(id) => setActiveConv((c) => ({ ...c, id }))}
            onBusyChange={setChatBusy}
            entranceIndex={2}
          />
        </View>
      ) : (
        <Animated.View entering={listEntering(2, ADVISOR_ENTER_STEP)} style={styles.gate}>
          <WhiteCard>
            {config.flag_advisor ? (
              <>
                <Text style={styles.gateTitle}>Complète ton profil beauté</Text>
                <Text style={styles.gateText}>
                  Ta peau, tes cheveux, tes allergies : Perle s'en sert pour te répondre. Tu peux les changer à tout
                  moment.
                </Text>
                <View style={styles.gateButton}>
                  <PrimaryButton label="Compléter mon profil" onPress={toProfile} />
                </View>
              </>
            ) : (
              <>
                <Text style={styles.gateTitle}>Bientôt de retour</Text>
                <Text style={styles.gateText}>
                  Perle ne peut pas te répondre pour le moment. Reviens un peu plus tard.
                </Text>
              </>
            )}
          </WhiteCard>
        </Animated.View>
      )}

      <AdvisorHistorySheet
        visible={historyOpen}
        onClose={() => setHistoryOpen(false)}
        onSelect={(id) => void openConversation(id)}
      />
    </SafeAreaView>
  )
}

export default AdvisorScreen

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  chat: { flex: 1, paddingHorizontal: spacing.base },
  gate: { paddingHorizontal: spacing.base },
  gateTitle: { ...typography.cardTitle, color: colors.ink },
  gateText: { ...typography.small, color: colors.inkMuted, marginTop: spacing.sm },
  gateButton: { marginTop: spacing.lg },
})

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
