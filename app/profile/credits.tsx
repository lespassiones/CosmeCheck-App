/**
 * « Réponses de Perle » : combien il t'en reste, ce qui en prend une, ce qui n'en
 * prend jamais. Accessible depuis le Profil. Jamais le mot « crédit » (`OFFRE.md`,
 * partie 12) : il reste celui du code et de la base.
 *
 * Aucun nombre écrit ici : le solde vient du serveur, les règles de `useOfferRules`,
 * les phrases de `lib/offer/words.ts`. Un compte d'avant la nouvelle règle y lit ce
 * qu'il garde et ce qu'il a reçu en plus.
 */

import { type FC } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import { Feather, Ionicons } from '@expo/vector-icons'

import { BackgroundGlow } from '@/components/design/BackgroundGlow'
import { Reveal } from '@/components/design/Reveal'
import { WhiteCard } from '@/components/design/WhiteCard'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { useCredits } from '@/hooks/useCredits'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useOfferRules } from '@/hooks/useOfferRules'
import { useProfile } from '@/hooks/useProfile'
import { showCreditsExhausted } from '@/lib/credits/exhaustedStore'
import { openOffer } from '@/lib/offer/openOffer'
import { ANSWERS_PAGE, BALANCE, answersShort } from '@/lib/offer/words'

/** Le parcours écrit la date de la règle quelques instants après le compte : un jour de marge. */
const ONE_DAY = 24 * 60 * 60 * 1000

const Lines: FC<{ title: string; lines: readonly string[]; icon: 'check' | 'message-circle'; tint: string }> = ({
  title,
  lines,
  icon,
  tint,
}) => (
  <View style={styles.section}>
    <Text style={styles.sectionTitle} accessibilityRole="header">
      {title}
    </Text>
    <WhiteCard padding={spacing.base}>
      <View style={styles.lines}>
        {lines.map((line) => (
          <View key={line} style={styles.line}>
            <Feather name={icon} size={18} color={tint} style={styles.lineIcon} />
            <Text style={styles.lineText}>{line}</Text>
          </View>
        ))}
      </View>
    </WhiteCard>
  </View>
)

const AnswersScreen: FC = () => {
  const insets = useSafeAreaInsets()
  const { credits, remaining, limit, renewalPeriod } = useCredits()
  const { profile } = useProfile()
  const rules = useOfferRules()
  const premium = useIsPremium()
  const period = renewalPeriod ?? 'daily'
  const refill = BALANCE.refill(limit, period)

  const since = (profile?.preferences as { offer_since?: string } | null | undefined)?.offer_since
  const wasHere = Date.parse(since ?? '') - Date.parse(profile?.created_at ?? '') > ONE_DAY

  return (
    <View style={styles.root}>
      <BackgroundGlow />
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <Pressable
            style={styles.backBtn}
            onPress={() => router.back()}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Retour"
          >
            <Ionicons name="chevron-back" size={24} color={colors.ink} />
          </Pressable>
          <Text style={styles.headerTitle}>{BALANCE.title}</Text>
          <View style={styles.backBtn} />
        </View>

        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing['2xl'] }]}
          showsVerticalScrollIndicator={false}
        >
          <Reveal stagger={70} style={styles.stack}>
            {credits?.ok ? (
              <WhiteCard padding={spacing.lg}>
                <Text style={styles.count}>
                  {remaining > 0 ? answersShort(remaining) : BALANCE.none(period)}
                  {remaining > 0 ? <Text style={styles.countWhen}> {BALANCE.now(period)}</Text> : null}
                </Text>
                {refill ? <Text style={styles.refill}>{refill}</Text> : null}
                {premium ? null : (
                  <View style={styles.button}>
                    {remaining > 0 ? (
                      <PrimaryButton label="Voir Premium" onPress={() => openOffer('profile')} />
                    ) : (
                      <PrimaryButton label="Voir mon bilan" onPress={() => showCreditsExhausted()} />
                    )}
                  </View>
                )}
              </WhiteCard>
            ) : null}

            <Lines
              title={ANSWERS_PAGE.free.title}
              lines={ANSWERS_PAGE.free.lines}
              icon="check"
              tint={colors.rating.vert.DEFAULT}
            />
            <Lines title={ANSWERS_PAGE.one.title} lines={ANSWERS_PAGE.one.lines} icon="message-circle" tint={colors.ink} />
            <Lines
              title={ANSWERS_PAGE.premium.title}
              lines={ANSWERS_PAGE.premium.lines(rules)}
              icon="check"
              tint={colors.rose}
            />
            {wasHere && !premium ? <Text style={styles.before}>{ANSWERS_PAGE.before(rules)}</Text> : null}
          </Reveal>
        </ScrollView>
      </SafeAreaView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...typography.h4, color: colors.ink },
  content: { paddingHorizontal: spacing.xl, paddingTop: spacing.base },
  // Reveal est l'unique enfant du ScrollView : il porte l'espace entre les blocs.
  stack: { gap: spacing.lg },

  count: { fontFamily: fontFamilies.bold, fontSize: 24, lineHeight: 31, letterSpacing: -0.4, color: colors.ink },
  countWhen: { fontFamily: fontFamilies.regular, fontSize: 18, letterSpacing: 0 },
  refill: { fontFamily: fontFamilies.regular, fontSize: 16, lineHeight: 22, color: colors.inkMuted, marginTop: spacing.xs },
  button: { marginTop: spacing.base },

  section: { gap: spacing.sm },
  sectionTitle: { ...typography.xsSemiBold, color: colors.inkMuted, letterSpacing: 0.6 },
  lines: { gap: spacing.md },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  lineIcon: { marginTop: 2 },
  lineText: { flex: 1, fontFamily: fontFamilies.regular, fontSize: 16, lineHeight: 22, color: colors.ink },
  before: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.inkMuted,
    paddingHorizontal: spacing.xs,
  },
})

export default AnswersScreen

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
