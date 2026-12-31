/**
 * « Tu t'engages avec moi ? » : dernier écran du parcours, juste avant l'offre
 * (12/12/2026).
 *
 * Un petit contrat entre la personne et Perle : la phrase d'engagement, ce à
 * quoi elle s'engage (repris de SES réponses, `commitLines`), sa signature, et
 * un bouton à garder appuyé. Pendant l'appui, tout se remplit ensemble : le
 * bouton, les cases du contrat une à une, la signature qui s'écrit, avec de
 * légères vibrations. Lâcher trop tôt défait tout en douceur. Au bout :
 * vibration de réussite, tampon « Signé », « C'est noté ! », puis la suite.
 *
 * Sous le contrat (invité seulement) : signer n'est pas acheter, l'appli
 * s'utilise en gratuit. L'offre arrive à l'écran suivant, rien n'est caché.
 *
 * Accessibilité : un lecteur d'écran ne peut pas garder appuyé, l'action
 * « activer » engage directement. « Réduire les animations » : entrées, halo
 * et tampon sans mouvement ; le remplissage du bouton reste, c'est la mesure
 * de l'appui (sans lui, un simple toucher engagerait).
 *
 * Mouvement : durées seulement, aucun ressort ni rebond (règle du parcours).
 * Rien ne change de place après l'arrivée : cases, signature et tampon ont leur
 * place dès le départ (voir StepLayout, piège Reanimated 4 sur Android).
 */

import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react'
import {
  AccessibilityInfo,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Caveat_700Bold, useFonts } from '@expo-google-fonts/caveat'
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Line } from 'react-native-svg'

import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { haptic } from '@/lib/haptics'
import { periodLabel, useCreditTiers } from '@/hooks/useCreditTiers'
import { COMMIT_HOLD_MS, COMMIT_TITLE, commitLines, commitNotice, wastedEuros } from '@/lib/onboarding/qualify'
import { EASE_OUT, RM, fade, fadeSide, fadeUp, softScaleIn } from '@/components/onboarding/flow/motion'
import { Sparkle } from '@/components/onboarding/flow/icons'
import {
  Eyebrow,
  Gap,
  PerleBubble,
  RevealAt,
  StepLayout,
  Title,
  fitFont,
  fitSize,
  useFit,
} from '@/components/onboarding/flow/ui'
import type { StepProps } from '@/components/onboarding/flow/types'

// Déroulé, en ms depuis l'arrivée sur l'écran.
const CARD_AT = 420
/** Les lignes partent quand la carte a fini de se poser (rien ne bouge sous elles). */
const LINES_AT = CARD_AT + 540
const LINE_STEP = 190
/** Le bouton invite à l'appui (halo) un peu après être apparu. */
const INVITE_AFTER = 600

/** Vibrations légères pendant l'appui : une tous les huitièmes. */
const TICKS = 8
/** Le temps de voir « C'est noté ! » et le tampon, puis la suite. */
const NEXT_AFTER_MS = 650
/** Durée du conseil « Garde le doigt appuyé » après un appui trop court. */
const HINT_MS = 1800

const BUTTON_H = 60
const RADIUS = BUTTON_H / 2

// Couleurs lues dans les worklets : des chaînes, pas tout l'objet `colors`.
const ROW_INK_OFF: string = colors.inkMuted
const ROW_INK_ON: string = colors.ink

/** Mots mis en rose dans le titre, s'ils y sont. */
const TITLE_ACCENT = "à l'aveugle"

const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
]

function todayLabel(d = new Date()): string {
  const day = d.getDate() === 1 ? '1er' : String(d.getDate())
  return `${day} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

/** Vibration pendant l'appui : plus franche quand une case se coche. */
function feel(rowChecked: boolean): void {
  if (rowChecked) haptic.select()
  else haptic.selection()
}

// ── Le contrat ───────────────────────────────────────────────────────────

const DashedRule: FC = () => (
  <Svg width="100%" height={2} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Line
      x1="0"
      y1="1"
      x2="100%"
      y2="1"
      stroke={colors.gray300}
      strokeWidth={1.5}
      strokeDasharray="5 6"
      strokeLinecap="round"
    />
  </Svg>
)

/** Une ligne du contrat : sa case se coche quand l'appui atteint `at` (0 à 1). */
const CommitRow: FC<{ text: string; at: number; delay: number; progress: SharedValue<number> }> = ({
  text,
  at,
  delay,
  progress,
}) => {
  const fit = useFit()
  const box = fitSize(24, fit)
  const size = fitFont(15.5, fit)
  const tick = useSharedValue(0)
  useAnimatedReaction(
    () => progress.value >= at,
    (now, before) => {
      if (now === before) return
      tick.value = withTiming(now ? 1 : 0, { duration: now ? 220 : 160, easing: EASE_OUT, reduceMotion: RM })
    },
    [at],
  )
  const check = useAnimatedStyle(() => ({
    opacity: tick.value,
    transform: [{ scale: 0.6 + 0.4 * tick.value }],
  }))
  const ink = useAnimatedStyle(() => ({
    color: interpolateColor(tick.value, [0, 1], [ROW_INK_OFF, ROW_INK_ON]),
  }))
  return (
    <Animated.View
      entering={fadeSide('left', delay, 420)}
      style={[styles.row, { paddingVertical: fitSize(7, fit), gap: fitSize(12, fit) }]}
      accessible
      accessibilityLabel={text}
    >
      <View style={[styles.box, { width: box, height: box, borderRadius: box / 2 }]}>
        <Animated.View style={[styles.boxOn, { borderRadius: box / 2 + 1.5 }, check]}>
          <Ionicons name="checkmark" size={Math.round(box * 0.62)} color={colors.surface} />
        </Animated.View>
      </View>
      <Animated.Text style={[styles.rowText, { fontSize: size, lineHeight: Math.round(size * 1.35) }, ink]}>
        {text}
      </Animated.Text>
    </Animated.View>
  )
}

/**
 * La signature s'écrit de gauche à droite au rythme de l'appui. Un cache qui
 * glisse, en transformations seulement : la mise en page ne bouge jamais.
 */
const Signature: FC<{ name: string; progress: SharedValue<number>; done: boolean; delay: number }> = ({
  name,
  progress,
  done,
  delay,
}) => {
  const fit = useFit()
  const [fontsLoaded] = useFonts({ Caveat_700Bold })
  const [w, setW] = useState(0)
  const date = useMemo(() => todayLabel(), [])
  const nameSize = fitFont(34, fit)
  const clip = useAnimatedStyle(() => ({
    opacity: w > 0 ? 1 : 0,
    transform: [{ translateX: (progress.value - 1) * w }],
  }))
  const inner = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - progress.value) * w }] }))
  const onLayout = useCallback((e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width), [])
  return (
    <Animated.View
      entering={fade(delay, 420)}
      style={{ marginTop: fitSize(6, fit) }}
      accessible
      accessibilityLabel={done ? `Signé par ${name}, le ${date}` : `Ta signature, le ${date}`}
    >
      <View style={[styles.signArea, { height: fitSize(52, fit) }]}>
        <Animated.View style={[styles.signClip, clip]}>
          <Animated.View style={[styles.signInner, inner]} onLayout={onLayout}>
            <Text
              style={[
                styles.signName,
                fontsLoaded ? styles.signHand : styles.signFallback,
                { fontSize: nameSize },
              ]}
              numberOfLines={1}
            >
              {name}
            </Text>
          </Animated.View>
        </Animated.View>
        {done ? (
          // Le tampon se pose : il arrive un peu plus grand et se plaque, sans rebond.
          <Animated.View entering={softScaleIn(80, 1.35, 300)} style={styles.stampHost}>
            <View style={styles.stamp}>
              <Ionicons name="checkmark-circle" size={14} color={colors.rose} />
              <Text style={styles.stampText}>SIGNÉ</Text>
            </View>
          </Animated.View>
        ) : null}
      </View>
      <View style={styles.signLine} />
      <View style={styles.signMeta}>
        <Text style={styles.signLabel}>Ta signature</Text>
        <Text style={styles.signLabel}>{`le ${date}`}</Text>
      </View>
    </Animated.View>
  )
}

const ContractCard: FC<{
  lines: readonly string[]
  thresholds: readonly number[]
  progress: SharedValue<number>
  done: boolean
  name: string
  signAt: number
}> = ({ lines, thresholds, progress, done, name, signAt }) => {
  const fit = useFit()
  const cut = COMMIT_TITLE.indexOf(TITLE_ACCENT)
  return (
    <Animated.View
      entering={fadeUp(CARD_AT, 14, 500)}
      style={[
        styles.card,
        { paddingHorizontal: fitSize(20, fit), paddingTop: fitSize(18, fit), paddingBottom: fitSize(14, fit) },
      ]}
    >
      {done ? <Animated.View entering={fade(0, 280)} pointerEvents="none" style={styles.cardGlow} /> : null}
      <View style={styles.cardHead}>
        <Eyebrow align="left">Mon engagement</Eyebrow>
        <Sparkle size={fitSize(18, fit)} color={colors.rose} />
      </View>
      <Title align="left" size={26}>
        {cut >= 0 ? (
          <>
            {COMMIT_TITLE.slice(0, cut)}
            <Text style={styles.titleAccent}>{TITLE_ACCENT}</Text>
            {COMMIT_TITLE.slice(cut + TITLE_ACCENT.length)}
          </>
        ) : (
          COMMIT_TITLE
        )}
      </Title>
      <View style={{ marginTop: fitSize(14, fit), marginBottom: fitSize(6, fit) }}>
        <DashedRule />
      </View>
      {lines.map((l, i) => (
        <CommitRow key={l} text={l} at={thresholds[i] ?? 1} delay={LINES_AT + i * LINE_STEP} progress={progress} />
      ))}
      <Signature name={name} progress={progress} done={done} delay={signAt} />
    </Animated.View>
  )
}

/** Signer n'est pas acheter : la première phrase en gras, le reste en clair. */
const FreeNotice: FC<{ delay: number }> = ({ delay }) => {
  const fit = useFit()
  const size = fitFont(13.5, fit)
  const { data: tiers } = useCreditTiers()
  // Figé à l'arrivée : la hauteur est mesurée une seule fois (voir StepLayout), une
  // ligne de plus quand les réglages arrivent passait sous le bouton (petit écran).
  const [free] = useState(() => tiers?.free ?? null)
  const { lead, rest } = commitNotice(free ? { amount: free.amount, per: periodLabel(free.period) } : null)
  return (
    <Animated.View
      entering={fadeUp(delay, 10, 420)}
      style={[styles.notice, { paddingVertical: fitSize(12, fit), paddingHorizontal: fitSize(14, fit) }]}
    >
      <Ionicons name="information-circle-outline" size={fitSize(20, fit)} color={colors.inkMuted} />
      <Text style={[styles.noticeText, { fontSize: size, lineHeight: Math.round(size * 1.42) }]}>
        <Text style={styles.noticeLead}>{lead}</Text> {rest}
      </Text>
    </Animated.View>
  )
}

// ── Le bouton à garder appuyé ────────────────────────────────────────────

const HoldLabel: FC<{ icon: keyof typeof Ionicons.glyphMap; text: string; color: string; iconColor: string }> = ({
  icon,
  text,
  color,
  iconColor,
}) => (
  <View style={styles.labelRow}>
    <Ionicons name={icon} size={22} color={iconColor} />
    <Text style={[styles.label, { color }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
      {text}
    </Text>
  </View>
)

/**
 * Le remplissage glisse dans le bouton (transformations seulement) et porte sa
 * propre étiquette blanche, contre-glissée : le texte reste immobile et passe
 * d'encre à blanc à mesure que le rose avance.
 */
const HoldButton: FC<{
  progress: SharedValue<number>
  thresholds: readonly number[]
  done: boolean
  onCommit: () => void
  inviteAt: number
}> = ({ progress, thresholds, done, onCommit, inviteAt }) => {
  const reduced = useReducedMotion()
  const [width, setWidth] = useState(0)
  const [holding, setHolding] = useState(false)
  const [hint, setHint] = useState(false)
  const pressed = useSharedValue(0)
  const scale = useSharedValue(1)
  const halo = useSharedValue(0)
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const doneRef = useRef(done)
  doneRef.current = done
  // Posé dès que l'engagement part, AVANT le rendu suivant : un doigt levé dans
  // la même image que la fin du remplissage ne doit pas tout défaire.
  const lockedRef = useRef(false)
  const commitRef = useRef(onCommit)
  commitRef.current = onCommit

  const clearHint = () => {
    if (hintTimer.current) clearTimeout(hintTimer.current)
    hintTimer.current = null
  }

  /** Halo qui respire autour du bouton tant que personne n'appuie. */
  const invite = useCallback(
    (delay: number) => {
      if (reduced) return
      cancelAnimation(halo)
      halo.value = 0
      halo.value = withDelay(
        delay,
        withRepeat(withDelay(900, withTiming(1, { duration: 1500, easing: EASE_OUT, reduceMotion: RM })), -1, false),
      )
    },
    [halo, reduced],
  )

  useEffect(() => {
    invite(inviteAt)
    return () => {
      cancelAnimation(halo)
      cancelAnimation(scale)
      if (hintTimer.current) clearTimeout(hintTimer.current)
    }
    // Une seule fois, à l'arrivée.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Engagé : le halo part une dernière fois, comme une onde.
  useEffect(() => {
    if (!done) return
    clearHint()
    pressed.value = 0
    cancelAnimation(halo)
    scale.value = withTiming(1, { duration: 160, easing: EASE_OUT, reduceMotion: RM })
    // Fini avant le passage au compte (NEXT_AFTER_MS) : rien n'anime un écran qui part.
    if (!reduced) {
      halo.value = 0
      halo.value = withTiming(1, { duration: 600, easing: EASE_OUT, reduceMotion: RM })
    }
  }, [done, halo, pressed, reduced, scale])

  // Vibrations pendant l'appui : petites et régulières, plus franches quand une
  // case se coche. Rien quand ça se défait, rien au bout (la réussite vibre).
  useAnimatedReaction(
    () => {
      const p = progress.value
      let rows = 0
      for (let i = 0; i < thresholds.length; i++) if (p >= thresholds[i]) rows += 1
      return rows * 100 + Math.min(TICKS - 1, Math.floor(p * TICKS))
    },
    (cur, prev) => {
      if (prev === null || cur <= prev || pressed.value !== 1) return
      runOnJS(feel)(Math.floor(cur / 100) > Math.floor(prev / 100))
    },
    [thresholds],
  )

  const lockAndCommit = () => {
    lockedRef.current = true
    pressed.value = 0
    commitRef.current()
  }
  const filled = () => lockAndCommit()

  const onPressIn = () => {
    if (lockedRef.current || doneRef.current) return
    clearHint()
    setHint(false)
    setHolding(true)
    pressed.value = 1
    cancelAnimation(halo)
    halo.value = 0
    haptic.tick()
    scale.value = withTiming(0.98, { duration: 140, easing: EASE_OUT, reduceMotion: RM })
    // Reprend où il en est (appui relancé pendant que ça se défait).
    const from = Math.min(1, Math.max(0, progress.value))
    progress.value = withTiming(
      1,
      // Jamais coupé par « réduire les animations » : c'est la durée de l'appui.
      { duration: COMMIT_HOLD_MS * (1 - from), easing: Easing.linear, reduceMotion: ReduceMotion.Never },
      (finished) => {
        'worklet'
        if (finished) runOnJS(filled)()
      },
    )
  }

  const onPressOut = () => {
    pressed.value = 0
    if (lockedRef.current || doneRef.current) return
    setHolding(false)
    scale.value = withTiming(1, { duration: 180, easing: EASE_OUT, reduceMotion: RM })
    if (progress.value >= 1) return // la réussite est en route
    progress.value = withTiming(0, {
      duration: Math.max(200, 450 * progress.value),
      easing: EASE_OUT,
      reduceMotion: RM,
    })
    setHint(true)
    hintTimer.current = setTimeout(() => setHint(false), HINT_MS)
    invite(1400)
  }

  const onAccessibilityAction = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === 'activate') lockAndCommit()
  }

  const fillOuter = useAnimatedStyle(() => ({
    opacity: width > 0 ? 1 : 0,
    transform: [{ translateX: (progress.value - 1) * width }],
  }))
  const fillInner = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - progress.value) * width }] }))
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))
  const haloStyle = useAnimatedStyle(() => ({
    opacity: interpolate(halo.value, [0, 0.12, 1], [0, 0.3, 0]),
    transform: [{ scaleX: 1 + 0.05 * halo.value }, { scaleY: 1 + 0.4 * halo.value }],
  }))

  const text = holding ? "Je m'engage…" : hint ? 'Garde le doigt appuyé' : "Maintiens pour t'engager"

  return (
    <View style={styles.holdWrap}>
      <Animated.View pointerEvents="none" style={[styles.halo, haloStyle]} />
      <Pressable
        haptic="none"
        pressScale={false}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        disabled={done}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={done ? "C'est noté" : "Je m'engage"}
        accessibilityHint="Garde le doigt appuyé une seconde pour t'engager. Avec un lecteur d'écran, touche deux fois."
        accessibilityState={{ disabled: done }}
        accessibilityActions={[{ name: 'activate', label: "M'engager" }]}
        onAccessibilityAction={onAccessibilityAction}
      >
        <Animated.View style={[styles.holdShadow, pressStyle]}>
          <View style={styles.holdClip}>
            <View style={styles.layer} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
              <HoldLabel icon="finger-print" text={text} color={colors.ink} iconColor={colors.rose} />
            </View>
            <Animated.View style={[styles.fill, fillOuter]}>
              <Animated.View style={[styles.layer, fillInner]}>
                {done ? (
                  <Animated.View key="done" entering={softScaleIn(0, 0.8, 280)}>
                    <HoldLabel icon="checkmark-circle" text="C'est noté !" color={colors.surface} iconColor={colors.surface} />
                  </Animated.View>
                ) : (
                  <HoldLabel icon="finger-print" text={text} color={colors.surface} iconColor={colors.surface} />
                )}
              </Animated.View>
            </Animated.View>
          </View>
        </Animated.View>
      </Pressable>
    </View>
  )
}

// ── L'écran ──────────────────────────────────────────────────────────────

export const CommitStep: FC<StepProps> = ({ draft, update, next, mode, firstName }) => {
  const lines = useMemo(
    () =>
      commitLines({
        pains: draft.pains,
        wasted: wastedEuros(draft.abandoned, draft.productPrice),
        concerns: draft.concerns.length,
      }),
    [draft.pains, draft.abandoned, draft.productPrice, draft.concerns.length],
  )
  // Chaque case se coche à son tour pendant l'appui, réparties sur sa durée.
  const thresholds = useMemo(() => lines.map((_, i) => (i + 1) / (lines.length + 1)), [lines])
  const progress = useSharedValue(0)
  const [done, setDone] = useState(false)

  const updateRef = useRef(update)
  updateRef.current = update
  const nextRef = useRef(next)
  nextRef.current = next
  const committed = useRef(false)
  const nextTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (nextTimer.current) clearTimeout(nextTimer.current)
      cancelAnimation(progress)
    },
    [progress],
  )

  const commit = useCallback(() => {
    if (committed.current) return
    committed.current = true
    // Déjà plein après un appui ; rempli en un instant après l'action d'accessibilité.
    progress.value = withTiming(1, { duration: 280, easing: EASE_OUT, reduceMotion: ReduceMotion.Never })
    setDone(true)
    haptic.success()
    AccessibilityInfo.announceForAccessibility("C'est noté !")
    updateRef.current({ committed: true })
    nextTimer.current = setTimeout(() => nextRef.current(), NEXT_AFTER_MS)
  }, [progress])

  const showNotice = mode === 'guest'
  const signAt = LINES_AT + lines.length * LINE_STEP + 80
  const noticeAt = signAt + 260
  const footerAt = (showNotice ? noticeAt : signAt) + 320
  const who = firstName ? `, ${firstName}` : ''
  const signName = firstName.trim() || 'Moi'

  return (
    <StepLayout
      animate={false}
      footerDelay={footerAt}
      footer={
        <HoldButton
          progress={progress}
          thresholds={thresholds}
          done={done}
          onCommit={commit}
          inviteAt={footerAt + INVITE_AFTER}
        />
      }
    >
      <Gap h={14} />
      <RevealAt delay={0}>
        <PerleBubble>{`Dernière étape${who}. Tu t'engages avec moi ?`}</PerleBubble>
      </RevealAt>
      <Gap h={20} />
      <ContractCard
        lines={lines}
        thresholds={thresholds}
        progress={progress}
        done={done}
        name={signName}
        signAt={signAt}
      />
      {showNotice ? (
        <>
          <Gap h={14} />
          <FreeNotice delay={noticeAt} />
        </>
      ) : null}
    </StepLayout>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.gray900,
    shadowOpacity: 0.07,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  cardGlow: {
    position: 'absolute',
    top: -1,
    left: -1,
    right: -1,
    bottom: -1,
    borderRadius: 25,
    borderWidth: 2,
    borderColor: colors.rose,
  },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  titleAccent: { color: colors.rose },

  row: { flexDirection: 'row', alignItems: 'center' },
  box: {
    borderWidth: 1.5,
    borderColor: colors.gray300,
    backgroundColor: colors.surface,
  },
  // Déborde de la bordure : la case cochée est un disque plein, sans liseré gris.
  boxOn: {
    position: 'absolute',
    top: -1.5,
    left: -1.5,
    right: -1.5,
    bottom: -1.5,
    backgroundColor: colors.rose,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, fontFamily: fontFamilies.medium },

  signArea: { justifyContent: 'flex-end' },
  signClip: { alignSelf: 'flex-start', overflow: 'hidden' },
  signInner: { paddingHorizontal: 6 },
  signName: { color: colors.rose },
  signHand: { fontFamily: 'Caveat_700Bold' },
  signFallback: { fontFamily: fontFamilies.semiBold, fontStyle: 'italic' },
  signLine: { height: 1, backgroundColor: colors.gray300 },
  signMeta: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  signLabel: { fontFamily: fontFamilies.regular, fontSize: 12, color: colors.inkLight },
  stampHost: { position: 'absolute', right: 0, bottom: 8 },
  stamp: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 2,
    borderColor: colors.rose,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: colors.surface,
    transform: [{ rotate: '-8deg' }],
  },
  stampText: { fontFamily: fontFamilies.bold, fontSize: 11, letterSpacing: 1.6, color: colors.rose },

  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: colors.gray100,
    borderRadius: 16,
  },
  noticeText: { flex: 1, fontFamily: fontFamilies.regular, color: colors.inkMuted },
  noticeLead: { fontFamily: fontFamilies.semiBold, color: colors.ink },

  holdWrap: { height: BUTTON_H },
  halo: { ...StyleSheet.absoluteFillObject, borderRadius: RADIUS, backgroundColor: colors.rose },
  holdShadow: {
    height: BUTTON_H,
    borderRadius: RADIUS,
    backgroundColor: colors.roseSoft,
    shadowColor: colors.rose,
    shadowOpacity: 0.22,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  holdClip: {
    flex: 1,
    borderRadius: RADIUS,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: colors.rose,
    backgroundColor: colors.roseSoft,
  },
  layer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  fill: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.rose,
    borderRadius: RADIUS,
    overflow: 'hidden',
  },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { fontFamily: fontFamilies.semiBold, fontSize: 17, flexShrink: 1 },
})
