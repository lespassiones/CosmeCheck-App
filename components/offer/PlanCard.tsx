/**
 * La suite, en une carte : ses produits vérifiés, ce qu'il reste, et UN bouton
 * (`lib/offer/plan.ts`). En haut de l'accueil, avec ce qu'elle va savoir, puis son souci
 * redit dans ses mots, et ses produits qui s'ouvrent d'un toucher ; et sous la fiche d'un
 * produit qu'on vient de vérifier, pour enchaîner sur le suivant.
 *
 * Sous une fiche, elle se tait quand elle n'aide pas : en gratuit sans réponse, la
 * carte fermée juste au-dessus dit déjà tout.
 */
import { useState, type FC } from 'react'
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { router } from 'expo-router'

import { QuietButton } from '@/components/design/QuietButton'
import { WhiteCard } from '@/components/design/WhiteCard'
import { Slots } from '@/components/offer/OfferHero'
import { OneLineTitle } from '@/components/offer/OneLineTitle'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { fontFamilies } from '@/constants/typography'
import { useCredits } from '@/hooks/useCredits'
import { useFirstSwap } from '@/hooks/useFirstSwap'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useOfferPerson } from '@/hooks/useOfferPerson'
import { useOfferRules } from '@/hooks/useOfferRules'
import { phCapture } from '@/lib/analytics/posthog'
import { openOffer } from '@/lib/offer/openOffer'
import { planFor, underTitle, type Plan } from '@/lib/offer/plan'
import { nextFreeAnswer } from '@/lib/offer/rules'
import { bilanSlots } from '@/lib/offer/view'
import { noOrphan } from '@/lib/utils/unbroken'

/** En dessous, la phrase sous le titre prendrait une troisième ligne : elle s'écrit plus petit. */
const NARROW = 350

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
  const narrow = useWindowDimensions().width < NARROW
  const [opening, setOpening] = useState(false)
  const { swap, resolve } = useFirstSwap(
    person.bilan.checked,
    person.bilan.replace > 0 && !person.bilan.left && (where === 'home' || premium),
  )
  // Sur l'accueil, la carte garde sa place : le reste ne saute pas quand elle arrive.
  if (isLoading) return where === 'home' ? <WhiteCard style={styles.waiting}>{null}</WhiteCard> : null

  const { bilan, personal } = person
  const plan = planFor({
    bilan,
    personal,
    premium,
    answers: credits?.ok ? remaining : null,
    when: nextFreeAnswer(rules, new Date()),
    swappable: swap?.kind !== 'none',
  })
  if (where === 'sheet' && !helps(plan, premium)) return null

  const slots = bilanSlots(bilan)
  const under = where === 'home' ? underTitle(person) : null
  const go = async () => {
    if (where === 'home') phCapture('home_plan_tapped', { action: plan.action })
    if (plan.does === 'offer') return openOffer('credits')
    if (plan.does === 'sheet' && plan.analysisId) {
      // Le moins bon qui a vraiment un remplaçant. Souvent déjà trouvé, sinon on l'attend ici.
      setOpening(true)
      const first = await resolve()
      setOpening(false)
      return router.push(ROUTES.ANALYSE.DETAIL(first.kind === 'found' ? first.analysisId : plan.analysisId))
    }
    const scan = { pathname: ROUTES.TABS.SCAN, params: { mode: 'barcode' } } as const
    // Depuis une fiche, on revient aux onglets : jamais deux copies de l'appli empilées.
    if (where === 'sheet') router.dismissTo(scan)
    else router.push(scan)
  }

  return (
    <WhiteCard padding={spacing.base}>
      <View style={styles.wide}>
        <OneLineTitle title={plan.title} short={plan.short} />
        {under ? (
          <Text style={[styles.under, narrow && styles.underNarrow]} textBreakStrategy="simple">
            {noOrphan(under)}
          </Text>
        ) : null}
      </View>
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
          <QuietButton label={plan.button} onPress={() => void go()} />
        ) : (
          <PrimaryButton compact label={plan.button} loading={opening} onPress={() => void go()} />
        )}
      </View>
    </WhiteCard>
  )
}

const styles = StyleSheet.create({
  waiting: { height: 250 },
  // Le titre et sa phrase vont plus près des bords que le reste : une ligne au lieu de deux.
  wide: { marginHorizontal: -spacing.sm },
  // Les cases portent déjà leur marge du haut.
  slots: { marginTop: -4 },
  under: { fontFamily: fontFamilies.regular, fontSize: 15, lineHeight: 21, color: colors.inkMuted, textAlign: 'center', marginTop: 4 },
  underNarrow: { fontSize: 13.5, lineHeight: 19 },
  line: { fontFamily: fontFamilies.regular, fontSize: 15, lineHeight: 21, color: colors.inkMuted, textAlign: 'center', marginTop: spacing.md },
  button: { marginTop: spacing.base },
})
