/**
 * « On a trouvé 12 produits pour tes 5 objectifs » (`OBJECTIFS.md`, parties 4 et 9.6),
 * juste sous la carte du haut : la première dit ce qui ne va pas, celle-ci ce qu'il lui
 * faut. Toute la carte ouvre l'écran « Pour toi », jamais l'offre.
 *
 * Elle ne compte rien et n'écrit aucune phrase : tout vient de `useGoalCard`. En gratuit
 * les photos sont floutées, avec leur vrai score ; en Premium elles sont nettes. Jamais de
 * deuxième bouton rose sur l'accueil.
 */
import { useEffect, useRef, type FC } from 'react'
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { router, type Href } from 'expo-router'

import { FilledPhoto } from '@/components/design/FilledPhoto'
import { QuietButton } from '@/components/design/QuietButton'
import { WhiteCard } from '@/components/design/WhiteCard'
import { BetterRow, WaitingRow } from '@/components/offer/BetterRow'
import { scoreColor } from '@/components/offer/ProductTile'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { fontFamilies } from '@/constants/typography'
import { useGoalCard } from '@/hooks/useGoalCard'
import { useScreenFocused } from '@/hooks/useScreenActive'
import { phCapture } from '@/lib/analytics/posthog'
import type { GoalTile, Said } from '@/lib/goals/contract'
import { GOALS } from '@/lib/goals/words'
import { rowTiles } from '@/lib/offer/betterRow'
import { scoreText } from '@/lib/offer/words'
import { noOrphan } from '@/lib/utils/unbroken'

const Title: FC<{ title: Said }> = ({ title }) => {
  const at = title.text.indexOf(title.strong)
  return (
    <Text style={styles.title} textBreakStrategy="balanced">
      {title.text.slice(0, at)}
      <Text style={styles.strong}>{title.strong}</Text>
      {title.text.slice(at + title.strong.length)}
    </Text>
  )
}

/** La même rangée que `BetterRow`, ouverte : photo nette, marque, score. */
const OpenRow: FC<{ products: readonly GoalTile[] }> = ({ products }) => {
  const { shown, more } = rowTiles(products)
  return (
    <View style={styles.row}>
      {shown.map((p) => (
        <View key={p.ean} style={styles.tile}>
          <View style={styles.photo}>{p.imageUrl ? <FilledPhoto uri={p.imageUrl} /> : null}</View>
          <Text style={styles.brand} numberOfLines={1}>
            {p.brand ?? p.kind}
          </Text>
          <Text style={[styles.score, { color: scoreColor(p.score) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {scoreText(p.score, true)}
          </Text>
        </View>
      ))}
      {more > 0 ? (
        <View style={styles.tile}>
          <View style={[styles.photo, styles.morePhoto]}>
            <Text style={styles.more}>{`+${more}`}</Text>
          </View>
        </View>
      ) : null}
    </View>
  )
}

/** Pendant la recherche : la place de la carte finie, pour que le reste de la page ne bouge pas. */
const Waiting: FC = () => {
  const { fontScale } = useWindowDimensions()
  const big = Math.max(1, fontScale)
  return (
    <WhiteCard padding={spacing.base} style={styles.card}>
      <View style={[styles.waitingHead, { minHeight: HEAD * big }]}>
        <Text style={styles.waiting}>{noOrphan(GOALS.waiting)}</Text>
      </View>
      <View style={styles.products}>
        <WaitingRow />
      </View>
      <View style={{ height: HOOK * big }} />
      <View style={styles.waitingButton} />
    </WhiteCard>
  )
}

export const GoalsCard: FC = () => {
  const { fontScale } = useWindowDimensions()
  const card = useGoalCard()
  const focused = useScreenFocused()
  const seen = useRef(new Set<string>())
  const state = card.kind === 'none' || card.kind === 'waiting' ? null : card.kind
  const count = 'tiles' in card ? card.tiles.length : 0

  // Une fois par état et par visite : revenir sur l'accueil en commence une autre.
  useEffect(() => {
    if (!focused) return seen.current.clear()
    if (!state || seen.current.has(state)) return
    seen.current.add(state)
    phCapture('goal_card_viewed', { state, count })
  }, [focused, state, count])

  if (card.kind === 'none') return null
  if (card.kind === 'waiting') return <Waiting />

  const { kind, title, sub, hook, button, tiles } = card
  const open = () => {
    phCapture('goal_card_tapped', { state: kind })
    if (kind === 'covered') return router.navigate(ROUTES.TABS.ROUTINE)
    router.push(`${ROUTES.GOALS}?from=home` as Href)
  }

  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={[title.text, sub, hook, button].filter(Boolean).join('\n')}
      style={styles.card}
    >
      <WhiteCard padding={spacing.base}>
        {/* La même place que pendant la recherche, que le sous-titre fasse une ligne ou deux. */}
        <View style={[styles.wide, kind === 'found' && { minHeight: HEAD * Math.max(1, fontScale) }]}>
          <Title title={title} />
          <Text style={styles.sub} textBreakStrategy="balanced">
            {noOrphan(sub)}
          </Text>
        </View>
        {tiles.length > 0 ? (
          <View style={styles.products}>
            {tiles.some((t) => t.closed) ? (
              <BetterRow products={tiles} personal label={title.text} onPress={open} />
            ) : (
              <OpenRow products={tiles} />
            )}
          </View>
        ) : null}
        {hook ? <Text style={styles.hook}>{noOrphan(hook)}</Text> : null}
        <QuietButton label={button} after="chevron-forward" onPress={open} style={styles.button} />
      </WhiteCard>
    </Pressable>
  )
}

/** Le titre et le sous-titre sur deux lignes chacun, puis l'accroche et sa marge. */
const HEAD = 24 * 2 + 4 + 21 * 2
const HOOK = spacing.md + 21

const styles = StyleSheet.create({
  card: { marginTop: spacing.block },
  // Le titre va plus près des bords que le reste, comme celui de la carte du haut.
  wide: { marginHorizontal: -spacing.sm, justifyContent: 'center' },
  title: { fontFamily: fontFamilies.bold, fontSize: 18, lineHeight: 24, letterSpacing: -0.3, color: colors.ink, textAlign: 'center' },
  strong: { color: colors.roseDeep },
  sub: { fontFamily: fontFamilies.regular, fontSize: 15, lineHeight: 21, color: colors.inkMuted, textAlign: 'center', marginTop: 4 },
  products: { marginTop: spacing.base },
  hook: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 21, color: colors.ink, textAlign: 'center', marginTop: spacing.md },
  button: { marginTop: spacing.base },
  row: { flexDirection: 'row', justifyContent: 'center', gap: 10, alignSelf: 'stretch' },
  tile: { flex: 1, maxWidth: 88, alignItems: 'center' },
  photo: {
    alignSelf: 'stretch',
    aspectRatio: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  morePhoto: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.gray50 },
  more: { fontFamily: fontFamilies.bold, fontSize: 18, lineHeight: 23, color: colors.ink },
  brand: { alignSelf: 'stretch', fontFamily: fontFamilies.regular, fontSize: 12, lineHeight: 17, color: colors.inkMuted, textAlign: 'center', marginVertical: 9 },
  score: { alignSelf: 'stretch', textAlign: 'center', fontFamily: fontFamilies.bold, fontSize: 17, lineHeight: 22 },
  waitingHead: { justifyContent: 'center' },
  waiting: { fontFamily: fontFamilies.regular, fontSize: 15, lineHeight: 21, color: colors.inkMuted, textAlign: 'center' },
  waitingButton: { height: 48, marginTop: spacing.base, borderRadius: 999, backgroundColor: colors.gray50 },
})
