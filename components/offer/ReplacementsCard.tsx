/**
 * « 4 produits te vont mieux » : sous le score d'un produit, par quoi le remplacer.
 *
 * C'est ce que vend Premium, et ce n'est jamais un leurre (01/01/2027) :
 *   - fermé : de vrais produits, leur vraie photo et leur vrai score, sans leur nom ;
 *   - offert : le premier en entier, une fois par compte, puis les autres fermés ;
 *   - ouvert (Premium, et tout ce qu'elle avait analysé avant) : toute la liste ;
 *   - il lui va déjà : « Garde-le. », et rien à vendre.
 */
import { useEffect, useRef, useState, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import Animated from 'react-native-reanimated'

import { AnimatedGaugeFill } from '@/components/design/motion'
import { QuietButton } from '@/components/design/QuietButton'
import { WhiteCard } from '@/components/design/WhiteCard'
import { BetterRow } from '@/components/offer/BetterRow'
import { scoreColor } from '@/components/offer/ProductTile'
import { fadeUp, softScaleIn } from '@/components/onboarding/flow/motion'
import { ProductPhoto } from '@/components/onboarding/flow/product'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { InciLine } from '@/components/shared/InciLine'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import type { Replacements } from '@/hooks/useReplacements'
import { phCapture } from '@/lib/analytics/posthog'
import { haptic } from '@/lib/haptics'
import { firstLines, topScore } from '@/lib/offer/betterRow'
import { openOffer } from '@/lib/offer/openOffer'
import { BETTER, KEEP_WARNED, betterLabel, betterTitle, keepTitle, othersLine, scoreText, type OfferTitle } from '@/lib/offer/words'
import { reasonsFor, type BetterProduct } from '@/lib/onboarding/alternative'

/** Lignes ouvertes d'emblée en Premium ; les suivantes d'un toucher. */
const FIRST_LINES = 3

const Title: FC<{ title: OfferTitle; good?: boolean }> = ({ title, good = false }) => {
  const [before, after] = title.text.split(title.strong)
  return (
    <View style={[styles.titleBlock, !good && styles.titleSpace]}>
      <Text style={styles.title} accessibilityRole="header">
        {before}
        <Text style={{ color: good ? colors.rating.vert.text : colors.roseDeep }}>{title.strong}</Text>
        {after}
      </Text>
      {title.sub ? <Text style={styles.sub}>{title.sub}</Text> : null}
    </View>
  )
}

/** Celui qui est offert, en entier : sa photo, son nom, son score, et pourquoi. */
const Best: FC<{ product: BetterProduct; personal: boolean; onOpen: () => void }> = ({ product, personal, onOpen }) => (
  <Animated.View entering={softScaleIn(0, 0.96, 380)} style={styles.best}>
    <View style={styles.bestRow}>
      <ProductPhoto uri={product.imageUrl} size={96} />
      <View style={styles.texts}>
        {product.brand ? <Text style={styles.brand} numberOfLines={1}>{product.brand}</Text> : null}
        <Text style={styles.bestName} numberOfLines={3}>{product.name}</Text>
        <Text style={[styles.bestScore, { color: scoreColor(product.score) }]}>{scoreText(product.score, personal)}</Text>
        <View style={styles.gauge}>
          <AnimatedGaugeFill percent={product.score} color={scoreColor(product.score)} delay={200} duration={700} />
        </View>
      </View>
    </View>
    {reasonsFor(product).map((reason, i) => (
      <Animated.View key={reason} entering={fadeUp(300 + i * 140, 8, 320)} style={styles.why}>
        <Ionicons name="checkmark" size={18} color={colors.rating.vert.DEFAULT} />
        <InciLine text={reason} size={15} style={styles.whyText} />
      </Animated.View>
    ))}
    <QuietButton label={BETTER.sheet} after="chevron-forward" onPress={onOpen} />
  </Animated.View>
)

const Line: FC<{ product: BetterProduct; personal: boolean; onOpen: () => void }> = ({ product, personal, onOpen }) => (
  <Pressable
    onPress={onOpen}
    style={styles.line}
    accessibilityRole="button"
    accessibilityLabel={`${[product.brand, product.name].filter(Boolean).join(', ')}, ${scoreText(product.score, personal)}`}
  >
    <ProductPhoto uri={product.imageUrl} size={60} />
    <View style={styles.texts}>
      {product.brand ? <Text style={styles.brand} numberOfLines={1}>{product.brand}</Text> : null}
      <Text style={styles.lineName} numberOfLines={2}>{product.name}</Text>
    </View>
    <Text style={[styles.lineScore, { color: scoreColor(product.score) }]}>{scoreText(product.score, personal)}</Text>
    <Ionicons name="chevron-forward" size={16} color={colors.inkLight} />
  </Pressable>
)

export const ReplacementsCard: FC<{
  replacements: Replacements
  me: { personal: boolean; hair: boolean; avoids: boolean }
  /** Il contient ce qu'elle évite : même bien noté, on ne dit pas « garde-le ». */
  warned: boolean
  /** Remplaçants offerts par compte (`OfferRules.replacements`). */
  offered: number
  onOpen: (product: BetterProduct) => void
  /** Tout le rayon, quand il lui est ouvert. */
  onSeeAisle?: () => void
}> = ({ replacements: r, me, warned, offered, onOpen, onSeeAisle }) => {
  const [allShown, setAllShown] = useState(false)
  const { kind, list, access } = r
  const personal = me.personal
  const closed = kind !== 'found' || access === 'all' ? 0 : access === 'one' ? list.length - 1 : list.length

  // Une fois par état : ce qu'elle voit en entier, et ce qui reste fermé.
  const said = useRef<string | null>(null)
  useEffect(() => {
    if (kind !== 'found' || said.current === access) return
    said.current = access
    if (access === 'one' || access === 'all') {
      phCapture('alternative_shown', { count: list.length, free: access === 'one', where: 'app' })
    }
    if (closed > 0) phCapture('lock_viewed', { source: 'replacement' })
  }, [kind, access, list.length, closed])

  if (kind === 'hidden') return null

  const aisle = access === 'all' && onSeeAisle ? (
    <Pressable onPress={onSeeAisle} hitSlop={8} accessibilityRole="button" style={styles.link}>
      <Text style={styles.linkText}>{BETTER.aisle}</Text>
    </Pressable>
  ) : null

  if (kind === 'keep' || kind === 'nothing') {
    return (
      <WhiteCard padding={spacing.lg}>
        {kind === 'keep' && warned ? (
          <Title title={KEEP_WARNED} />
        ) : kind === 'keep' ? (
          <View style={styles.keep}>
            <Ionicons name="checkmark-circle" size={26} color={colors.rating.vert.DEFAULT} />
            <Title title={keepTitle(personal, me.hair)} good />
          </View>
        ) : (
          <Text style={styles.sub}>{BETTER.nothing(personal)}</Text>
        )}
        {aisle}
      </WhiteCard>
    )
  }

  // Le premier de la liste n'est pas toujours le mieux noté : on n'annonce que le plus haut.
  const first = list[0]
  /** `closedOnes` : ceux que l'offre ouvrirait, comptés comme sur l'écran. */
  const sell = (closedOnes: BetterProduct[], others = false) => {
    phCapture('lock_tapped', { source: 'replacement' })
    openOffer('replacement', { count: closedOnes.length, best: topScore(closedOnes), others, hair: me.hair })
  }
  const take = () => {
    haptic.success()
    void r.claim()
  }

  if (access === 'all') {
    const shown = allShown ? list : firstLines(list, FIRST_LINES)
    const more = list.length - shown.length
    return (
      <WhiteCard padding={spacing.lg}>
        <Title title={betterTitle({ count: list.length, best: topScore(list), personal, avoids: me.avoids })} />
        {shown.map((product) => (
          <Line key={product.ean} product={product} personal={personal} onOpen={() => onOpen(product)} />
        ))}
        {more > 0 ? (
          <Pressable onPress={() => setAllShown(true)} hitSlop={8} accessibilityRole="button" style={styles.link}>
            <Text style={styles.linkText}>{BETTER.all(more)}</Text>
          </Pressable>
        ) : (
          aisle
        )}
      </WhiteCard>
    )
  }

  if (access === 'one') {
    const others = list.slice(1)
    return (
      <WhiteCard padding={spacing.lg}>
        <Title title={{ text: betterLabel(personal), strong: 'Mieux', sub: null }} />
        <Best product={first} personal={personal} onOpen={() => onOpen(first)} />
        {others.length > 0 ? (
          <View style={styles.others}>
            <Text style={styles.othersText}>{othersLine(others.length, personal)}</Text>
            <BetterRow products={others} label={othersLine(others.length, personal)} personal={personal} onPress={() => sell(others, true)} />
          </View>
        ) : null}
      </WhiteCard>
    )
  }

  const title = betterTitle({ count: list.length, best: topScore(list), personal, avoids: me.avoids })
  return (
    <WhiteCard padding={spacing.lg}>
      <Title title={title} />
      <BetterRow products={list} label={title.text} personal={personal} onPress={access === 'free' ? take : () => sell(list)} />
      <View style={styles.action}>
        {access === 'free' ? (
          <>
            <PrimaryButton compact label={BETTER.gift} loading={r.claiming} onPress={take} />
            <Text style={styles.small}>{BETTER.giftLine(offered)}</Text>
          </>
        ) : (
          <PrimaryButton compact label={BETTER.open} onPress={() => sell(list)} />
        )}
      </View>
    </WhiteCard>
  )
}

const styles = StyleSheet.create({
  titleBlock: { flexShrink: 1, gap: 4 },
  titleSpace: { marginBottom: spacing.md },
  title: { ...typography.cardTitle, color: colors.ink },
  sub: { fontFamily: fontFamilies.regular, fontSize: 15, lineHeight: 21, color: colors.inkMuted },
  keep: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  action: { marginTop: spacing.base, gap: spacing.sm },
  small: { fontFamily: fontFamilies.regular, fontSize: 13.5, lineHeight: 19, color: colors.inkMuted, textAlign: 'center' },
  texts: { flex: 1, minWidth: 0, gap: 2 },
  brand: { fontFamily: fontFamilies.medium, fontSize: 13, lineHeight: 18, color: colors.inkMuted },

  best: { gap: 10 },
  bestRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
  bestName: { fontFamily: fontFamilies.semiBold, fontSize: 16, lineHeight: 21, color: colors.ink },
  bestScore: { fontFamily: fontFamilies.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.5 },
  gauge: { height: 6, borderRadius: 3, backgroundColor: colors.gray200, overflow: 'hidden' },
  why: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  whyText: { flex: 1, fontFamily: fontFamilies.regular, color: colors.ink },

  others: { marginTop: spacing.lg, gap: spacing.md },
  othersText: { fontFamily: fontFamilies.semiBold, fontSize: 15.5, lineHeight: 21, color: colors.ink, textAlign: 'center' },

  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.borderMuted,
  },
  lineName: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.ink },
  lineScore: { fontFamily: fontFamilies.bold, fontSize: 18, lineHeight: 24 },
  link: { alignSelf: 'center', paddingTop: spacing.md },
  linkText: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.roseDeep },
})
