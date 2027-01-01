/**
 * En haut de l'historique, un jour de grosses courses : « Tu as scanné 12 produits.
 * Lesquels sont faits pour toi ? ». Un appui ouvre l'offre, avec les mêmes mots.
 *
 * Elle se tait dès que ça ne sert à rien : abonnée, moins de cinq produits à vérifier
 * ce jour-là, ou journée pas encore lue en entier (`lastBigDay`).
 */
import { useEffect, useRef, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { WhiteCard } from '@/components/design/WhiteCard'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useOfferPerson } from '@/hooks/useOfferPerson'
import { phCapture } from '@/lib/analytics/posthog'
import { BIG_DAY, type BigDay } from '@/lib/history/timeline'
import { openOffer } from '@/lib/offer/openOffer'
import { bigDayButton, bigDayTitle } from '@/lib/offer/words'

export const BigDayCard: FC<{ day: BigDay }> = ({ day }) => {
  const premium = useIsPremium()
  const { person, isLoading } = useOfferPerson()
  const checked = new Set(person.bilan.checked.map((c) => c.key))
  const open = day.codes.filter((code) => !checked.has(code)).length
  const shown = !premium && !isLoading && open >= BIG_DAY

  const said = useRef(false)
  useEffect(() => {
    if (!shown || said.current) return
    said.current = true
    phCapture('lock_viewed', { source: 'history' })
  }, [shown])

  if (!shown) return null

  const count = day.codes.length
  const title = bigDayTitle(count, day.below, person.personal)
  const [before, after] = title.text.split(title.strong)
  const go = () => {
    phCapture('lock_tapped', { source: 'history' })
    openOffer('history', { count, below: day.below })
  }
  return (
    <WhiteCard padding={spacing.base} style={styles.card}>
      <Text style={styles.title} accessibilityRole="header">
        {before}
        <Text style={styles.strong}>{title.strong}</Text>
        {after}
      </Text>
      {title.sub ? <Text style={styles.sub}>{title.sub}</Text> : null}
      <View style={styles.button}>
        <PrimaryButton compact label={bigDayButton(count)} onPress={go} />
      </View>
    </WhiteCard>
  )
}

const styles = StyleSheet.create({
  card: { marginTop: spacing.md },
  title: { ...typography.cardTitle, color: colors.ink, textAlign: 'center' },
  strong: { color: colors.roseDeep },
  sub: {
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 21,
    color: colors.inkMuted,
    textAlign: 'center',
    marginTop: 4,
  },
  button: { marginTop: spacing.base },
})
