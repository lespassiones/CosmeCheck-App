/**
 * CompatibilityCard — carte « Est-ce qu'il te va ? » : le pourcentage du produit face
 * au profil, écrit par l'Edge Function `personal-insights` (MÊME appel que les 3 blocs).
 *
 * Affichage seulement : où en est la vérification, et la lancer, c'est
 * `hooks/usePersonalCheck.ts`. Une réponse gratuite ne part que quand elle touche le
 * bouton (01/01/2027).
 *
 * Layout (validé produit, juil 2026 ; couleurs et cadres du 01/01/2027) :
 *   - Titre en gros, en tête de carte, TOUJOURS en encre : la couleur est celle de la
 *     note, elle ne va qu'à l'anneau et au verdict, jamais à un titre ni à un bouton.
 *   - Ce qu'elle évite, en rouge, juste sous le titre : avant tout le reste, et loin du
 *     bouton rose.
 *   - Anneau 132px À GAUCHE (taille non négociable), textes À DROITE (verdict, sous-titre
 *     IA), puis « Ce qu'il faut retenir » → modal 3 blocs + détail du calcul.
 *   - Calcul en cours : anneau ROTATIF (formes, pas de spinner texte) +
 *     barres skeleton pulsantes à droite.
 *   - Apparition : l'arc se REMPLIT de 0 au score (900 ms), le chiffre compte
 *     en même temps, les textes fondent (FadeInRight).
 *
 * Avant d'être vérifié, l'anneau est vide, avec un « ? » : jamais un faux score, jamais
 * un flou. Fermé (plus de réponse gratuite), il porte le VRAI nombre de points à
 * regarder, compté sans IA (`pointsToWatch`).
 *
 * Ce qu'elle évite (déterministe) est TOUJOURS affiché, en entier, même quand tout le
 * reste est fermé : une alerte ne se vend pas.
 *
 * `compact` (01/01/2027, demande de Brian) : le produit ne lui va pas, ou il a 3 étoiles ou
 * moins. La réponse tient en une rangée, pour que les alternatives, juste en dessous, se
 * voient sans défiler. L'anneau de 132 reste la règle pour tout le reste.
 */

/**
 * ⚠️ `SafeAreaView` vient de `react-native-safe-area-context`, JAMAIS de
 * `react-native`. Celui de React Native est iOS uniquement : sur Android il ne
 * fait rien du tout, et l'en-tete de cette feuille passait donc sous la barre
 * de notifications. Constate en production le 31/08/2026.
 */
import { type FC, type ReactNode, useEffect, useRef, useState } from 'react'
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { SafeAreaView } from 'react-native-safe-area-context'
import Svg, { Circle } from 'react-native-svg'
import { Ionicons } from '@expo/vector-icons'
import { useRouter, type Href } from 'expo-router'
import Animated, {
  Easing,
  FadeIn,
  FadeInRight,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'

import { ConsentSheet } from '@/components/consent/ConsentSheet'
import { QuietButton } from '@/components/design/QuietButton'
import { WhiteCard } from '@/components/design/WhiteCard'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import type { AvoidedSentence } from '@/lib/restrictions/group'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { ROUTES } from '@/constants/routes'
import type { CheckState } from '@/hooks/usePersonalCheck'
import type { CompatBreakdown, CompatTone, Compatibility } from '@/lib/analysis/personalBlocks'
import { phCapture } from '@/lib/analytics/posthog'
import { openOffer } from '@/lib/offer/openOffer'
import { nextFreeAnswer, type OfferRules } from '@/lib/offer/rules'
import {
  AVOIDS,
  CONSENT_ASK,
  answersLeftLine,
  checkButton,
  checkLine,
  checkTitle,
  nextAnswerLine,
  pointsButton,
  pointsLine,
  premiumUsedLine,
  profileAsk,
} from '@/lib/offer/words'
import { PersonalBlocksList } from './PersonalInsightsCards'

const TONE_COLOR: Record<CompatTone, { ring: string; text: string; bg: string }> = {
  vert: { ring: colors.rating.vert.DEFAULT, text: colors.rating.vert.text, bg: colors.rating.vert.bg },
  jaune: { ring: colors.rating.jaune.DEFAULT, text: colors.rating.jaune.text, bg: colors.rating.jaune.bg },
  orange: { ring: colors.rating.orange.DEFAULT, text: colors.rating.orange.text, bg: colors.rating.orange.bg },
  rouge: { ring: colors.rating.rouge.DEFAULT, text: colors.rating.rouge.text, bg: colors.rating.rouge.bg },
}

// Teinte de la tranche d'extrusion (l'épaisseur 3D sous l'arc), par tone.
// Miroir exact du web (CompatibilityCard.tsx, TONE.ringDark).
const RING_DARK: Record<CompatTone, string> = {
  vert: '#166534',
  jaune: '#B45309',
  orange: '#C2410C',
  rouge: '#991B1B',
}

/** Ce que la fiche sait d'elle et du produit, sans IA. */
export interface ForMe {
  /** Produit pour les cheveux : « tes cheveux », jamais « ta peau ». */
  hair: boolean
  /** « ta peau sèche », « tes boutons et tes rougeurs », et si elle évite quelque chose. */
  mine: string | null
  concerns: string | null
  avoids: boolean
  /** Points à regarder, comptés, sans ceux que la ligne rouge dit déjà. */
  points: number
}

interface Props {
  /** Les alternatives sont juste en dessous : tout tient en une rangée. */
  compact?: boolean
  state: CheckState
  onCheck: () => void
  me: ForMe
  premium: boolean
  rules: OfferRules
  /** Réponses gratuites qui lui restent. `null` : pas encore lu, on n'écrit aucun nombre. */
  answersLeft: number | null
  /** « Contient de la coco, que tu évites ». `null` : rien de ce qu'elle évite. */
  avoided: AvoidedSentence | null
  /** Elle a noté au moins un ingrédient à éviter. */
  watching: boolean
  onManageRestrictions?: () => void
  onShowRestrictedFamilies?: () => void
}

const RING_SIZE = 132
const RING_COMPACT = 88
/** L'anneau garde ses proportions : un tube épais (le relief 3D se lit), et sa tranche en dessous. */
const ringOf = (size: number) => {
  const stroke = Math.round(size / 11)
  const depth = Math.round(size / 44)
  const r = (size - stroke) / 2 - depth
  return { stroke, depth, r, c: 2 * Math.PI * r }
}
const FILL_MS = 900

const AnimatedCircle = Animated.createAnimatedComponent(Circle)

/** Compteur 0 → target, easing cubic-out, synchronisé avec l'arc. */
function useCountUp(target: number, duration = FILL_MS): number {
  const [val, setVal] = useState(0)
  useEffect(() => {
    let raf: number
    const t0 = Date.now()
    const tick = () => {
      const p = Math.min(1, (Date.now() - t0) / duration)
      const eased = 1 - Math.pow(1 - p, 3)
      setVal(Math.round(target * eased))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])
  return val
}

// ── Anneau REMPLI animé (0 → score) + compteur central, 3D SIMPLE ────────────
// Deux couches, rien d'autre (pas de dégradé, pas de reflet) : la face en
// couleur PLEINE + la même forme décalée vers le bas en teinte sombre =
// l'épaisseur. Même principe que les étoiles.
// L'animation d'origine est conservée : les 2 arcs partagent la progression.
const FillRing: FC<{ score: number; tone: CompatTone; size?: number }> = ({ score, tone, size = RING_SIZE }) => {
  const ring = TONE_COLOR[tone].ring
  const dark = RING_DARK[tone]
  const cx = size / 2
  const cy = size / 2
  const { stroke, depth, r, c } = ringOf(size)
  const progress = useSharedValue(0)
  const shown = useCountUp(Math.round(score))

  useEffect(() => {
    progress.value = withTiming(Math.max(0, Math.min(100, score)) / 100, {
      duration: FILL_MS,
      easing: Easing.out(Easing.cubic),
    })
  }, [score, progress])

  const arcProps = useAnimatedProps(() => ({
    strokeDashoffset: c * (1 - progress.value),
  }))

  return (
    <View style={[styles.ringBox, { width: size, height: size }]}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        {/* Épaisseur du rail (même forme, décalée, plus sombre) */}
        <Circle cx={cx} cy={cy + depth} r={r} stroke="#CBD0D8" strokeWidth={stroke} fill="none" />
        {/* Rail */}
        <Circle cx={cx} cy={cy} r={r} stroke={colors.gray200} strokeWidth={stroke} fill="none" />
        {/* Épaisseur de l'arc */}
        <AnimatedCircle
          cx={cx}
          cy={cy + depth}
          r={r}
          stroke={dark}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${c} ${c}`}
          animatedProps={arcProps}
          strokeLinecap="round"
          transform={`rotate(-90 ${cx} ${cy + depth})`}
        />
        {/* Arc de progression (couleur pleine) */}
        <AnimatedCircle
          cx={cx}
          cy={cy}
          r={r}
          stroke={ring}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${c} ${c}`}
          animatedProps={arcProps}
          strokeLinecap="round"
          transform={`rotate(-90 ${cx} ${cy})`}
        />
      </Svg>
      <View style={styles.ringCenter}>
        <Text style={[styles.ringScore, { fontSize: Math.round(size * 0.32) }]}>{shown}</Text>
        <Text style={[styles.ringPct, { fontSize: Math.round(size * 0.15) }]}>%</Text>
      </View>
    </View>
  )
}

// ── Anneau ROTATIF (calcul en cours) : un arc qui tourne en boucle ────────────
const SpinnerRing: FC<{ size?: number }> = ({ size = RING_SIZE }) => {
  // Même géométrie que FillRing : pas de saut visuel au passage loading → ready.
  const { stroke, r, c } = ringOf(size)
  const mid = size / 2
  const rot = useSharedValue(0)

  useEffect(() => {
    rot.value = withRepeat(withTiming(360, { duration: 1100, easing: Easing.linear }), -1)
  }, [rot])

  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }))

  return (
    <View style={[styles.ringBox, { width: size, height: size }]}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={mid} cy={mid} r={r} stroke={colors.gray100} strokeWidth={stroke} fill="none" />
      </Svg>
      <Animated.View style={[styles.spinnerLayer, style]}>
        <Svg width={size} height={size}>
          <Circle
            cx={mid}
            cy={mid}
            r={r}
            stroke={colors.rose}
            strokeWidth={stroke}
            fill="none"
            strokeDasharray={`${c * 0.22} ${c * 0.78}`}
            strokeLinecap="round"
            transform={`rotate(-90 ${mid} ${mid})`}
          />
        </Svg>
      </Animated.View>
    </View>
  )
}

// ── Barre skeleton pulsante (formes qui « respirent », pas de texte) ──────────
const PulseBar: FC<{ width: number; height?: number; round?: boolean }> = ({
  width,
  height = 12,
  round = false,
}) => {
  const o = useSharedValue(0.45)
  useEffect(() => {
    o.value = withRepeat(withTiming(1, { duration: 700, easing: Easing.inOut(Easing.quad) }), -1, true)
  }, [o])
  const style = useAnimatedStyle(() => ({ opacity: o.value }))
  return (
    <Animated.View
      style={[
        { width, height, borderRadius: round ? height / 2 : 6, backgroundColor: colors.gray200 },
        style,
      ]}
    />
  )
}

// ── Avant la réponse : un anneau vide, et ce qu'on peut faire ────────────────

/** `mark` : « ? », ou le vrai nombre de points à regarder. */
const EmptyRing: FC<{ mark: string; found?: boolean }> = ({ mark, found = false }) => (
  <View style={[styles.emptyRing, found && styles.emptyRingFound]}>
    <Text style={[styles.emptyMark, found && styles.emptyMarkFound]}>{mark}</Text>
  </View>
)

const Waiting: FC<{
  /** Sans l'anneau : le nombre qu'il portait s'écrit dans la phrase. */
  compact: boolean
  mark?: string
  found?: boolean
  strong?: string
  text: string | null
  children?: ReactNode
}> = ({ compact, mark = '?', found, strong, text, children }) => {
  const words =
    strong || text ? (
      <View style={compact ? styles.lines : styles.rightCol}>
        {strong ? <Text style={styles.waitStrong}>{compact ? `${mark} ${strong}` : strong}</Text> : null}
        {text ? <Text style={styles.waitText}>{text}</Text> : null}
      </View>
    ) : null
  return (
    <View style={compact ? styles.waitCompact : styles.wait}>
      {compact ? (
        words
      ) : (
        <View style={styles.row}>
          <EmptyRing mark={mark} found={found} />
          {words}
        </View>
      )}
      {children ? <View style={styles.waitAction}>{children}</View> : null}
    </View>
  )
}

/** Plus de réponse gratuite. Le nombre est vrai ; s'il n'y a rien à signaler, on ne l'invente pas. */
const Closed: FC<Pick<Props, 'me' | 'premium' | 'rules'> & { warned: boolean; compact: boolean }> = ({
  me,
  premium,
  rules,
  warned,
  compact,
}) => {
  useEffect(() => {
    if (!premium) phCapture('lock_viewed', { source: 'compat' })
  }, [premium])
  if (premium) return <Waiting compact={compact} text={premiumUsedLine(rules)} />
  const found = me.points > 0
  return (
    <Waiting
      compact={compact}
      mark={found ? String(me.points) : '?'}
      found={found}
      strong={found ? pointsLine(me.points, me.hair, warned) : undefined}
      text={nextAnswerLine(nextFreeAnswer(rules, new Date()))}
    >
      <PrimaryButton
        compact
        label={pointsButton(me.points)}
        onPress={() => {
          phCapture('lock_tapped', { source: 'compat' })
          openOffer('compat', { count: me.points, others: warned, hair: me.hair })
        }}
      />
    </Waiting>
  )
}

export const CompatibilityCard: FC<Props> = ({
  compact = false,
  state,
  onCheck,
  me,
  premium,
  rules,
  answersLeft,
  avoided,
  watching,
  onManageRestrictions,
  onShowRestrictedFamilies,
}) => {
  const router = useRouter()
  const [modalOpen, setModalOpen] = useState(false)
  const [consentOpen, setConsentOpen] = useState(false)

  // ── Ce qu'elle évite (toujours affiché, avec les noms) ─────────────────────
  const warned = avoided !== null

  /** La réponse est là, en une rangée : le titre y est déjà. */
  const inOneRow = compact && state.status === 'ready' && state.compatibility !== null
  const alert = avoided ? (
    <Pressable
      onPress={onShowRestrictedFamilies}
      disabled={!onShowRestrictedFamilies}
      accessibilityRole="button"
      accessibilityLabel={`${avoided.before}${avoided.strong}${avoided.after}`}
      style={[styles.alert, compact && (inOneRow ? styles.alertUnder : styles.alertCompact)]}
    >
      <Ionicons name="alert-circle" size={20} color={colors.rating.rouge.DEFAULT} />
      <Text style={styles.alertText} numberOfLines={3}>
        {avoided.before}
        <Text style={styles.alertStrong}>{avoided.strong}</Text>
        {avoided.after}
      </Text>
      <Ionicons name="chevron-forward" size={16} color={colors.rating.rouge.DEFAULT} />
    </Pressable>
  ) : null

  return (
    <WhiteCard padding={compact ? spacing.base : spacing.lg}>
      {inOneRow ? null : (
        <>
          <Text style={[styles.cardTitle, compact && styles.cardTitleCompact]} accessibilityRole="header">
            {checkTitle(me.hair)}
          </Text>
          {alert}
        </>
      )}

      {state.status === 'loading' ? (
        <View style={styles.row}>
          <SpinnerRing size={compact ? RING_COMPACT : RING_SIZE} />
          <View style={styles.rightCol}>
            <PulseBar width={110} height={26} round />
            <PulseBar width={150} />
            <PulseBar width={120} />
          </View>
        </View>
      ) : null}

      {state.status === 'ask' ? (
        <Waiting compact={compact} text={compact ? null : checkLine(me)}>
          <PrimaryButton compact label={checkButton(me.hair)} onPress={onCheck} />
          {answersLeft !== null ? <Text style={styles.small}>{answersLeftLine(answersLeft, rules.period)}</Text> : null}
        </Waiting>
      ) : null}

      {state.status === 'consent' ? (
        <Waiting compact={compact} text={CONSENT_ASK.text}>
          <PrimaryButton compact label={CONSENT_ASK.button} onPress={() => setConsentOpen(true)} />
        </Waiting>
      ) : null}

      {state.status === 'profileIncomplete' ? (
        <Waiting compact={compact} text={profileAsk(state.missingSection === 'hair')}>
          {/* Écran d'édition CIBLÉ (groupe profile), PAS l'onboarding : un compte déjà
              passé par le parcours en serait rejeté par l'AuthGuard. « Enregistrer » y
              fait router.back() : la carte voit le profil changer et se relance. */}
          <PrimaryButton
            compact
            label="Répondre"
            onPress={() => router.push(`${ROUTES.PROFILE.BEAUTY}?section=${state.missingSection}` as Href)}
          />
        </Waiting>
      ) : null}

      {state.status === 'locked' ? <Closed me={me} premium={premium} rules={rules} warned={warned} compact={compact} /> : null}

      {state.status === 'error' ? (
        <View style={styles.centerArea}>
          <Text style={styles.errorText}>Perle n'a pas pu répondre.</Text>
          <Pressable onPress={onCheck} hitSlop={8} accessibilityRole="button">
            <Text style={styles.retry}>Réessayer</Text>
          </Pressable>
        </View>
      ) : null}

      {inOneRow && state.status === 'ready' && state.compatibility ? (
        <>
          <Pressable
            onPress={() => setModalOpen(true)}
            pressScale={false}
            accessibilityRole="button"
            accessibilityLabel={`${checkTitle(me.hair)} ${state.compatibility.score} sur 100, ${state.compatibility.label}. Ce qu'il faut retenir`}
            style={styles.row}
          >
            <FillRing score={state.compatibility.score} tone={state.compatibility.tone} size={RING_COMPACT} />
            <Animated.View entering={FadeInRight.duration(380).delay(120)} style={styles.verdict}>
              <Text style={styles.rowTitle}>{checkTitle(me.hair)}</Text>
              <Text style={[styles.verdictText, { color: TONE_COLOR[state.compatibility.tone].text }]}>
                {state.compatibility.label}
              </Text>
              <View style={styles.more}>
                <Text style={styles.moreText}>Ce qu'il faut retenir</Text>
                <Ionicons name="chevron-forward" size={15} color={colors.roseDeep} />
              </View>
            </Animated.View>
          </Pressable>
          {alert}
        </>
      ) : null}

      {state.status === 'ready' && !inOneRow ? (
        <>
          {state.compatibility ? (
            <Pressable
              onPress={() => setModalOpen(true)}
              pressScale={false}
              accessibilityRole="button"
              accessibilityLabel={`${state.compatibility.score} sur 100, ${state.compatibility.label}`}
              style={styles.row}
            >
              {/* Anneau 3D à GAUCHE, taille pleine, remplissage animé ; le verdict à
                  DROITE, centré verticalement face au cercle. */}
              <FillRing score={state.compatibility.score} tone={state.compatibility.tone} />
              <Animated.View entering={FadeInRight.duration(380).delay(120)} style={styles.verdict}>
                <Text style={[styles.verdictText, { color: TONE_COLOR[state.compatibility.tone].text }]}>
                  {state.compatibility.label}
                </Text>
                {state.compatibility.subtitle ? (
                  <Animated.Text entering={FadeIn.duration(420).delay(320)} style={styles.waitText} numberOfLines={4}>
                    {state.compatibility.subtitle}
                  </Animated.Text>
                ) : null}
              </Animated.View>
            </Pressable>
          ) : null}
          {/* Score non produit (rare) : les 3 blocs restent lisibles. */}
          <QuietButton
            label="Ce qu'il faut retenir"
            after="chevron-forward"
            onPress={() => setModalOpen(true)}
            style={styles.retain}
          />
        </>
      ) : null}

      {warned ? null : (
        <>
          {compact ? null : <View style={styles.divider} />}
          <Pressable
            onPress={onManageRestrictions}
            disabled={!onManageRestrictions}
            accessibilityRole="button"
            style={[styles.restrictionRow, compact && styles.restrictionRowCompact]}
          >
            <Ionicons
              name={watching ? 'checkmark-circle' : 'add-circle-outline'}
              size={19}
              color={watching ? colors.rating.vert.DEFAULT : colors.inkMuted}
            />
            <Text style={styles.restrictionText}>{watching ? AVOIDS.none : AVOIDS.ask}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.inkLight} />
          </Pressable>
        </>
      )}

      <ConsentSheet visible={consentOpen} hair={me.hair} product onClose={() => setConsentOpen(false)} />

      {/* Modal « Ce qu'il faut retenir » : détail du calcul + les 3 blocs IA */}
      <Modal
        visible={modalOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setModalOpen(false)}
      >
        <SafeAreaView style={styles.modalSafe} edges={['top', 'bottom']}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Ce qu'il faut retenir</Text>
            <Pressable
              onPress={() => setModalOpen(false)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Fermer"
              style={styles.modalClose}
            >
              <Ionicons name="close" size={22} color={colors.ink} />
            </Pressable>
          </View>
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent}>
            {/* Le score, UNE seule fois, tout en haut : anneau + verdict. */}
            {state.status === 'ready' && state.compatibility ? (
              <View style={styles.modalScoreHead}>
                <FillRing score={state.compatibility.score} tone={state.compatibility.tone} />
                <Text
                  style={[styles.modalScoreLabel, { color: TONE_COLOR[state.compatibility.tone].text }]}
                >
                  {state.compatibility.label}
                </Text>
                {state.compatibility.subtitle ? (
                  <Text style={styles.modalScoreSub}>{state.compatibility.subtitle}</Text>
                ) : null}
              </View>
            ) : null}
            {state.status === 'ready' && state.compatibility?.breakdown ? (
              <BreakdownCard
                relevance={state.compatibility.relevance}
                breakdown={state.compatibility.breakdown}
              />
            ) : null}
            {state.status === 'ready' ? (
              <PersonalBlocksList
                blocks={state.blocks}
                // < 60 : pas de bloc « utilité » (mode d'emploi) sur un produit
                // peu compatible — il contredirait le verdict.
                hideSkin={(state.compatibility?.score ?? 100) < 60}
              />
            ) : null}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </WhiteCard>
  )
}

/** Une puce du détail : dot coloré + libellé court. SANS chiffres (choix user) :
 *  la couleur du dot porte le sens (vert = joue pour toi, rouge = joue contre). */
const BdBullet: FC<{ dot: string; label: string }> = ({ dot, label }) => (
  <View style={styles.bdRow}>
    <View style={[styles.bdDot, { backgroundColor: dot }]} />
    <Text style={styles.bdLabel} numberOfLines={2}>
      {label}
    </Text>
  </View>
)

/**
 * Détail du calcul en PUCES courtes et QUALITATIVES (demande user) : le
 * pourquoi du score sans étalage de chiffres. Le total n'est PAS répété ici :
 * il est affiché une seule fois, en tête de la modal.
 */
const BreakdownCard: FC<{
  relevance: Compatibility['relevance']
  breakdown: CompatBreakdown
}> = ({ relevance, breakdown }) => {
  return (
    <WhiteCard padding={spacing.lg}>
      <Text style={styles.bdTitle}>Le calcul de ton score</Text>

      {/* 1. Le point de départ : la qualité de la formule (note du produit). */}
      <BdBullet dot={colors.ink} label="Point de départ : la qualité de la composition" />

      {/* 2. Pourquoi rien ne bouge, quand rien ne bouge. La puce « aucun actif »
          n'apparaît QUE si AUCUNE ligne ne suit (sinon elle contredirait la
          restriction/le plafond affichés juste en dessous). */}
      {relevance === 'product_only' ? (
        <BdBullet
          dot={colors.gray300}
          label="Produit du quotidien : le score suit la qualité de la composition"
        />
      ) : breakdown.lines.length === 0 ? (
        <BdBullet
          dot={colors.gray300}
          label="Aucun actif marquant pour ton profil : ni bonus ni malus"
        />
      ) : null}

      {/* 3. Les bonus / malus réels (matchs profil, restrictions). La ligne
          « Plafond : … » est MASQUÉE à l'affichage (demande user 16 juil 2026) :
          le plafond reste appliqué au calcul (back-end), mais n'apparaît pas
          dans le détail. */}
      {breakdown.lines.filter((l) => !/^Plafond\b/i.test(l.label)).map((l, i) => (
        <BdBullet
          key={i}
          dot={l.points >= 0 ? colors.rating.vert.DEFAULT : colors.rating.rouge.DEFAULT}
          label={l.label}
        />
      ))}
    </WhiteCard>
  )
}

const styles = StyleSheet.create({
  cardTitle: { ...typography.cardTitle, color: colors.ink, marginBottom: spacing.md },
  cardTitleCompact: { marginBottom: spacing.sm },
  alert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: spacing.base,
    borderRadius: radius.md,
    backgroundColor: colors.rating.rouge.bg,
  },
  alertCompact: { marginBottom: spacing.md },
  alertUnder: { marginTop: spacing.md, marginBottom: 0 },
  alertText: { flex: 1, fontFamily: fontFamilies.regular, fontSize: 14.5, lineHeight: 20, color: colors.rating.rouge.ink },
  alertStrong: { fontFamily: fontFamilies.bold },
  // Rangée principale : anneau gauche + colonne texte droite
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.base,
  },
  rightCol: {
    flex: 1,
    minWidth: 0,
    gap: 10,
    alignItems: 'flex-start',
    // Centre le contenu VERTICALEMENT par rapport au cercle (demande user).
    justifyContent: 'center',
  },
  ringBox: {
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  spinnerLayer: { ...StyleSheet.absoluteFillObject },
  ringCenter: { flexDirection: 'row', alignItems: 'baseline' },
  ringScore: { fontFamily: fontFamilies.bold, letterSpacing: -1, color: colors.gray900 },
  ringPct: { fontFamily: fontFamilies.bold, color: colors.gray900, marginLeft: 1 },
  verdict: { flex: 1, minWidth: 0, gap: 4 },
  verdictText: { fontFamily: fontFamilies.bold, fontSize: 18, lineHeight: 24, letterSpacing: -0.2 },
  retain: { marginTop: spacing.base },
  // La réponse en une rangée.
  rowTitle: { fontFamily: fontFamilies.medium, fontSize: 14.5, lineHeight: 19, color: colors.inkMuted },
  more: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 2 },
  moreText: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.roseDeep },
  centerArea: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xs },
  divider: {
    height: 1,
    backgroundColor: colors.borderMuted,
    marginVertical: spacing.md,
  },
  restrictionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  restrictionRowCompact: { marginTop: spacing.md },
  restrictionText: { flex: 1, fontFamily: fontFamilies.medium, fontSize: 14.5, lineHeight: 20, color: colors.ink },
  // Avant la réponse : même place et même taille que l'anneau du score.
  emptyRing: {
    width: RING_SIZE - 28,
    height: RING_SIZE - 28,
    borderRadius: RING_SIZE,
    borderWidth: 12,
    borderColor: colors.gray200,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  emptyRingFound: { borderColor: colors.rating.orange.DEFAULT },
  emptyMark: { fontFamily: fontFamilies.bold, fontSize: 40, lineHeight: 48, color: colors.inkLight },
  emptyMarkFound: { color: colors.ink },
  waitStrong: { fontFamily: fontFamilies.bold, fontSize: 17, lineHeight: 23, color: colors.ink },
  waitText: { fontFamily: fontFamilies.regular, fontSize: 15, lineHeight: 21, color: colors.ink },
  wait: { gap: spacing.base },
  waitCompact: { gap: spacing.md },
  waitAction: { gap: spacing.sm },
  lines: { gap: 2 },
  small: { fontFamily: fontFamilies.regular, fontSize: 13.5, lineHeight: 19, color: colors.inkMuted, textAlign: 'center' },
  errorText: { fontFamily: fontFamilies.regular, fontSize: 13, color: colors.inkMuted },
  retry: { fontFamily: fontFamilies.semiBold, fontSize: 15, color: colors.roseDeep, marginTop: 6 },
  // modal
  modalSafe: { flex: 1, backgroundColor: colors.bg },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderMuted,
  },
  modalTitle: { fontFamily: fontFamilies.semiBold, fontSize: 18, color: colors.ink },
  modalClose: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.gray100,
  },
  modalScroll: { flex: 1 },
  modalContent: { padding: spacing.base, gap: spacing.md },
  modalScoreHead: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  modalScoreLabel: { fontFamily: fontFamilies.bold, fontSize: 18 },
  modalScoreSub: { fontFamily: fontFamilies.regular, fontSize: 15, lineHeight: 21, color: colors.ink, textAlign: 'center' },
  // Breakdown (détail du calcul)
  bdTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 15,
    color: colors.ink,
    marginBottom: spacing.sm,
  },
  bdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 5,
  },
  bdDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    flexShrink: 0,
  },
  bdLabel: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkMuted,
  },
})
