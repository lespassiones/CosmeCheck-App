/**
 * « Mes objectifs » (onglet Routine) : ce que sa routine fait pour chacun, en une jauge et
 * un pourcentage. Calculé par l'edge `goals-coverage` selon tous ses produits.
 *   - aucun objectif : elle en choisit ;
 *   - en gratuit     : fermé, avec ce que Premium regarde (`OFFRE.md`, partie 2). Un calcul
 *                      déjà fait reste affiché, sans pouvoir le refaire ;
 *   - à calculer     : un bouton (3 réponses) ;
 *   - calculé        : les jauges, et de quoi les refaire quand la routine a changé.
 *
 * Avec l'accord santé, elle mène aux produits trouvés pour ses objectifs (`ROUTES.GOALS`).
 */
import { type FC, useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { router, type Href } from 'expo-router'

import { AnimatedGaugeFill } from '@/components/design/motion'
import { QuietButton } from '@/components/design/QuietButton'
import { SectionHead } from '@/components/design/SectionHead'
import { WhiteCard } from '@/components/design/WhiteCard'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { useGoalsCoverage } from '@/hooks/useGoalsCoverage'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useOfferRules } from '@/hooks/useOfferRules'
import { useProfile } from '@/hooks/useProfile'
import { phCapture } from '@/lib/analytics/posthog'
import { openOffer } from '@/lib/offer/openOffer'
import { GOALS_CLOSED, GOALS_SEARCH, premiumUsedLine } from '@/lib/offer/words'
import type { CoverageItem } from '@/lib/routine/goalsCoverage'

/** Un objectif : son nom en entier, puis sa jauge. Rien à toucher, tout est là. */
const Goal: FC<{ item: CoverageItem; index: number }> = ({ item, index }) => (
  <View style={styles.goal} accessible accessibilityLabel={`${item.label} : ${item.percent} %`}>
    <View style={styles.goalHead}>
      <Text style={styles.goalName}>{item.label}</Text>
      <Text style={[styles.percent, { color: colors.rating[item.tone].text }]}>{`${item.percent}\u00a0%`}</Text>
    </View>
    <View style={styles.track}>
      <AnimatedGaugeFill percent={item.percent} color={colors.rating[item.tone].DEFAULT} animateKey={item.percent} delay={Math.min(index, 6) * 40} />
    </View>
  </View>
)

export const GoalsCoverageCard: FC = () => {
  const { state, coverage, reloadEnabled, goalsChanged, isEvaluating, noCredits, errored, goalCount, evaluate } =
    useGoalsCoverage()
  const premium = useIsPremium()
  const rules = useOfferRules()
  const { dataConsentGiven } = useProfile()
  const [all, setAll] = useState(false)
  const closed = !premium && state === 'needs_eval'
  useEffect(() => {
    if (closed) phCapture('lock_viewed', { source: 'goals' })
  }, [closed])

  if (state === 'empty_routine') return null

  const search = () => router.push({ pathname: ROUTES.GOALS, params: { from: 'routine' } } as Href)

  const body = () => {
    if (state === 'loading') return <View style={styles.room} />
    if (state === 'no_goals') {
      return (
        <>
          <Text style={styles.text}>Dis ce que tu veux pour ta peau ou tes cheveux.</Text>
          <QuietButton label="Choisir mes objectifs" onPress={dataConsentGiven ? search : () => router.push(ROUTES.PROFILE.OBJECTIVES)} />
        </>
      )
    }
    if (isEvaluating) {
      return (
        <View style={styles.waiting}>
          <ActivityIndicator color={colors.rose} />
          <Text style={styles.text}>Je regarde tes produits un par un…</Text>
        </View>
      )
    }
    if (closed) {
      return (
        <>
          <Text style={styles.text}>{GOALS_CLOSED.text(goalCount)}</Text>
          <QuietButton
            icon="lock-closed"
            label={GOALS_CLOSED.button}
            onPress={() => {
              phCapture('lock_tapped', { source: 'goals' })
              openOffer('goals')
            }}
          />
        </>
      )
    }
    // Une abonnée qui a tout utilisé aujourd'hui : rien à lui vendre.
    if (noCredits) return <Text style={styles.text}>{premiumUsedLine(rules)}</Text>
    if (state === 'ready') {
      const started = coverage.filter((c) => c.percent > 0)
      const shown = all || started.length === 0 ? coverage : started
      const hidden = coverage.length - shown.length
      return (
        <>
          <View style={styles.goals}>
            {shown.map((item, i) => (
              <Goal key={item.key} item={item} index={i} />
            ))}
          </View>
          {hidden > 0 ? (
            <QuietButton label={`Voir ${hidden > 1 ? `les ${hidden} autres` : "l'autre"}, encore à 0\u00a0%`} onPress={() => setAll(true)} />
          ) : null}
          {reloadEnabled && premium ? (
            <QuietButton icon="refresh" label="Ma routine a changé, recalculer" onPress={() => void evaluate(false)} />
          ) : null}
        </>
      )
    }
    return (
      <>
        <Text style={styles.text}>
          {errored
            ? 'Je n\'ai pas pu regarder. Réessaie dans un instant.'
            : goalsChanged
              ? 'Tes objectifs ont changé : je peux refaire le calcul.'
              : 'Je regarde tes produits : ce qui aide, ce qui manque.'}
        </Text>
        <QuietButton label="Voir si ma routine m'aide" onPress={() => void evaluate(false)} />
      </>
    )
  }

  return (
    <View>
      <SectionHead title="Mes objectifs" />
      <WhiteCard>
        <View style={styles.body}>
          {body()}
          {dataConsentGiven && state !== 'no_goals' ? (
            <QuietButton label={GOALS_SEARCH} onPress={search} />
          ) : null}
        </View>
      </WhiteCard>
    </View>
  )
}

const styles = StyleSheet.create({
  body: { gap: spacing.base },
  // La hauteur d'une phrase et d'un bouton : la carte ne grandit pas sous les yeux.
  room: { height: 106 },
  text: { ...typography.small, color: colors.ink },
  waiting: { minHeight: 106, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  goals: { gap: spacing.base },
  goal: { gap: 8 },
  goalHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  goalName: { ...typography.smallMedium, color: colors.ink, flex: 1 },
  percent: { fontFamily: fontFamilies.bold, fontSize: 15, lineHeight: 21 },
  track: { height: 8, borderRadius: radius.full, backgroundColor: colors.track, overflow: 'hidden' },
})
