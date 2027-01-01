/**
 * « Ton bilan » : ce qui s'ouvre quand elle n'a plus de réponse gratuite (`OFFRE.md`,
 * parties 5 et 7). Pas « plus de crédits » : ses produits vérifiés, ce qu'il reste, et
 * deux choix clairs, finir aujourd'hui ou continuer lundi.
 *
 * Elle choisit lundi : on lui propose, une fois, de la prévenir ce jour-là. Une abonnée
 * qui a tout utilisé aujourd'hui n'a rien à acheter : « Compris ».
 *
 * Le contenu seulement. La fenêtre et ses gestes sont dans `CreditsExhaustedModal`.
 */
import { useState, type FC, type ReactNode } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import Animated from 'react-native-reanimated'

import { Slots } from '@/components/offer/OfferHero'
import { ROSE_ON_NIGHT } from '@/components/offer/theme'
import { fadeUp } from '@/components/onboarding/flow/motion'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { showToast } from '@/components/shared/Toast'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies } from '@/constants/typography'
import { useEnableNotifications } from '@/hooks/useEnableNotifications'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useOfferPerson } from '@/hooks/useOfferPerson'
import { useOfferRules } from '@/hooks/useOfferRules'
import { remindFreeAnswer } from '@/lib/notifications/freeAnswerReminder'
import { NOTIF_PROMPT_MAX_ASKS, markNotifPromptSkipped } from '@/lib/notifications/optInPrompt'
import { loadNotifPromptState, saveNotifPromptState } from '@/lib/notifications/optInStorage'
import { getPermissionStatus } from '@/lib/notifications/scheduler'
import { nextFreeAnswer } from '@/lib/offer/rules'
import { MAX_SLOTS, buildSlots } from '@/lib/offer/view'
import { REMIND, bilanSheet, premiumUsedLine } from '@/lib/offer/words'

export type BilanChoice = 'premium' | 'monday' | 'close'

const Words: FC<{ text: string; strong?: string; sub: string; children?: ReactNode }> = ({ text, strong = '', sub, children }) => {
  const [before, after] = strong ? text.split(strong) : [text, '']
  return (
    <Animated.View entering={fadeUp(0)} style={styles.words}>
      {children}
      <Text style={styles.title} accessibilityRole="header">
        {before}
        <Text style={styles.strong}>{strong}</Text>
        {after}
      </Text>
      <Text style={styles.sub}>{sub}</Text>
    </Animated.View>
  )
}

const Later: FC<{ label: string; onPress: () => void }> = ({ label, onPress }) => (
  <Pressable onPress={onPress} style={styles.later} accessibilityRole="button" hitSlop={6}>
    <Text style={styles.laterText}>{label}</Text>
  </Pressable>
)

export const BilanSheet: FC<{ onChoice: (choice: BilanChoice) => void }> = ({ onChoice }) => {
  const { person, isLoading } = useOfferPerson()
  const rules = useOfferRules()
  const premium = useIsPremium()
  const enable = useEnableNotifications('credits')
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)

  if (premium) {
    return (
      <>
        <Words text="C'est tout pour aujourd'hui" sub={premiumUsedLine(rules)} />
        <PrimaryButton label="Compris" onPress={() => onChoice('close')} />
      </>
    )
  }
  if (isLoading) return <ActivityIndicator color={colors.surface} style={styles.waiting} />

  const { bilan } = person
  const left = bilan.left ?? 0
  const when = nextFreeAnswer(rules, new Date())
  const said = bilanSheet({ bilan, when })
  const slots =
    buildSlots(bilan.checked, left) ??
    (bilan.checked.length > 0 ? { checked: bilan.checked.slice(0, MAX_SLOTS), closed: 0, more: 0, best: null } : null)

  const remind = async () => {
    if (when && (await remindFreeAnswer(left))) showToast(REMIND.done(when), 'success')
  }
  const monday = async () => {
    // Une réponse qui ne revient pas chaque semaine n'a pas de lundi à annoncer.
    if (rules.period !== 'weekly' || !when) return onChoice('monday')
    const [status, asked] = await Promise.all([getPermissionStatus(), loadNotifPromptState()])
    if (status === 'undetermined' && asked.askCount < NOTIF_PROMPT_MAX_ASKS) return setAsking(true)
    if (status === 'granted') void remind()
    onChoice('monday')
  }

  if (asking && when) {
    return (
      <>
        <Words text={REMIND.title(when)} sub={REMIND.text} />
        <PrimaryButton
          label={REMIND.yes}
          loading={busy}
          onPress={() => {
            setBusy(true)
            void enable()
              .then((granted) => (granted ? remind() : undefined))
              .finally(() => onChoice('monday'))
          }}
        />
        <Later
          label={REMIND.no}
          onPress={() => {
            void loadNotifPromptState().then((s) => saveNotifPromptState(markNotifPromptSkipped(s)))
            onChoice('monday')
          }}
        />
      </>
    )
  }

  return (
    <>
      <Words text={said.title.text} strong={said.title.strong} sub={said.sub}>
        {slots ? (
          <View style={styles.slots}>
            <Slots slots={slots} />
          </View>
        ) : null}
      </Words>
      <PrimaryButton label={said.buy} onPress={() => onChoice('premium')} />
      <Later label={said.later} onPress={() => void monday()} />
    </>
  )
}

const styles = StyleSheet.create({
  waiting: { height: 220 },
  words: { alignItems: 'center', marginBottom: spacing.lg },
  slots: { marginTop: -18, marginBottom: spacing.lg },
  title: {
    fontFamily: fontFamilies.bold,
    fontSize: 23,
    lineHeight: 29,
    letterSpacing: -0.4,
    color: colors.surface,
    textAlign: 'center',
  },
  strong: { color: ROSE_ON_NIGHT },
  sub: {
    fontFamily: fontFamilies.regular,
    fontSize: 16,
    lineHeight: 22,
    color: 'rgba(255,255,255,0.82)',
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  later: { alignSelf: 'center', paddingVertical: spacing.md, paddingHorizontal: spacing.lg, marginTop: spacing.xs },
  laterText: { fontFamily: fontFamilies.semiBold, fontSize: 16, lineHeight: 22, color: colors.surface },
})
