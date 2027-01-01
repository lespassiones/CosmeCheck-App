/**
 * Le verdict (refait le 31/12/2026) : le moment où l'appli montre ce qu'elle vaut,
 * sur SON produit, avant toute question sur elle et avant tout prix.
 *
 * Raconté en trois temps, comme on retourne un flacon :
 *   1. DEVANT : ce qu'il promet (sa réponse à l'écran d'avant) ;
 *   2. DERRIÈRE : la notice se déplie, et dit s'il a de quoi le faire ;
 *   3. la pépite : une phrase vraie et surprenante, dite par Perle.
 * Puis la preuve : ses étoiles, et sa liste dans l'ordre, où les places citées
 * dépassent. « Comment je le sais ? » ouvre la source.
 *
 * Toutes les phrases viennent de `lib/onboarding/promise.ts`, par `readProduct`
 * (pur, testé). Aucune IA, aucun crédit, aucun compte. Tout est monté dès
 * l'arrivée, puis entre à son heure : rien ne bouge, et le bouton est là tout de
 * suite pour qui a déjà compris.
 */

import { useEffect, useMemo, useRef, useState, type FC } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'

import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { HowSheet } from '@/components/shared/HowSheet'
import { applyColorCap } from '@/lib/analysis/scoreCap'
import { phCapture } from '@/lib/analytics/posthog'
import { haptic } from '@/lib/haptics'
import type { ScannedProduct } from '@/lib/onboarding/draft'
import type { ReadIngredient } from '@/lib/onboarding/productLookup'
import { otherText } from '@/lib/onboarding/other'
import { PROMISE_UNREAD } from '@/lib/onboarding/promiseVerdict'
import { AMOUNT, BANNED_ADVICE, BANNED_TITLE, HOW_LINK, type Gem, type PromiseAnswer } from '@/lib/onboarding/promise'
import { readProduct, type ProductReading } from '@/lib/onboarding/promiseVerdict'
import { buildQuickVerdict, type QuickVerdict } from '@/lib/onboarding/verdict'
import { EASE_OUT, RM, fade, fadeUp } from '@/components/onboarding/flow/motion'
import { InciStrip, ProductHead, QualityStars } from '@/components/onboarding/flow/product'
import { useIngredientRead } from '@/components/onboarding/flow/useIngredientRead'
import {
  Body,
  Gap,
  PerleBubble,
  PrimaryButton,
  RevealAt,
  StepLayout,
  TextLink,
  Title,
  fitFont,
  fitSize,
  useFit,
} from '@/components/onboarding/flow/ui'
import type { StepProps } from '@/components/onboarding/flow/types'

// Déroulé, en ms depuis l'arrivée sur l'écran. Court : tout est dit en 2,5 secondes.
const FRONT_AT = 120
const BACK_AT = 620
const UNFOLD_MS = 520
const GEM_AFTER = 750
const LIST_AFTER = 750
const ASK_AFTER = 700

/** La quantité ressort dans la phrase. La place, entre parenthèses, reste discrète et ne se coupe pas. */
const LOUD = new RegExp(`(${Object.values(AMOUNT).join('|')})`, 'i')
const PLACE = /\([^)]* sur la liste\)/

const Cited: FC<{ text: string; color: string }> = ({ text, color }) => (
  <>
    {text
      .replace(PLACE, (place) => place.replace(/ /g, '\u00a0'))
      .split(LOUD)
      .map((part, i) =>
        i % 2 === 1 ? (
          <Text key={i} style={{ color, fontFamily: fontFamilies.bold }}>
            {part}
          </Text>
        ) : (
          part
        ),
      )}
  </>
)

const LEVEL: Record<PromiseAnswer['level'], { icon: keyof typeof Ionicons.glyphMap; color: string }> = {
  oui: { icon: 'checkmark-circle', color: colors.rating.vert.DEFAULT },
  moyen: { icon: 'remove-circle', color: colors.halfDonut.orange },
  rien: { icon: 'help-circle', color: colors.inkLight },
}

/** La notice : devant, puis le dos qui se déplie dessous. */
const Leaflet: FC<{ says: string; answer: PromiseAnswer; onHow: () => void }> = ({ says, answer, onHow }) => {
  const fit = useFit()
  const open = useSharedValue(0)
  useEffect(() => {
    open.value = withDelay(BACK_AT, withTiming(1, { duration: UNFOLD_MS, easing: EASE_OUT, reduceMotion: RM }))
    const t = setTimeout(haptic.tick, BACK_AT + UNFOLD_MS * 0.7)
    return () => clearTimeout(t)
  }, [open])
  const unfold = useAnimatedStyle(() => ({
    opacity: interpolate(open.value, [0, 0.2, 1], [0, 1, 1]),
    transform: [{ perspective: 900 }, { rotateX: `${-86 * (1 - open.value)}deg` }],
  }))
  const title = fitFont(19, fit)
  const detail = fitFont(15.5, fit)
  const level = LEVEL[answer.level]
  const pad = { paddingVertical: fitSize(12, fit) }
  return (
    <View>
      <Animated.View entering={fadeUp(FRONT_AT, 10, 380)} style={[styles.front, pad]}>
        <Text style={[styles.side, { fontSize: fitFont(12, fit) }]}>DEVANT</Text>
        <Text style={[styles.says, { fontSize: fitFont(17, fit) }]}>{says}</Text>
      </Animated.View>
      <Animated.View style={[styles.back, pad, unfold]}>
        <Text style={[styles.side, styles.sideBack, { fontSize: fitFont(12, fit) }]}>DERRIÈRE</Text>
        <View style={styles.answer}>
          <Ionicons name={level.icon} size={Math.round(title * 1.4)} color={level.color} />
          <Text style={[styles.answerTitle, { fontSize: title, lineHeight: Math.round(title * 1.28) }]}>{answer.title}</Text>
        </View>
        <Text style={[styles.answerDetail, { fontSize: detail, lineHeight: Math.round(detail * 1.42), marginTop: fitSize(6, fit) }]}>
          <Cited text={answer.detail} color={colors.ink} />
        </Text>
        <Pressable onPress={onHow} hitSlop={10} accessibilityRole="button" style={[styles.how, { marginTop: fitSize(6, fit) }]}>
          <Text style={[styles.howText, { fontSize: fitFont(14, fit) }]}>{HOW_LINK}</Text>
        </Pressable>
      </Animated.View>
    </View>
  )
}

/** La phrase de Perle. Verte quand c'est une bonne nouvelle, rose quand ça surprend. */
const GemBubble: FC<{ gem: Gem; at: number }> = ({ gem, at }) => {
  const fit = useFit()
  const size = fitFont(17.5, fit)
  useEffect(() => {
    const feel = gem.mood === 'bon' ? haptic.success : gem.mood === 'surprise' ? haptic.warning : haptic.tick
    const t = setTimeout(feel, at + 260)
    return () => clearTimeout(t)
  }, [gem.mood, at])
  return (
    <RevealAt delay={at}>
      <PerleBubble size={58} highlight>
        <Text style={[styles.gem, { fontSize: size, lineHeight: Math.round(size * 1.36) }]}>
          <Cited text={gem.text} color={gem.mood === 'bon' ? colors.rating.vert.text : colors.roseDeep} />
        </Text>
      </PerleBubble>
    </RevealAt>
  )
}

/** Un ingrédient interdit : l'écran s'arrête là. Rien à vendre, un avis à demander. */
const Banned: FC<{ product: ScannedProduct; gem: Gem; onOther: () => void }> = ({ product, gem, onOther }) => {
  useEffect(() => haptic.warning(), [])
  return (
    <StepLayout key="interdit" footer={<PrimaryButton label="Vérifier un autre produit" onPress={onOther} />}>
      <ProductHead product={product} />
      <Gap h={26} />
      <Title size={28} align="left">
        {BANNED_TITLE}
      </Title>
      <Gap h={12} />
      <Body align="left" size={17} style={styles.ink}>
        {gem.text}
      </Body>
      <Gap h={12} />
      <Body align="left" size={17} style={styles.inkStrong}>
        {BANNED_ADVICE}
      </Body>
    </StepLayout>
  )
}

const Reading: FC<{
  product: ScannedProduct
  reading: ProductReading
  quality: QuickVerdict
  list: readonly ReadIngredient[]
  /** La promesse écrite avec ses mots, quand la liste ne permet pas d'y répondre. */
  unread?: string
  next: () => void
}> = ({ product, reading, quality, list, unread, next }) => {
  const [how, setHow] = useState(false)
  const { says, answer, gem } = reading
  const leaflet = says !== null && answer !== null
  const gemAt = leaflet ? BACK_AT + GEM_AFTER : 450
  const listAt = gem ? gemAt + LIST_AFTER : gemAt
  const askAt = listAt + ASK_AFTER

  return (
    <StepLayout
      key="verdict"
      animate={false}
      footerDelay={300}
      footer={<PrimaryButton label="Est-il fait pour moi ?" onPress={next} iconRight="arrow-forward" />}
    >
      <ProductHead product={product} />
      <Gap h={14} />
      {leaflet ? (
        <Leaflet
          says={says}
          answer={answer}
          onHow={() => {
            phCapture('how_opened', { where: 'onboarding' })
            setHow(true)
          }}
        />
      ) : (
        <Animated.View entering={fadeUp(FRONT_AT, 10, 380)}>
          <Title size={24} align="left">
            Voilà ce qu'il y a dedans.
          </Title>
          {unread ? (
            <Body align="left" style={styles.unread}>
              {PROMISE_UNREAD(unread)}
            </Body>
          ) : null}
        </Animated.View>
      )}
      <Gap h={16} />
      {gem ? <GemBubble gem={gem} at={gemAt} /> : null}
      <Gap h={16} />
      <Animated.View entering={fade(listAt - 100, 260)}>
        <QualityStars quality={quality} delay={listAt} />
        <InciStrip list={list} marks={[reading.gemPlace, reading.answerPlace]} delay={listAt + 80} />
      </Animated.View>
      <Gap h={14} />
      <Animated.View entering={fadeUp(askAt, 10, 420)}>
        <Ask />
      </Animated.View>
      <HowSheet visible={how} onClose={() => setHow(false)} source={reading.source} />
    </StepLayout>
  )
}

/** Ce qui amène l'écran suivant : l'accord santé arrive avec sa raison. */
const Ask: FC = () => {
  const size = fitFont(15.5, useFit())
  return (
    <Text style={[styles.ask, { fontSize: size, lineHeight: Math.round(size * 1.4) }]}>
      Ça, c'est ce qu'il y a dedans.{'\n'}
      <Text style={styles.askStrong}>Maintenant, la vraie question : est-il fait pour toi ?</Text>
    </Text>
  )
}

export const VerdictStep: FC<StepProps & { onOther: () => void }> = ({ draft, next, onOther }) => {
  const p = draft.scanned
  const { read, retry } = useIngredientRead(p)

  const found = useMemo(() => {
    if (!p || !read?.ok) return null
    const quality = buildQuickVerdict({
      productName: p.name,
      score: p.score,
      scoreLabel: p.scoreLabel,
      ingredientCount: read.count,
      matches: read.matches,
      skin: null,
      restrictions: [],
      personalized: false,
    })
    // Même note que ses étoiles : une bonne nouvelle ne tombe pas sur un « Moyen ».
    const score = p.score === null ? null : applyColorCap(p.score, quality.counts.orange, quality.counts.rouge)
    return { quality, reading: readProduct({ product: { ...p, score }, promise: draft.promise, list: read.list }) }
  }, [p, read, draft.promise])

  const told = useRef(false)
  useEffect(() => {
    if (!found || told.current) return
    told.current = true
    phCapture('verdict_shown', found.reading.measure)
  }, [found])

  if (!p) return null

  if (!read) {
    return (
      <StepLayout key="lecture" footer={<PrimaryButton label="Est-il fait pour moi ?" onPress={next} disabled />}>
        <ProductHead product={p} />
        <Gap h={34} />
        <View style={styles.loading}>
          <ActivityIndicator color={colors.rose} />
          <Body>Je lis sa liste d'ingrédients…</Body>
        </View>
      </StepLayout>
    )
  }

  if (!found) {
    return (
      <StepLayout
        key="echec"
        footer={
          <>
            <PrimaryButton label="Réessayer" onPress={retry} />
            <TextLink label="Continuer sans" onPress={next} />
          </>
        }
      >
        <ProductHead product={p} />
        <Gap h={26} />
        <PerleBubble>Je n'ai pas pu lire sa liste. La connexion a coupé.</PerleBubble>
      </StepLayout>
    )
  }

  const { reading, quality } = found
  if (reading.banned && reading.gem) return <Banned product={p} gem={reading.gem} onOther={onOther} />
  return <Reading product={p} reading={reading} quality={quality} list={read.list} unread={draft.promise === 'autre' ? otherText(draft.promiseOther) : undefined} next={next} />
}

const styles = StyleSheet.create({
  loading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  ink: { color: colors.ink },
  inkStrong: { color: colors.ink, fontFamily: fontFamilies.semiBold },

  front: {
    backgroundColor: colors.gray100,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 18,
    gap: 2,
  },
  back: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.rose,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    paddingHorizontal: 17,
    transformOrigin: 'top',
  },
  side: { fontFamily: fontFamilies.bold, letterSpacing: 2, color: colors.inkMuted },
  sideBack: { color: colors.rose, marginBottom: 4 },
  says: { fontFamily: fontFamilies.semiBold, color: colors.ink },
  unread: { marginTop: 6 },
  answer: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  answerTitle: { flex: 1, fontFamily: fontFamilies.bold, letterSpacing: -0.3, color: colors.ink },
  answerDetail: { fontFamily: fontFamilies.regular, color: colors.inkMuted },
  how: { alignSelf: 'flex-start', paddingVertical: 2 },
  howText: { fontFamily: fontFamilies.medium, color: colors.roseDeep, textDecorationLine: 'underline' },

  gem: { fontFamily: fontFamilies.semiBold, color: colors.ink },
  ask: { fontFamily: fontFamilies.regular, color: colors.inkMuted, textAlign: 'center' },
  askStrong: { fontFamily: fontFamilies.bold, color: colors.ink },
})
