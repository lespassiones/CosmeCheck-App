/**
 * CompatibilityCard — carte « Est-ce qu'il te va ? » : le pourcentage du produit face
 * au profil, écrit par l'Edge Function `personal-insights` (MÊME appel que les 3 blocs).
 *
 * Affichage seulement : où en est la vérification, et la lancer, c'est
 * `hooks/usePersonalCheck.ts`. Une réponse gratuite ne part que quand elle touche le
 * bouton (01/01/2027).
 *
 * Layout (validé produit, juil 2026) :
 *   - Titre en gros, en tête de carte.
 *   - Anneau 132px À GAUCHE (taille non négociable), textes À DROITE
 *     (chip label tonal, sous-titre IA, « Ce qu'il faut retenir » → modal 3 blocs +
 *     détail du calcul).
 *   - Calcul en cours : anneau ROTATIF (formes, pas de spinner texte) +
 *     barres skeleton pulsantes à droite.
 *   - Apparition : l'arc se REMPLIT de 0 au score (900 ms), le chiffre compte
 *     en même temps, les textes fondent (FadeInRight).
 *
 * Avant d'être vérifié, l'anneau est vide, avec un « ? » : jamais un faux score, jamais
 * un flou. Fermé (plus de réponse gratuite), il porte le VRAI nombre de points à
 * regarder, compté sans IA (`pointsToWatch`).
 *
 * La ligne de ce qu'elle évite (déterministe) est TOUJOURS affichée, en entier, même
 * quand tout le reste est fermé : une alerte ne se vend pas.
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
import { WhiteCard } from '@/components/design/WhiteCard'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies } from '@/constants/typography'
import { ROUTES } from '@/constants/routes'
import type { CheckState } from '@/hooks/usePersonalCheck'
import type { CompatBreakdown, CompatTone, Compatibility } from '@/lib/analysis/personalBlocks'
import { phCapture } from '@/lib/analytics/posthog'
import { openOffer } from '@/lib/offer/openOffer'
import { nextFreeAnswer, type OfferRules } from '@/lib/offer/rules'
import {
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
  // Tranche du vert des boutons (#16A34A) : green-800, pas l'émeraude du web.
  vert: '#166534',
  jaune: '#B45309',
  orange: '#C2410C',
  rouge: '#BE123C',
}

/** Ce que la fiche sait d'elle et du produit, sans IA. */
export interface ForMe {
  /** Produit pour les cheveux : « tes cheveux », jamais « ta peau ». */
  hair: boolean
  /** « ta peau sèche », « tes boutons et tes rougeurs », et si elle évite quelque chose. */
  mine: string | null
  concerns: string | null
  avoids: boolean
  /** Points à regarder, comptés. */
  points: number
}

interface Props {
  state: CheckState
  onCheck: () => void
  me: ForMe
  premium: boolean
  rules: OfferRules
  /** Réponses gratuites qui lui restent. `null` : pas encore lu, on n'écrit aucun nombre. */
  answersLeft: number | null
  /** « parfum et alcool » : ce qu'elle évite et que ce produit contient. Vide : rien. */
  avoided: string
  onManageRestrictions?: () => void
  onShowRestrictedFamilies?: () => void
}

const RING_SIZE = 132
// Tube épais : nécessaire pour que le relief 3D (dégradé + tranche) se lise.
const RING_STROKE = 12
/** Décalage vertical de la tranche d'extrusion (l'épaisseur 3D sous l'anneau). */
const RING_DEPTH = 3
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
// couleur PLEINE + la même forme décalée de RING_DEPTH px vers le bas en
// teinte sombre = l'épaisseur. Même principe que les étoiles.
// L'animation d'origine est conservée : les 2 arcs partagent la progression.
const FillRing: FC<{ score: number; tone: CompatTone }> = ({ score, tone }) => {
  const ring = TONE_COLOR[tone].ring
  const dark = RING_DARK[tone]
  const cx = RING_SIZE / 2
  const cy = RING_SIZE / 2
  const r = (RING_SIZE - RING_STROKE) / 2 - RING_DEPTH
  const c = 2 * Math.PI * r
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
    <View style={styles.ringBox}>
      <Svg width={RING_SIZE} height={RING_SIZE} style={StyleSheet.absoluteFill}>
        {/* Épaisseur du rail (même forme, décalée, plus sombre) */}
        <Circle cx={cx} cy={cy + RING_DEPTH} r={r} stroke="#CBD0D8" strokeWidth={RING_STROKE} fill="none" />
        {/* Rail */}
        <Circle cx={cx} cy={cy} r={r} stroke={colors.gray200} strokeWidth={RING_STROKE} fill="none" />
        {/* Épaisseur de l'arc */}
        <AnimatedCircle
          cx={cx}
          cy={cy + RING_DEPTH}
          r={r}
          stroke={dark}
          strokeWidth={RING_STROKE}
          fill="none"
          strokeDasharray={`${c} ${c}`}
          animatedProps={arcProps}
          strokeLinecap="round"
          transform={`rotate(-90 ${cx} ${cy + RING_DEPTH})`}
        />
        {/* Arc de progression (couleur pleine) */}
        <AnimatedCircle
          cx={cx}
          cy={cy}
          r={r}
          stroke={ring}
          strokeWidth={RING_STROKE}
          fill="none"
          strokeDasharray={`${c} ${c}`}
          animatedProps={arcProps}
          strokeLinecap="round"
          transform={`rotate(-90 ${cx} ${cy})`}
        />
      </Svg>
      <View style={styles.ringCenter}>
        <Text style={styles.ringScore}>{shown}</Text>
        <Text style={styles.ringPct}>%</Text>
      </View>
    </View>
  )
}

// ── Anneau ROTATIF (calcul en cours) : un arc qui tourne en boucle ────────────
const SpinnerRing: FC = () => {
  // Même géométrie que FillRing (rayon réduit de RING_DEPTH) : pas de saut
  // visuel au passage loading → ready.
  const r = (RING_SIZE - RING_STROKE) / 2 - RING_DEPTH
  const c = 2 * Math.PI * r
  const rot = useSharedValue(0)

  useEffect(() => {
    rot.value = withRepeat(withTiming(360, { duration: 1100, easing: Easing.linear }), -1)
  }, [rot])

  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }))

  return (
    <View style={styles.ringBox}>
      <Svg width={RING_SIZE} height={RING_SIZE} style={StyleSheet.absoluteFill}>
        <Circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={r}
          stroke={colors.gray100}
          strokeWidth={RING_STROKE}
          fill="none"
        />
      </Svg>
      <Animated.View style={[styles.spinnerLayer, style]}>
        <Svg width={RING_SIZE} height={RING_SIZE}>
          <Circle
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={r}
            stroke={colors.rose}
            strokeWidth={RING_STROKE}
            fill="none"
            strokeDasharray={`${c * 0.22} ${c * 0.78}`}
            strokeLinecap="round"
            transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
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

const Waiting: FC<{ mark?: string; found?: boolean; strong?: string; text: string; children?: ReactNode }> = ({
  mark = '?',
  found,
  strong,
  text,
  children,
}) => (
  <View>
    <View style={styles.row}>
      <EmptyRing mark={mark} found={found} />
      <View style={styles.rightCol}>
        {strong ? <Text style={styles.waitStrong}>{strong}</Text> : null}
        <Text style={styles.waitText}>{text}</Text>
      </View>
    </View>
    {children ? <View style={styles.waitAction}>{children}</View> : null}
  </View>
)

/** Plus de réponse gratuite. Le nombre est vrai ; s'il n'y a rien à signaler, on ne l'invente pas. */
const Closed: FC<Pick<Props, 'me' | 'premium' | 'rules'>> = ({ me, premium, rules }) => {
  useEffect(() => {
    if (!premium) phCapture('lock_viewed', { source: 'compat' })
  }, [premium])
  if (premium) return <Waiting text={premiumUsedLine(rules)} />
  const found = me.points > 0
  return (
    <Waiting
      mark={found ? String(me.points) : '?'}
      found={found}
      strong={found ? pointsLine(me.points, me.hair) : undefined}
      text={nextAnswerLine(nextFreeAnswer(rules, new Date()))}
    >
      <PrimaryButton
        compact
        label={pointsButton(me.points)}
        onPress={() => {
          phCapture('lock_tapped', { source: 'compat' })
          openOffer('compat', { count: me.points, hair: me.hair })
        }}
      />
    </Waiting>
  )
}

export const CompatibilityCard: FC<Props> = ({
  state,
  onCheck,
  me,
  premium,
  rules,
  answersLeft,
  avoided,
  onManageRestrictions,
  onShowRestrictedFamilies,
}) => {
  const router = useRouter()
  const [modalOpen, setModalOpen] = useState(false)
  const [consentOpen, setConsentOpen] = useState(false)

  // ── Ce qu'elle évite (toujours affiché, avec les noms) ─────────────────────
  const hasRestriction = avoided.length > 0
  const restrictionText = hasRestriction
    ? `Contient ce que tu évites : ${avoided}`
    : 'Ne contient aucune de tes restrictions'
  const restrictionTint = hasRestriction ? colors.rating.rouge.text : colors.rating.vert.text
  const onRestriction = hasRestriction ? onShowRestrictedFamilies : onManageRestrictions

  return (
    <WhiteCard padding={spacing.lg}>
      {/* Couleur du titre = couleur du score dès qu'il est calculé (28/09/2026). */}
      <Text
        style={[
          styles.cardTitle,
          state.status === 'ready' && state.compatibility
            ? { color: TONE_COLOR[state.compatibility.tone].text }
            : null,
        ]}
      >
        {state.status === 'ready' ? 'Score de compatibilité à ton profil' : checkTitle(me.hair)}
      </Text>

      {state.status === 'loading' ? (
        <View style={styles.row}>
          <SpinnerRing />
          <View style={styles.rightCol}>
            <PulseBar width={110} height={26} round />
            <PulseBar width={150} />
            <PulseBar width={120} />
          </View>
        </View>
      ) : null}

      {state.status === 'ask' ? (
        <Waiting text={checkLine(me)}>
          <PrimaryButton compact label={checkButton(me.hair)} onPress={onCheck} />
          {answersLeft !== null ? <Text style={styles.small}>{answersLeftLine(answersLeft, rules.period)}</Text> : null}
        </Waiting>
      ) : null}

      {state.status === 'consent' ? (
        <Waiting text={CONSENT_ASK.text}>
          <PrimaryButton compact label={CONSENT_ASK.button} onPress={() => setConsentOpen(true)} />
        </Waiting>
      ) : null}

      {state.status === 'profileIncomplete' ? (
        <Waiting text={profileAsk(state.missingSection === 'hair')}>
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

      {state.status === 'locked' ? <Closed me={me} premium={premium} rules={rules} /> : null}

      {state.status === 'error' ? (
        <View style={styles.centerArea}>
          <Text style={styles.errorText}>Perle n'a pas pu répondre.</Text>
          <Pressable onPress={onCheck} hitSlop={8} accessibilityRole="button">
            <Text style={styles.retry}>Réessayer</Text>
          </Pressable>
        </View>
      ) : null}

      {state.status === 'ready' ? (
        state.compatibility ? (
          <Pressable
            onPress={() => setModalOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Voir ce qu'il faut retenir"
            style={({ pressed }) => pressed && { opacity: 0.9 }}
          >
            <View style={styles.row}>
              {/* Anneau 3D à GAUCHE, taille pleine, remplissage animé */}
              <FillRing score={state.compatibility.score} tone={state.compatibility.tone} />
              {/* Bloc unique à DROITE, centré VERTICALEMENT vs le cercle :
                  verdict (chip + phrase), une ligne, puis « Ce qu'il faut retenir ». */}
              <Animated.View
                entering={FadeInRight.duration(380).delay(120)}
                style={styles.infoBlock}
              >
                <View style={styles.infoTop}>
                  {/* Verdict : seul le texte porte la couleur du ton, pas de fond. */}
                  <Text
                    style={[styles.verdictText, { color: TONE_COLOR[state.compatibility.tone].text }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {state.compatibility.label}
                  </Text>
                  {state.compatibility.subtitle ? (
                    <Animated.Text
                      entering={FadeIn.duration(420).delay(320)}
                      style={styles.subtitle}
                      numberOfLines={3}
                    >
                      {state.compatibility.subtitle}
                    </Animated.Text>
                  ) : null}
                </View>
                <View style={styles.infoDivider} />
                <Animated.View entering={FadeIn.duration(420).delay(460)} style={styles.infoRetainRow}>
                  <Text style={styles.retainText}>Ce qu'il faut retenir</Text>
                  <Ionicons
                    name="chevron-forward"
                    size={14}
                    color={colors.inkLight}
                    style={styles.retainChevron}
                  />
                </Animated.View>
              </Animated.View>
            </View>
          </Pressable>
        ) : (
          // Blocs présents mais score non produit (rare) : accès aux 3 blocs conservé.
          <Pressable
            onPress={() => setModalOpen(true)}
            accessibilityRole="button"
            style={[styles.retainBlock, styles.retainRowCentered]}
          >
            <Text style={styles.retainText}>Ce qu'il faut retenir</Text>
            <Ionicons name="chevron-forward" size={14} color={colors.inkLight} />
          </Pressable>
        )
      ) : null}

      <View style={styles.divider} />
      <Pressable
        onPress={onRestriction}
        disabled={!onRestriction}
        accessibilityRole="button"
        accessibilityLabel={restrictionText}
        style={styles.restrictionRow}
      >
        <Ionicons name={hasRestriction ? 'alert-circle' : 'checkmark-circle'} size={17} color={restrictionTint} />
        <Text style={[styles.restrictionText, { color: restrictionTint }]} numberOfLines={3}>
          {restrictionText}
        </Text>
        <Ionicons name="chevron-forward" size={14} color={colors.inkLight} />
      </Pressable>

      <ConsentSheet visible={consentOpen} hair={me.hair} onClose={() => setConsentOpen(false)} />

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
  cardTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 18,
    letterSpacing: -0.3,
    color: colors.ink,
    marginBottom: spacing.md,
  },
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
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  spinnerLayer: { ...StyleSheet.absoluteFillObject },
  ringCenter: { flexDirection: 'row', alignItems: 'baseline' },
  ringScore: { fontFamily: fontFamilies.bold, fontSize: 42, letterSpacing: -1, color: colors.gray900 },
  ringPct: { fontFamily: fontFamilies.bold, fontSize: 20, color: colors.gray900, marginLeft: 1 },
  subtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.inkMuted,
  },
  // Bloc encadré « Ce qu'il faut retenir » (demande user) : fond blanc,
  // liseré, ombre douce ; le chevron est repoussé au bord droit.
  retainBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'stretch',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.08)',
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  // Bloc unique de droite (même habillage que retainBlock) : verdict en haut,
  // filet, puis la ligne « Ce qu'il faut retenir ». flexShrink EXPLICITE :
  // avec `flex: 1` seul, le bloc prenait la largeur de son texte et sortait
  // de la carte (constaté sur Android et iOS le 28/09/2026).
  infoBlock: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.08)',
    borderRadius: radius.md,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  infoTop: { gap: 6, paddingHorizontal: 12, paddingVertical: 12 },
  // Verdict en gras, +15 % (14 → 16) ; la phrase et « Ce qu'il faut retenir »
  // partagent ensuite la même police, taille et graisse (regular 13).
  verdictText: { fontFamily: fontFamilies.bold, fontSize: 16 },
  infoDivider: { height: 1, backgroundColor: colors.borderMuted },
  infoRetainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  retainChevron: { marginLeft: 'auto' },
  retainRowCentered: { justifyContent: 'center', marginTop: spacing.md },
  retainText: { fontFamily: fontFamilies.regular, fontSize: 13, lineHeight: 18, color: colors.ink },
  centerArea: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xs },
  divider: {
    height: 1,
    backgroundColor: colors.borderMuted,
    marginVertical: spacing.md,
  },
  restrictionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  restrictionText: { flex: 1, fontFamily: fontFamilies.semiBold, fontSize: 13 },
  // Avant la réponse : même place et même taille que l'anneau du score.
  emptyRing: {
    width: RING_SIZE - 28,
    height: RING_SIZE - 28,
    borderRadius: RING_SIZE,
    borderWidth: RING_STROKE,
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
  waitAction: { marginTop: spacing.base, gap: spacing.sm },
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
