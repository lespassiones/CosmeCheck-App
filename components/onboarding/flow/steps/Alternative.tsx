/**
 * « J'ai trouvé mieux pour toi » (31/12/2026) : la promesse de l'appli, tenue
 * devant elle, juste après son score et juste avant l'offre.
 *
 * Deux cas :
 *   - son produit est sous 70 : un vrai produit du catalogue, mieux noté pour elle
 *     par le même calcul, montré en entier (c'est le remplaçant offert), puis les
 *     autres, leur vraie photo et leur vrai score, sans leur nom (`BetterRow`) ;
 *   - il est à 70 ou plus : « Celui-là te va. Garde-le. » On ne lui vend pas mieux
 *     que ce qui lui va déjà.
 *
 * Rien trouvé, rien à dire : l'écran ne s'affiche pas (`visibleSteps`). Les
 * produits viennent du montage (`findBetter`), aucun appel ici.
 */

import { useEffect, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import Animated from 'react-native-reanimated'

import { toneForScore } from '../../../../supabase/functions/personal-insights/compat'
import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { AnimatedGaugeFill, useCountUp } from '@/components/design/motion'
import { BetterRow } from '@/components/offer/BetterRow'
import { InciLine } from '@/components/shared/InciLine'
import { phCapture } from '@/lib/analytics/posthog'
import { haptic } from '@/lib/haptics'
import { GOOD_FOR_YOU, type BetterProduct } from '@/lib/onboarding/alternative'
import type { ScannedProduct } from '@/lib/onboarding/draft'
import { fade, fadeUp, softScaleIn } from '@/components/onboarding/flow/motion'
import { ProductPhoto } from '@/components/onboarding/flow/product'
import {
  Accent,
  BubbleText,
  Gap,
  PerleBubble,
  PrimaryButton,
  RevealAt,
  StepLayout,
  fitFont,
  fitSize,
  useFit,
} from '@/components/onboarding/flow/ui'
import type { StepProps } from '@/components/onboarding/flow/types'

// Déroulé, en ms depuis l'arrivée : le sien, puis le remplaçant, puis pourquoi.
const MINE_AT = 260
const BEST_AT = 720
const COUNT_MS = 1000
const WHY_AT = BEST_AT + COUNT_MS + 150
const WHY_STEP = 200

/** Les mêmes paliers de couleur que l'écran du score. */
const scoreColor = (score: number): string => colors.rating[toneForScore(score)].DEFAULT

/** Un produit et son score, avec sa barre. */
const Side: FC<{
  product: { brand: string | null; name: string; imageUrl: string | null }
  score: number
  label: string
  at: number
  best?: boolean
}> = ({ product, score, label, at, best = false }) => {
  const fit = useFit()
  const shown = useCountUp(score, score, best ? COUNT_MS : 500, at + 150)
  const num = fitFont(best ? 38 : 26, fit)
  const name = fitFont(best ? 14.5 : 13, fit)
  return (
    <Animated.View
      entering={best ? softScaleIn(at, 0.94, 460) : fadeUp(at, 10, 380)}
      style={[
        styles.side,
        best ? styles.sideBest : styles.sideMine,
        { paddingVertical: fitSize(14, fit), gap: fitSize(8, fit) },
      ]}
      accessible
      accessibilityLabel={`${label} : ${product.name}, ${score} sur 100`}
    >
      <Text style={[styles.sideLabel, best && styles.sideLabelBest, { fontSize: fitFont(12, fit) }]}>{label}</Text>
      <ProductPhoto uri={product.imageUrl} size={fitSize(best ? 108 : 78, fit)} dim={!best} />
      <Text style={[styles.sideNum, { fontSize: num, lineHeight: Math.round(num * 1.12), color: scoreColor(score) }]}>
        {shown}
        <Text style={{ fontSize: Math.round(num * 0.48) }}> %</Text>
      </Text>
      <View style={styles.gauge}>
        <AnimatedGaugeFill percent={score} color={scoreColor(score)} delay={at + 150} duration={best ? COUNT_MS : 500} />
      </View>
      <Text
        style={[styles.sideName, best && styles.sideNameBest, { fontSize: name, lineHeight: Math.round(name * 1.3) }]}
        numberOfLines={3}
      >
        {[product.brand, product.name].filter(Boolean).join(' ')}
      </Text>
    </Animated.View>
  )
}

const Why: FC<{ text: string; at: number }> = ({ text, at }) => {
  const fit = useFit()
  const size = fitFont(15.5, fit)
  return (
    <Animated.View entering={fadeUp(at, 10, 380)} style={[styles.why, { paddingVertical: fitSize(4, fit) }]}>
      <Ionicons name="checkmark" size={Math.round(size * 1.3)} color={colors.rating.vert.DEFAULT} />
      <InciLine text={text} size={size} style={styles.whyText} />
    </Animated.View>
  )
}

/** Au plus trois raisons : sa promesse tenue, puis ce qui lui va. Jamais deux fois la même chose. */
function reasons(best: BetterProduct): string[] {
  const promise = best.promise?.replace(/\.$/, '') ?? null
  const cited = promise ? /: ([^,]+), \d/.exec(promise)?.[1] : undefined
  const others = best.goodPoints.filter((g) => !cited || !g.toLowerCase().includes(cited.toLowerCase()))
  return [...(promise ? [promise] : []), ...others].slice(0, 3)
}

const Found: FC<{
  mine: ScannedProduct
  mineScore: number
  better: readonly BetterProduct[]
  personal: boolean
  who: string
  next: () => void
}> = ({ mine, mineScore, better, personal, who, next }) => {
  const fit = useFit()
  const best = better[0]
  const closed = better.slice(1)
  const why = reasons(best)
  const moreAt = WHY_AT + why.length * WHY_STEP + 200

  useEffect(() => {
    phCapture('alternative_shown', { count: better.length, free: true, where: 'onboarding' })
    if (closed.length > 0) phCapture('lock_viewed', { source: 'replacement' })
    const t = setTimeout(haptic.success, BEST_AT + COUNT_MS)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <StepLayout
      key="mieux"
      animate={false}
      footerDelay={BEST_AT + 400}
      footer={<PrimaryButton label="Je ne veux plus acheter à l'aveugle" onPress={next} />}
    >
      <Gap h={12} />
      <RevealAt delay={0}>
        <PerleBubble size={58}>
          <BubbleText>
            {personal ? 'J\'ai trouvé ' : 'J\'ai trouvé un produit '}
            <Accent>{personal ? 'mieux pour toi' : 'mieux noté'}</Accent>
            {`${who}.`}
          </BubbleText>
        </PerleBubble>
      </RevealAt>
      <Gap h={18} />
      <View style={[styles.sides, { gap: fitSize(12, fit) }]}>
        <Side product={mine} score={mineScore} label="LE TIEN" at={MINE_AT} />
        <Side product={best} score={best.score} label={personal ? 'MIEUX POUR TOI' : 'MIEUX NOTÉ'} at={BEST_AT} best />
      </View>
      <Gap h={16} />
      {why.map((t, i) => (
        <Why key={t} text={t} at={WHY_AT + i * WHY_STEP} />
      ))}
      {closed.length > 0 ? (
        <>
          <Gap h={14} />
          <Animated.View entering={fade(moreAt, 420)}>
            <More others={closed.length} personal={personal} />
          </Animated.View>
          <Gap h={10} />
          <Animated.View entering={fadeUp(moreAt + 120, 10, 420)}>
            <BetterRow
              products={closed}
              label={`${closed.length} de plus`}
              onPress={() => {
                phCapture('lock_tapped', { source: 'replacement' })
                next()
              }}
            />
          </Animated.View>
        </>
      ) : null}
    </StepLayout>
  )
}

/** Le vrai nombre des autres, compté par le même calcul. */
const More: FC<{ others: number; personal: boolean }> = ({ others, personal }) => {
  const size = fitFont(16.5, useFit())
  const s = others > 1
  return (
    <Text style={[styles.more, { fontSize: size, lineHeight: Math.round(size * 1.35) }]}>
      Et <Text style={styles.moreNum}>{s ? `${others} autres` : 'un autre'}</Text>{' '}
      {personal ? (s ? 'te vont mieux aussi.' : 'te va mieux aussi.') : s ? 'sont mieux notés aussi.' : 'est mieux noté aussi.'}
    </Text>
  )
}

/** Dix flacons, trois en rouge : 29 % de 355 produits vérifiés, 108 personnes (24/10 au 31/12/2026). */
const TenBottles: FC<{ at: number }> = ({ at }) => {
  const fit = useFit()
  const h = fitSize(46, fit)
  return (
    <View style={styles.bottles} accessible accessibilityLabel="3 produits sur 10">
      {Array.from({ length: 10 }, (_, i) => {
        const color = i < 3 ? colors.halfDonut.rouge : colors.gray200
        return (
          <Animated.View key={i} entering={fadeUp(at + i * 55, 8, 300)} style={styles.bottle}>
            <View style={{ width: '46%', height: h * 0.2, borderRadius: 3, backgroundColor: color }} />
            <View style={{ width: '100%', height: h * 0.76, borderRadius: 7, backgroundColor: color }} />
          </Animated.View>
        )
      })}
    </View>
  )
}

const Keep: FC<{ product: ScannedProduct; score: number; personal: boolean; who: string; next: () => void }> = ({
  product,
  score,
  personal,
  who,
  next,
}) => {
  const fit = useFit()
  const size = fitFont(17, fit)
  useEffect(() => {
    const t = setTimeout(haptic.success, 500)
    return () => clearTimeout(t)
  }, [])
  return (
    <StepLayout
      key="garde"
      animate={false}
      footerDelay={900}
      footer={<PrimaryButton label="Oui, on regarde les autres" onPress={next} />}
    >
      <Gap h={12} />
      <RevealAt delay={0}>
        <PerleBubble size={58}>
          <BubbleText>
            {personal ? 'Celui-là te va' : 'Celui-là est bien noté'}
            {`${who}. `}
            <Accent>Garde-le.</Accent>
          </BubbleText>
        </PerleBubble>
      </RevealAt>
      <Gap h={18} />
      <View style={styles.keepRow}>
        <Side product={product} score={score} label={personal ? 'À GARDER' : 'BIEN NOTÉ'} at={MINE_AT} best />
      </View>
      <Gap h={26} />
      <TenBottles at={1150} />
      <Gap h={14} />
      <Animated.View entering={fade(1500, 420)}>
        <Text style={[styles.stat, { fontSize: size, lineHeight: Math.round(size * 1.38) }]}>
          Mais <Text style={styles.moreNum}>3 produits sur 10</Text> vérifiés ici ne vont pas à la personne qui les
          utilise. <Text style={styles.statAsk}>On regarde les autres ?</Text>
        </Text>
      </Animated.View>
    </StepLayout>
  )
}

export const AlternativeStep: FC<StepProps> = ({ draft, next, firstName }) => {
  const p = draft.scanned
  const mine = draft.compatSummary
  if (!p || !mine) return null
  const personal = draft.consent?.granted === true
  const who = firstName ? `, ${firstName}` : ''
  const better = draft.better ?? []
  if (mine.score >= GOOD_FOR_YOU) return <Keep product={p} score={mine.score} personal={personal} who={who} next={next} />
  // Rien de mieux trouvé : on ne dit pas « garde-le » d'un produit qui ne lui va pas.
  if (better.length === 0) return null
  return <Found mine={p} mineScore={mine.score} better={better} personal={personal} who={who} next={next} />
}

const styles = StyleSheet.create({
  sides: { flexDirection: 'row', alignItems: 'center' },
  side: { alignItems: 'center', borderRadius: 22, borderWidth: 1, paddingHorizontal: 12 },
  sideMine: { flex: 1, backgroundColor: colors.gray50, borderColor: colors.border },
  sideBest: {
    flex: 1.45,
    backgroundColor: colors.surface,
    borderColor: colors.rating.vert.DEFAULT,
    borderWidth: 1.5,
    shadowColor: colors.ink,
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  sideLabel: { fontFamily: fontFamilies.bold, letterSpacing: 1.2, color: colors.inkMuted },
  sideLabelBest: { color: colors.rating.vert.text },
  sideNum: { fontFamily: fontFamilies.bold, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  gauge: { width: '80%', height: 6, borderRadius: 3, backgroundColor: colors.gray200, overflow: 'hidden' },
  sideName: { fontFamily: fontFamilies.regular, color: colors.inkMuted, textAlign: 'center' },
  sideNameBest: { fontFamily: fontFamilies.semiBold, color: colors.ink },
  keepRow: { alignItems: 'center', width: '62%', alignSelf: 'center', flexDirection: 'row' },
  why: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  whyText: { flex: 1, fontFamily: fontFamilies.medium, color: colors.ink },
  more: { fontFamily: fontFamilies.semiBold, color: colors.ink, textAlign: 'center' },
  moreNum: { fontFamily: fontFamilies.bold, color: colors.rose },
  bottles: { flexDirection: 'row', justifyContent: 'center', gap: 7 },
  bottle: { width: 24, alignItems: 'center', gap: 2 },
  stat: { fontFamily: fontFamilies.regular, color: colors.ink, textAlign: 'center' },
  statAsk: { fontFamily: fontFamilies.bold },
})
