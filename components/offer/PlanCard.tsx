/**
 * La suite, en une carte : ses produits vérifiés, ce qu'il reste, et UN bouton
 * (`lib/offer/plan.ts`). En haut de l'accueil, avec son souci redit dans ses mots et
 * ses produits qui s'ouvrent d'un toucher ; et sous la fiche d'un produit qu'on vient de
 * vérifier, pour enchaîner sur le suivant.
 *
 * Sous une fiche, elle se tait quand elle n'aide pas : en gratuit sans réponse, la
 * carte fermée juste au-dessus dit déjà tout.
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'

import { QuietButton } from '@/components/design/QuietButton'
import { WhiteCard } from '@/components/design/WhiteCard'
import { Slots } from '@/components/offer/OfferHero'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { useCredits } from '@/hooks/useCredits'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useOfferPerson } from '@/hooks/useOfferPerson'
import { useOfferRules } from '@/hooks/useOfferRules'
import { phCapture } from '@/lib/analytics/posthog'
import { openOffer } from '@/lib/offer/openOffer'
import { planFor, type Plan } from '@/lib/offer/plan'
import { nextFreeAnswer } from '@/lib/offer/rules'
import { bilanSlots } from '@/lib/offer/view'
import { PLAN } from '@/lib/offer/words'
import { unbroken } from '@/lib/utils/unbroken'

const helps = (plan: Plan, premium: boolean): boolean =>
  premium ? plan.action !== 'scan' : plan.action === 'verify' && plan.does === 'scan'

export const PlanCard: FC<{
  where: 'home' | 'sheet'
  /** Un autre bouton rose est déjà au-dessus : celui-ci passe au second rang. */
  quiet?: boolean
}> = ({ where, quiet = false }) => {
  const { person, isLoading } = useOfferPerson()
  const { credits, remaining } = useCredits()
  const rules = useOfferRules()
  const premium = useIsPremium()
  // Sur l'accueil, la carte garde sa place : le reste ne saute pas quand elle arrive.
  if (isLoading) return where === 'home' ? <WhiteCard style={styles.waiting}>{null}</WhiteCard> : null

  const { bilan, personal } = person
  const plan = planFor({
    bilan,
    personal,
    premium,
    answers: credits?.ok ? remaining : null,
    when: nextFreeAnswer(rules, new Date()),
  })
  if (where === 'sheet' && !helps(plan, premium)) return null

  const slots = bilanSlots(bilan)
  const mind = where === 'home' && personal ? PLAN.mind(person) : null
  const title = unbroken(plan.title.text)
  const strong = unbroken(plan.title.strong)
  const at = title.indexOf(strong)
  const go = () => {
    if (where === 'home') phCapture('home_plan_tapped', { action: plan.action })
    if (plan.does === 'offer') return openOffer('credits')
    if (plan.does === 'sheet' && plan.analysisId) return router.push(ROUTES.ANALYSE.DETAIL(plan.analysisId))
    const scan = { pathname: ROUTES.TABS.SCAN, params: { mode: 'barcode' } } as const
    // Depuis une fiche, on revient aux onglets : jamais deux copies de l'appli empilées.
    if (where === 'sheet') router.dismissTo(scan)
    else router.push(scan)
  }

  return (
    <WhiteCard padding={spacing.base}>
      <Text style={styles.title} accessibilityRole="header" textBreakStrategy="balanced" lineBreakStrategyIOS="push-out">
        {title.slice(0, at)}
        <Text style={styles.strong}>{strong}</Text>
        {title.slice(at + strong.length)}
      </Text>
      {mind ? (
        <Text style={styles.mind} textBreakStrategy="balanced" lineBreakStrategyIOS="push-out">
          {mind}
        </Text>
      ) : null}
      {slots ? (
        <View style={styles.slots}>
          <Slots
            slots={slots}
            on="white"
            inset={spacing.base * 2}
            onOpen={where === 'home' ? (p) => p.analysisId && router.push(ROUTES.ANALYSE.DETAIL(p.analysisId)) : undefined}
          />
        </View>
      ) : null}
      {plan.line ? <Text style={styles.line}>{plan.line}</Text> : null}
      <View style={styles.button}>
        {quiet ? (
          <QuietButton label={plan.button} onPress={go} />
        ) : (
          <PrimaryButton compact label={plan.button} onPress={go} />
        )}
      </View>
    </WhiteCard>
  )
}

const styles = StyleSheet.create({
  waiting: { height: 236 },
  title: { ...typography.cardTitle, color: colors.ink, textAlign: 'center' },
  strong: { color: colors.roseDeep },
  // Les cases portent déjà leur marge du haut.
  slots: { marginTop: -4 },
  mind: { fontFamily: fontFamilies.regular, fontSize: 15, lineHeight: 21, color: colors.inkMuted, textAlign: 'center', marginTop: 4 },
  line: { fontFamily: fontFamilies.regular, fontSize: 15, lineHeight: 21, color: colors.inkMuted, textAlign: 'center', marginTop: spacing.md },
  button: { marginTop: spacing.base },
})
