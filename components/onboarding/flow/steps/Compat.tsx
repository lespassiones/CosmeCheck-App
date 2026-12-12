/**
 * « Ton score de compatibilité » : après le montage, juste avant le paywall.
 *
 * Le profil est complet (peau, soucis, objectifs, cheveux, ingrédients à
 * éviter) : on rend le produit scanné noté POUR la personne. C'est le moment
 * fort du parcours, raconté dans cet ordre :
 *   1. l'anneau se remplit et le chiffre compte, le verdict tombe ;
 *   2. « À surveiller pour toi » (12/12/2026) : ce qui fait baisser le score,
 *      juste sous le verdict, pour que le chiffre s'explique d'un coup d'œil
 *      et que le besoin se sente au moment où l'attention est la plus forte ;
 *   3. « Ce qui va bien » : l'écran reste juste, pas alarmiste (une app qui ne
 *      dit que du mal ne serait pas crue) ;
 *   4. la promesse : je te trouve mieux (ou, dès 70 %, je vérifie le reste).
 * Chaque ligne cite un fait vérifié dans la liste du produit.
 *
 * Tout est monté dès l'arrivée (place réservée), puis entre à son heure : rien
 * ne bouge pendant les entrées. Le score part dans le brouillon
 * (`compatSummary`) pour le paywall.
 *
 * Calcul : `buildOnboardingCompat` (pur, testé), même moteur que l'app.
 */

import { useEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import Animated, { Easing, useAnimatedProps, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import Svg, { Circle } from 'react-native-svg'

import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { useCountUp } from '@/components/design/motion'
import { haptic } from '@/lib/haptics'
import { buildOnboardingCompat, type OnboardingCompat } from '@/lib/onboarding/compat'
import { SKIN_TYPE_SHORT } from '@/lib/onboarding/content'
import { matchIngredients } from '@/lib/onboarding/productLookup'
import { prefetchGoalsCoverage } from '@/lib/onboarding/goalsCoverageFetch'
import type { MatchedIngredient } from '@/lib/onboarding/verdict'
import type { ScannedProduct } from '@/lib/onboarding/draft'
import { RM, fade, fadeUp, softScaleIn } from '@/components/onboarding/flow/motion'
import {
  Eyebrow,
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

const TONE: Record<OnboardingCompat['tone'], { fg: string; bg: string }> = {
  vert: { fg: colors.rating.vert.DEFAULT, bg: colors.rating.vert.bg },
  jaune: { fg: colors.rating.jaune.DEFAULT, bg: colors.rating.jaune.bg },
  orange: { fg: colors.rating.orange.DEFAULT, bg: colors.rating.orange.bg },
  rouge: { fg: colors.rating.rouge.DEFAULT, bg: colors.rating.rouge.bg },
}

/** À surveiller : orange doux (pas de rouge partout) ; bons points : le vert unique. */
const KIND = {
  bad: { icon: 'alert' as const, fg: colors.rating.orange.DEFAULT, bg: colors.rating.orange.bg, title: colors.rating.orange.text },
  good: { icon: 'checkmark' as const, fg: colors.rating.vert.DEFAULT, bg: colors.rating.vert.bg, title: colors.rating.vert.text },
}
type PointKind = keyof typeof KIND

// Déroulé, en ms depuis l'arrivée sur l'écran.
const HERO_AT = 350
const RING_AT = 650
const FILL_MS = 1600
const RING_DONE = RING_AT + FILL_MS
const LIST_AT = RING_DONE + 400
/** Après le titre d'une liste, avant sa première ligne. */
const HEAD_LEAD = 120
/** Chaque point à surveiller a le temps d'être lu. */
const BAD_STEP = 260
const GOOD_STEP = 160
const SECTION_PAUSE = 250

function timeline(bad: number, good: number) {
  const badAt = LIST_AT
  const badEnd = bad > 0 ? badAt + HEAD_LEAD + bad * BAD_STEP : badAt
  const goodAt = bad > 0 ? badEnd + SECTION_PAUSE : LIST_AT
  const end = good > 0 ? goodAt + HEAD_LEAD + good * GOOD_STEP : bad > 0 ? badEnd : RING_DONE
  return { badAt, goodAt, closingAt: end + 300 }
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle)

/** Anneau qui se remplit de 0 au score pendant que le chiffre compte. */
const ScoreRing: FC<{ score: number; label: string; tone: OnboardingCompat['tone']; heavy: boolean }> = ({
  score,
  label,
  tone,
  heavy,
}) => {
  const fit = useFit()
  const size = fitSize(124, fit)
  const stroke = Math.max(9, fitSize(11, fit))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const progress = useSharedValue(0)
  const shown = useCountUp(score, score, FILL_MS, RING_AT)
  useEffect(() => {
    progress.value = withDelay(
      RING_AT,
      withTiming(score / 100, { duration: FILL_MS, easing: Easing.out(Easing.cubic), reduceMotion: RM }),
    )
    // Le chiffre tombe : un coup sourd s'il y a des choses à surveiller, une réussite sinon.
    const t = setTimeout(heavy ? haptic.thud : haptic.success, RING_DONE)
    return () => clearTimeout(t)
  }, [progress, score, heavy])
  const arc = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - progress.value) }))
  const num = fitFont(40, fit)
  return (
    <Animated.View
      entering={softScaleIn(RING_AT - 150, 0.92, 420)}
      style={[styles.ring, { width: size, height: size }]}
      accessible
      accessibilityLabel={`Score de compatibilité : ${score} sur 100, ${label}`}
    >
      <Svg width={size} height={size} style={styles.ringSvg}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.gray200} strokeWidth={stroke} fill="none" />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={TONE[tone].fg}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={[c, c]}
          animatedProps={arc}
        />
      </Svg>
      <Text style={[styles.ringNum, { fontSize: num, lineHeight: Math.round(num * 1.12) }]}>
        {shown}
        <Text style={[styles.ringPct, { fontSize: Math.round(num * 0.42) }]}> %</Text>
      </Text>
    </Animated.View>
  )
}

/** La carte du verdict : l'anneau, le produit, le palier, et pour qui il est calculé. */
const ScoreCard: FC<{ compat: OnboardingCompat; product: ScannedProduct; forWho: string }> = ({
  compat,
  product,
  forWho,
}) => {
  const fit = useFit()
  const tone = TONE[compat.tone]
  const name = fitFont(16, fit)
  return (
    <Animated.View
      entering={fadeUp(HERO_AT, 12, 440)}
      style={[styles.card, { padding: fitSize(16, fit), gap: fitSize(14, fit) }]}
    >
      <ScoreRing score={compat.score} label={compat.label} tone={compat.tone} heavy={compat.badPoints.length > 0} />
      <View style={styles.cardSide}>
        {product.brand ? (
          <Text style={[styles.brand, { fontSize: fitFont(11.5, fit) }]} numberOfLines={1}>
            {product.brand}
          </Text>
        ) : null}
        <Text style={[styles.productName, { fontSize: name, lineHeight: Math.round(name * 1.25) }]} numberOfLines={2}>
          {product.name}
        </Text>
        <Animated.View entering={fade(RING_DONE - 100, 400)} style={[styles.verdict, { marginTop: fitSize(10, fit) }]}>
          {/* « Totalement compatible » sur un iPhone SE : le texte se réduit plutôt que de casser la pastille. */}
          <View style={[styles.labelChip, { backgroundColor: tone.bg }]}>
            <Text
              style={[styles.labelText, { color: tone.fg, fontSize: fitFont(13.5, fit) }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {compat.label}
            </Text>
          </View>
          <Text style={[styles.forWho, { fontSize: fitFont(12.5, fit) }]} numberOfLines={2}>
            {forWho}
          </Text>
        </Animated.View>
      </View>
    </Animated.View>
  )
}

const SectionHead: FC<{ kind: PointKind; delay: number; children: string }> = ({ kind, delay, children }) => (
  <Animated.View entering={fade(delay, 350)}>
    <Eyebrow align="left" color={KIND[kind].title}>
      {children}
    </Eyebrow>
  </Animated.View>
)

const PointRow: FC<{ text: string; kind: PointKind; delay: number; onShown?: () => void }> = ({
  text,
  kind,
  delay,
  onShown,
}) => {
  const fit = useFit()
  const size = fitFont(15, fit)
  const line = Math.round(size * 1.34)
  const dot = Math.max(18, fitSize(22, fit))
  const k = KIND[kind]
  useEffect(() => {
    if (!onShown) return
    const t = setTimeout(onShown, delay + 150)
    return () => clearTimeout(t)
  }, [onShown, delay])
  return (
    <Animated.View entering={fadeUp(delay, 10, 400)} style={[styles.point, { paddingVertical: fitSize(6, fit) }]}>
      <View
        style={[
          styles.pointDot,
          { width: dot, height: dot, borderRadius: dot / 2, backgroundColor: k.bg, marginTop: Math.max(0, (line - dot) / 2) },
        ]}
      >
        <Ionicons name={k.icon} size={Math.round(dot * 0.64)} color={k.fg} />
      </View>
      <Text style={[styles.pointText, { fontSize: size, lineHeight: line }]}>{text}</Text>
    </Animated.View>
  )
}

const Closing: FC<{ children: ReactNode }> = ({ children }) => {
  const size = fitFont(15, useFit())
  return <Text style={[styles.closing, { fontSize: size, lineHeight: Math.round(size * 1.45) }]}>{children}</Text>
}

export const CompatStep: FC<StepProps> = ({ draft, next, update, firstName }) => {
  const p = draft.scanned
  const [read, setRead] = useState<{ matches: MatchedIngredient[]; count: number; ok: boolean } | null>(null)

  // L'écran suivant (couverture des objectifs) se prépare pendant celui-ci.
  useEffect(() => {
    if (p && (draft.consent?.granted === true)) prefetchGoalsCoverage(draft)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!p) return
    let alive = true
    void (async () => {
      // Déjà lue au verdict : réponse immédiate (cache), sinon une relance.
      let r = await matchIngredients(p.ingredientsText)
      if (!r.ok) r = await matchIngredients(p.ingredientsText)
      if (alive) setRead(r)
    })()
    return () => {
      alive = false
    }
  }, [p])

  const compat = useMemo(() => {
    if (!p || !read) return null
    // Liste illisible : on ne cite rien, le score est celui de la formule seule.
    const usable = read.ok
    return buildOnboardingCompat({
      productName: p.name,
      score: p.score,
      scoreLabel: p.scoreLabel,
      ingredientCount: read.count,
      matches: usable ? read.matches : [],
      skin: draft.skinTest ?? null,
      restrictions: draft.restrictions,
      avoidIngredients: draft.restrictionIngredients,
      sensitive: draft.skinSensitive,
      goals: draft.goals,
      personalized: usable && draft.consent?.granted === true,
    })
  }, [p, read, draft.skinTest, draft.restrictions, draft.restrictionIngredients, draft.skinSensitive, draft.goals, draft.consent?.granted])

  // Le paywall reprend ce score : écrit une fois, dès qu'il est calculé.
  const saved = useRef(false)
  useEffect(() => {
    if (!compat || saved.current) return
    saved.current = true
    update({ compatSummary: { score: compat.score, label: compat.label, watch: compat.badPoints.length } })
  }, [compat, update])

  if (!p) return null

  if (!compat) {
    return (
      <StepLayout key="lecture" footer={<PrimaryButton label="Continuer" onPress={next} disabled />}>
        <Gap h={16} />
        <PerleBubble>Je calcule ton score de compatibilité…</PerleBubble>
        <Gap h={40} />
        <ActivityIndicator color={colors.rose} size="large" />
      </StepLayout>
    )
  }

  const who = firstName ? `, ${firstName}` : ''
  const bad = compat.badPoints
  const good = compat.goodPoints
  const { badAt, goodAt, closingAt } = timeline(bad.length, good.length)
  const skin = draft.skinTest && draft.skinTest !== 'inconnu' ? SKIN_TYPE_SHORT[draft.skinTest] : null
  const forWho = !compat.personal
    ? 'Sur sa composition seule'
    : skin
      ? `Pour ta peau ${skin}${draft.skinSensitive && draft.skinTest !== 'sensible' ? ' et sensible' : ''}`
      : 'Pour ton profil'

  return (
    <StepLayout
      key="score"
      animate={false}
      footerDelay={closingAt + 500}
      footer={<PrimaryButton label="Continuer" onPress={next} />}
    >
      <Gap h={12} />
      <RevealAt delay={0}>
        <PerleBubble>
          {compat.personal
            ? `Voilà le plus important${who} : ton score de compatibilité.`
            : `Voilà le score de sa composition${who}.`}
        </PerleBubble>
      </RevealAt>
      <Gap h={18} />
      <ScoreCard compat={compat} product={p} forWho={forWho} />
      {bad.length > 0 ? (
        <>
          <Gap h={22} />
          <SectionHead kind="bad" delay={badAt}>
            {compat.personal ? 'À SURVEILLER POUR TOI' : 'À SURVEILLER'}
          </SectionHead>
          {bad.map((t, i) => (
            <PointRow
              key={t}
              text={t}
              kind="bad"
              delay={badAt + HEAD_LEAD + i * BAD_STEP}
              onShown={i === 0 ? haptic.warning : undefined}
            />
          ))}
        </>
      ) : null}
      {good.length > 0 ? (
        <>
          <Gap h={bad.length > 0 ? 14 : 22} />
          <SectionHead kind="good" delay={goodAt}>
            {compat.personal ? 'CE QUI VA BIEN POUR TOI' : 'CE QUI VA BIEN'}
          </SectionHead>
          {good.map((t, i) => (
            <PointRow key={t} text={t} kind="good" delay={goodAt + HEAD_LEAD + i * GOOD_STEP} />
          ))}
        </>
      ) : null}
      <Gap h={20} />
      <Animated.View entering={fadeUp(closingAt, 10, 480)}>
        <Closing>
          {compat.personal ? (
            bad.length > 0 ? (
              // Court : la carte dit déjà pour qui le score est calculé, la promesse finit l'écran.
              <>
                Ce score n'existe que pour toi.{'\n'}
                {/* Bonne note : « mieux » sonnerait faux, la promesse passe au reste de la routine. */}
                <Text style={styles.promise}>
                  {compat.score >= 70
                    ? 'Et je vérifie le reste de ta routine.'
                    : 'Et je te trouve mieux pour ta peau.'}
                </Text>
              </>
            ) : (
              <>
                Ce score n'existe que pour toi : il dépend de ta peau, de tes objectifs et de ce que tu évites. C'est ça,{' '}
                <Text style={styles.brandWord}>CosmeCheck</Text>.
              </>
            )
          ) : bad.length > 0 ? (
            <>
              Avec ton profil, <Text style={styles.brandWord}>CosmeCheck</Text> calcule ce score pour ta peau à toi.{'\n'}
              <Text style={styles.promise}>Et je te trouve des produits mieux notés.</Text>
            </>
          ) : (
            <>
              Avec ton profil, <Text style={styles.brandWord}>CosmeCheck</Text> calcule ce score pour ta peau à toi.
            </>
          )}
        </Closing>
      </Animated.View>
    </StepLayout>
  )
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.ink,
    shadowOpacity: 0.06,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  cardSide: { flex: 1, alignItems: 'flex-start' },
  brand: {
    fontFamily: fontFamilies.semiBold,
    color: colors.inkMuted,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  productName: { fontFamily: fontFamilies.semiBold, color: colors.ink },
  verdict: { alignSelf: 'stretch', alignItems: 'flex-start', gap: 6 },
  ring: { alignItems: 'center', justifyContent: 'center' },
  ringSvg: { position: 'absolute', transform: [{ rotate: '-90deg' }] },
  ringNum: { fontFamily: fontFamilies.bold, color: colors.ink, letterSpacing: -1.5, fontVariant: ['tabular-nums'] },
  ringPct: { fontFamily: fontFamilies.semiBold, color: colors.inkMuted, letterSpacing: 0 },
  labelChip: { maxWidth: '100%', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  labelText: { fontFamily: fontFamilies.bold },
  forWho: { fontFamily: fontFamilies.medium, color: colors.inkMuted },
  point: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  pointDot: { alignItems: 'center', justifyContent: 'center' },
  pointText: { flex: 1, fontFamily: fontFamilies.medium, color: colors.ink },
  closing: { fontFamily: fontFamilies.regular, color: colors.inkMuted, textAlign: 'center' },
  promise: { fontFamily: fontFamilies.bold, color: colors.rose },
  brandWord: { fontFamily: fontFamilies.bold, color: colors.rose },
})
