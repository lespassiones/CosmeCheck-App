/**
 * Écrans de questions du parcours : chaque réponse déclenche une réaction
 * (bulle de Perle, explication, pré-sélection) au lieu d'enchaîner à la chaîne.
 *
 * Règles (28/09/2026) :
 *   - on ne passe JAMAIS seul à l'écran suivant après un choix : c'est la
 *     personne qui appuie sur « Continuer » ;
 *   - la peau du visage et du corps acceptent plusieurs réponses, rangées dans
 *     le profil par `resolveFaceSkin` / `resolveBodySkin` (voir content.ts) ;
 *   - chaque liste entre avec son propre mouvement, pour que deux écrans qui se
 *     suivent ne se ressemblent pas.
 */

import { useEffect, useRef, useState, type FC, type ReactNode } from 'react'
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type TextStyle,
} from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import Animated, {
  Easing,
  FadeOut,
  LinearTransition,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
  type EntryAnimationsValues,
  type LayoutAnimation,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Line } from 'react-native-svg'
import { EASE_OUT, RM, fade, fadeUp, softScaleIn } from '@/components/onboarding/flow/motion'
import { useCountUp } from '@/components/design/motion'

import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { haptic } from '@/lib/haptics'
import { chosenName } from '@/lib/inci/displayName'
import { capital } from '@/lib/utils/capital'
import {
  ABANDONED_OPTIONS,
  BODY_EXCLUSIVE,
  BODY_SKIN_OPTIONS,
  CONCERN_OPTIONS,
  FACE_EXCLUSIVE,
  GOAL_SECTIONS,
  HAIR_OPTIONS,
  MOTIVATIONS,
  PAIN_CARDS,
  RESTRICTION_NONE_EXPLAIN,
  RESTRICTION_OPTIONS,
  SKIN_TEST_OPTIONS,
  VOLUME_OPTIONS,
  goalsBubble,
  preselectedGoals,
  resolveBodySkin,
  resolveFaceSkin,
  skinReaction,
  toggleAnswer,
  volumeReaction,
  type ConcernIconKey,
  type MotivationKey,
  type RestrictionKey,
  type SkinTestAnswer,
} from '@/lib/onboarding/content'
import { searchIngredients, type IngredientSuggestion } from '@/lib/onboarding/productLookup'
import {
  PAIN_KEYS,
  PAIN_NONE_LABEL,
  PRICE_OPTIONS,
  PRICE_PROMISE,
  PRICE_QUESTION,
  SINCE_OPTIONS,
  TRIED_OPTIONS,
  TRIED_QUESTION,
  WASTE_STAMP,
  WASTE_TICKET_TITLE,
  euroLabel,
  painQuestion,
  painReaction,
  sinceQuestion,
  triedReaction,
  wasteReceipt,
  type SinceKey,
  type TriedKey,
  type WasteReceipt,
} from '@/lib/onboarding/qualify'
import { OTHER_EXAMPLE, OTHER_LABEL, OTHER_MAX, otherText } from '@/lib/onboarding/other'
import type { HairConcern, ProfileGoal, SkinConcern } from '@/lib/skin/profile'
import { ConcernIcon } from '@/components/onboarding/flow/icons'
import { HapticPressable } from '@/components/shared/HapticPressable'
import { useFieldFocus } from '@/components/shared/KeyboardScroll'
import { useOther } from '@/components/shared/OtherAnswer'
import {
  Cascade,
  Chip,
  Eyebrow,
  Gap,
  Hint,
  OptionCard,
  PerleBubble,
  PrimaryButton,
  RevealAt,
  StepLayout,
  TextLink,
  fitFont,
  fitSize,
  selfAnimated,
  useFit,
  useRevealDelay,
} from '@/components/onboarding/flow/ui'
import type { StepProps } from '@/components/onboarding/flow/types'

const FACES: Record<SkinTestAnswer, number> = {
  grasse: require('../../../../assets/images/onboarding/face-grasse.webp'),
  mixte: require('../../../../assets/images/onboarding/face-mixte.webp'),
  seche: require('../../../../assets/images/onboarding/face-seche.webp'),
  sensible: require('../../../../assets/images/onboarding/face-sensible.webp'),
  normale: require('../../../../assets/images/onboarding/face-normale.webp'),
  inconnu: require('../../../../assets/images/onboarding/face-inconnu.webp'),
}

const SHELVES = [
  require('../../../../assets/images/onboarding/shelf-1.webp'),
  require('../../../../assets/images/onboarding/shelf-2.webp'),
  require('../../../../assets/images/onboarding/shelf-3.webp'),
  require('../../../../assets/images/onboarding/shelf-4.webp'),
]

/** Espace gardé sous le champ « Autre » des ingrédients, pour ses suggestions. */
const SUGGESTIONS_SPACE = 300

function toggle<T>(list: readonly T[], key: T): T[] {
  return list.includes(key) ? list.filter((k) => k !== key) : [...list, key]
}

/**
 * Focus à l'ouverture d'un champ « Autre », placé bas dans l'écran : la place
 * du clavier est réservée avant le focus (voir `useFieldFocus`), sinon Android
 * décalait toute la fenêtre en plus de notre remontée.
 */
function useFocusOnOpen() {
  const ref = useRef<TextInput>(null)
  const { prepareFocus, prepareTouch } = useFieldFocus()
  useEffect(() => {
    // Après l'entrée du champ : il doit être en page pour qu'on le mesure.
    const t = setTimeout(() => prepareFocus(ref.current), 80)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return { ref, onPressIn: prepareTouch }
}

/**
 * Une bulle de réaction de Perle, qui se pose avec un petit tap haptique, sous
 * la dernière réponse. `delay` la fait attendre la fin d'une animation de
 * l'écran (frise qui se remplit, ticket qui tombe) : sa place est prise dès le
 * montage, elle reste seulement invisible jusque-là.
 */
const Reaction: FC<{ text: string; delay?: number }> = ({ text, delay = 0 }) => {
  const fit = useFit()
  const base = useRevealDelay()
  useEffect(() => {
    if (delay <= 0) {
      haptic.tick()
      return
    }
    const t = setTimeout(haptic.tick, delay)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])
  return (
    <RevealAt delay={base + delay}>
      <Animated.View key={text} entering={fadeUp(delay, 16, 380)} style={{ marginTop: fitSize(14, fit) }}>
        <PerleBubble size={46} highlight>
          {text}
        </PerleBubble>
      </Animated.View>
    </RevealAt>
  )
}

/** Le plus long des textes possibles : c'est lui qui réserve la place. */
const longest = (texts: readonly string[]): string => texts.reduce((a, b) => (b.length > a.length ? b : a), '')

/**
 * Place gardée, invisible, pour ce qui n'apparaîtra qu'après une réponse. Elle
 * compte dès l'arrivée : l'écran est déjà resserré quand la réponse arrive, et
 * rien ne passe sous le bouton ni ne bouge (voir StepLayout).
 */
const Reserved: FC<{ children: ReactNode }> = ({ children }) => (
  <View style={styles.reserved} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {children}
  </View>
)

/** Réaction de Perle, avec sa place réservée tant que la personne n'a pas répondu. */
const ReactionSlot: FC<{ text: string | null; candidates: readonly string[]; delay?: number }> = ({
  text,
  candidates,
  delay,
}) => {
  const fit = useFit()
  if (text) return <Reaction key={text} text={text} delay={delay} />
  return (
    <Reserved>
      <View style={{ marginTop: fitSize(14, fit) }}>
        <PerleBubble size={46} highlight>
          {longest(candidates)}
        </PerleBubble>
      </View>
    </Reserved>
  )
}

// ── Choix animés des écrans de qualification (12/12/2026) ────────────────
//
// Cocher ne fait plus « sauter » la carte d'un état à l'autre : le fond, le
// liseré, la pastille d'icône et la case passent au rose en fondu court
// (timing, jamais de ressort, « réduire les animations » respecté). Le liseré
// garde la même épaisseur dans les deux états : rien ne bouge d'un pixel.

type IconName = keyof typeof Ionicons.glyphMap

const SURFACE = colors.surface
const ROSE = colors.rose
const ROSE_SOFT = colors.roseSoft
const LINE = colors.border
const BOX = colors.gray300

/** Version pleine d'une icône « -outline » : la pastille se remplit quand on coche. */
const filledIcon = (name: IconName): IconName =>
  name.endsWith('-outline') ? (name.slice(0, -'-outline'.length) as IconName) : name

/** 0 → 1 quand l'élément est choisi, en fondu court. */
function useSelectProgress(selected: boolean, duration = 220): SharedValue<number> {
  const p = useSharedValue(selected ? 1 : 0)
  useEffect(() => {
    p.value = withTiming(selected ? 1 : 0, { duration, easing: EASE_OUT, reduceMotion: RM })
  }, [selected, duration, p])
  return p
}

/** Fond et liseré d'une carte : blanc → rose pâle, gris → rose. */
function useCardColors(p: SharedValue<number>) {
  return useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(p.value, [0, 1], [SURFACE, ROSE_SOFT]),
    borderColor: interpolateColor(p.value, [0, 1], [LINE, ROSE]),
  }))
}

/** Pastille ronde : icône au trait sur rose pâle, puis icône pleine blanche sur rose. */
const IconBadge: FC<{ icon: IconName; progress: SharedValue<number>; size: number }> = ({ icon, progress, size }) => {
  const bg = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [ROSE_SOFT, ROSE]),
  }))
  const off = useAnimatedStyle(() => ({ opacity: 1 - progress.value }))
  const on = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.75 + 0.25 * progress.value }],
  }))
  const glyph = Math.round(size * 0.52)
  return (
    <Animated.View style={[styles.badge, { width: size, height: size, borderRadius: size / 2 }, bg]}>
      <Animated.View style={off}>
        <Ionicons name={icon} size={glyph} color={ROSE} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.center, on]}>
        <Ionicons name={filledIcon(icon)} size={glyph} color={SURFACE} />
      </Animated.View>
    </Animated.View>
  )
}

/** Case carrée, toujours visible, qui se remplit en fondu. */
const AnimatedCheck: FC<{ progress: SharedValue<number>; size: number }> = ({ progress, size }) => {
  const box = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(progress.value, [0, 1], [SURFACE, ROSE]),
    borderColor: interpolateColor(progress.value, [0, 1], [BOX, ROSE]),
  }))
  const mark = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.5 + 0.5 * progress.value }],
  }))
  return (
    <Animated.View style={[styles.checkSquare, { width: size, height: size, borderRadius: Math.round(size * 0.3) }, box]}>
      <Animated.View style={mark}>
        <Ionicons name="checkmark" size={Math.round(size * 0.68)} color={SURFACE} />
      </Animated.View>
    </Animated.View>
  )
}

/** Une carte « ça t'est déjà arrivé ? » : la scène, et une case à cocher. */
const PainCard: FC<{ icon: IconName; title: string; sub: string; selected: boolean; onPress: () => void }> = ({
  icon,
  title,
  sub,
  selected,
  onPress,
}) => {
  const fit = useFit()
  const titleSize = fitFont(15.5, fit)
  const subSize = fitFont(13.5, fit)
  const p = useSelectProgress(selected)
  const card = useCardColors(p)
  return (
    <HapticPressable
      // Cocher : petit clic franc ; décocher : le plus discret (comme OptionCard).
      haptic={selected ? 'selection' : 'secondary'}
      pressScale={0.98}
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${title}. ${sub}`}
    >
      <Animated.View style={[styles.painCard, { paddingVertical: fitSize(11, fit), gap: fitSize(14, fit) }, card]}>
        <IconBadge icon={icon} progress={p} size={fitSize(40, fit)} />
        <View style={styles.painTexts}>
          <Text style={[styles.painTitle, { fontSize: titleSize, lineHeight: Math.round(titleSize * 1.32) }]}>{title}</Text>
          <Text style={[styles.painSub, { fontSize: subSize, lineHeight: Math.round(subSize * 1.36) }]}>{sub}</Text>
        </View>
        <AnimatedCheck progress={p} size={fitSize(24, fit)} />
      </Animated.View>
    </HapticPressable>
  )
}

/** Visage du petit test, à gauche de la réponse. */
const FaceIcon: FC<{ answer: SkinTestAnswer }> = ({ answer }) => {
  const size = fitSize(42, useFit())
  return <Image source={FACES[answer]} style={{ width: size, height: size }} contentFit="contain" />
}

/** Étagère plus ou moins remplie, à gauche d'une réponse « produits par jour ». */
const ShelfBadge: FC<{ filled: number }> = ({ filled }) => {
  const fit = useFit()
  const size = fitSize(52, fit)
  return (
    <View style={[styles.shelfBadge, { width: size, height: size, borderRadius: size / 2 }]}>
      <Image source={SHELVES[filled - 1]} style={{ width: fitSize(46, fit), height: fitSize(20, fit) }} contentFit="contain" />
    </View>
  )
}

// ── A4 : prénom ──────────────────────────────────────────────────────────

export const NameStep: FC<StepProps> = ({ draft, update, next }) => {
  const [value, setValue] = useState(draft.firstName ?? '')
  const ok = value.trim().length > 0
  const submit = () => {
    if (!ok) return
    update({ firstName: capital(value.trim()).slice(0, 40) })
    next()
  }
  return (
    <StepLayout footer={<PrimaryButton label="Continuer" onPress={submit} disabled={!ok} />}>
      <PerleBubble>
        Coucou ! Moi c'est Perle. Je lis les étiquettes que personne ne lit. Et toi, tu t'appelles comment ?
      </PerleBubble>
      <Gap h={22} />
      <TextInput
        value={value}
        onChangeText={setValue}
        placeholder="Ton prénom"
        placeholderTextColor={colors.inkLight}
        style={styles.nameInput}
        autoFocus
        autoCapitalize="words"
        autoCorrect={false}
        autoComplete="given-name"
        textContentType="givenName"
        returnKeyType="done"
        onSubmitEditing={submit}
        maxLength={40}
        selectionColor={colors.textSelection}
        accessibilityLabel="Ton prénom"
      />
    </StepLayout>
  )
}

// ── A5 : ça t'est déjà arrivé ? ──────────────────────────────────────────

// Choix multiple depuis le 12/12/2026 : chaque situation cochée revient au
// paywall sous forme de ce qui change (`PAIN_FIXES`).
export const PainStep: FC<StepProps> = ({ draft, update, next, firstName }) => {
  const pains = draft.pains ?? []
  const [none, setNone] = useState(draft.painAck === false)
  const other = useOther({
    question: 'pain',
    value: draft.otherPains,
    onChange: (t) => update({ otherPains: t, painAck: pains.length > 0 || Boolean(otherText(t)) }),
    onOpen: () => setNone(false),
  })
  const count = pains.length || (otherText(draft.otherPains) ? 1 : 0)
  const answered = count > 0 || none
  const pick = (i: number) => {
    const key = PAIN_KEYS[i]
    const nextPains = toggle(pains, key)
    setNone(false)
    update({ pains: nextPains, painAck: nextPains.length > 0 || Boolean(otherText(draft.otherPains)) })
  }
  const pickNone = () => {
    other.close()
    setNone(true)
    update({ pains: [], painAck: false })
  }
  const candidates = PAIN_KEYS.map((_, i) => painReaction(i)).concat(painReaction(PAIN_KEYS.length))
  return (
    <StepLayout
      footer={
        <>
          <PrimaryButton label="Continuer" onPress={next} disabled={!answered} />
          {/* Toujours en page (invisible dès qu'une carte est cochée) : le bouton ne saute pas. */}
          <FadeAway hidden={pains.length > 0 || other.open}>
            <TextLink label={PAIN_NONE_LABEL} onPress={pickNone} color={none ? colors.roseDeep : undefined} />
          </FadeAway>
        </>
      }
    >
      <PerleBubble>{painQuestion(firstName)}</PerleBubble>
      <Gap h={14} />
      <Cascade from="right" step={90} gap={10}>
        {[
          ...PAIN_CARDS.map((c, i) => (
            <PainCard key={c.title} {...c} selected={pains.includes(PAIN_KEYS[i])} onPress={() => pick(i)} />
          )),
          <PainCard key="other" icon="create-outline" title={other.label} sub="Avec tes mots." selected={other.open} onPress={other.toggle} />,
        ]}
      </Cascade>
      {other.field ? <Gap h={10} /> : null}
      {other.field}
      {/* La réaction de Perle se pose juste sous la dernière carte. */}
      <ReactionSlot text={answered ? painReaction(count) : null} candidates={candidates} />
    </StepLayout>
  )
}

/** S'efface en fondu sans quitter la page (sa place reste prise, il ne se touche plus). */
const FadeAway: FC<{ hidden: boolean; children: ReactNode }> = ({ hidden, children }) => {
  const o = useSharedValue(hidden ? 0 : 1)
  useEffect(() => {
    o.value = withTiming(hidden ? 0 : 1, { duration: 180, reduceMotion: RM })
  }, [hidden, o])
  const style = useAnimatedStyle(() => ({ opacity: o.value }))
  return (
    <Animated.View
      style={style}
      pointerEvents={hidden ? 'none' : 'auto'}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
    >
      {children}
    </Animated.View>
  )
}

// ── A6 : ce qui t'amène ──────────────────────────────────────────────────

export const MotivationStep: FC<StepProps> = ({ draft, update, next }) => {
  const selected = draft.motivations
  const pick = (key: MotivationKey) => {
    if (key === 'tout') {
      const all = MOTIVATIONS.map((m) => m.key)
      update({ motivations: selected.includes('tout') ? [] : all })
      return
    }
    update({ motivations: toggle(selected.filter((k) => k !== 'tout'), key) })
  }
  return (
    <StepLayout footer={<PrimaryButton label="Continuer" onPress={next} disabled={selected.length === 0} />}>
      <PerleBubble>Qu'est-ce qui t'amène ici ?</PerleBubble>
      <Gap h={14} />
      <Cascade from="down" step={55} gap={10}>
        {MOTIVATIONS.map((m) => (
          <OptionCard key={m.key} label={m.label} multi selected={selected.includes(m.key)} onPress={() => pick(m.key)} />
        ))}
      </Cascade>
      <Hint>Tu peux en choisir plusieurs.</Hint>
    </StepLayout>
  )
}

// ── A7 : petit test ──────────────────────────────────────────────────────

/** Toutes les réactions possibles : la plus longue réserve la place. */
const SKIN_REACTIONS = SKIN_TEST_OPTIONS.flatMap((o) => [skinReaction(o.key) ?? '', skinReaction(o.key, true) ?? ''])

export const SkinTestStep: FC<StepProps> = ({ draft, update, next }) => {
  const other = useOther({ question: 'face', value: draft.skinOther, onChange: (t) => update({ skinOther: t }) })
  const choose = (key: SkinTestAnswer) => {
    const list = toggleAnswer(draft.skinTests, key, FACE_EXCLUSIVE)
    const r = resolveFaceSkin(list)
    update({ skinTests: list, skinTest: r.primary ?? undefined, skinSensitive: r.sensitive })
  }
  const ok = draft.skinTests.length > 0 || Boolean(draft.skinOther?.trim())
  const reaction = skinReaction(draft.skinTest, draft.skinSensitive)
  return (
    <StepLayout footer={<PrimaryButton label="Continuer" onPress={next} disabled={!ok} />}>
      <Eyebrow>PETIT TEST</Eyebrow>
      <PerleBubble>Vers midi, sans retouche, ta peau du visage ressemble à quoi ?</PerleBubble>
      <Gap h={12} />
      <Cascade from="left" step={60} gap={8}>
        {[
          ...SKIN_TEST_OPTIONS.map((o) => (
            <OptionCard
              key={o.key}
              label={o.label}
              minHeight={58}
              multi
              selected={draft.skinTests.includes(o.key)}
              onPress={() => choose(o.key)}
              left={<FaceIcon answer={o.key} />}
            />
          )),
          <OptionCard key="other" label={other.label} multi selected={other.open} onPress={other.toggle} />,
        ]}
      </Cascade>
      {other.field ? <Gap h={10} /> : null}
      {other.field}
      {/* L'aide laisse sa place à la réaction de Perle : rien ne bouge à la réponse. */}
      <View>
        <ReactionSlot text={reaction} candidates={SKIN_REACTIONS} />
        {!reaction ? (
          <View style={StyleSheet.absoluteFill}>
            <Hint>Tu peux en choisir plusieurs.</Hint>
          </View>
        ) : null}
      </View>
    </StepLayout>
  )
}

// ── Ajouté : peau du corps ───────────────────────────────────────────────

export const BodySkinStep: FC<StepProps> = ({ draft, update, next, firstName }) => {
  const choose = (key: (typeof BODY_SKIN_OPTIONS)[number]['key']) => {
    const list = toggleAnswer(draft.bodySkins, key, BODY_EXCLUSIVE)
    update({ bodySkins: list, bodySkin: resolveBodySkin(list).primary ?? undefined })
  }
  const other = useOther({ question: 'body', value: draft.bodyOther, onChange: (t) => update({ bodyOther: t }) })
  const ok = draft.bodySkins.length > 0 || Boolean(otherText(draft.bodyOther))
  return (
    <StepLayout footer={<PrimaryButton label="Continuer" onPress={next} disabled={!ok} />}>
      <Eyebrow>TA PEAU</Eyebrow>
      <PerleBubble>{`La peau de ton corps${firstName ? `, ${firstName}` : ''}, elle est comment ?`}</PerleBubble>
      <Gap h={14} />
      <Cascade from="down" step={60} gap={10}>
        {[
          ...BODY_SKIN_OPTIONS.map((o) => (
            <OptionCard
              key={o.key}
              label={o.label}
              multi
              selected={draft.bodySkins.includes(o.key)}
              onPress={() => choose(o.key)}
            />
          )),
          <OptionCard key="other" label={other.label} multi selected={other.open} onPress={other.toggle} />,
        ]}
      </Cascade>
      {other.field ? <Gap h={10} /> : null}
      {other.field}
      <Hint>Tu peux en choisir plusieurs.</Hint>
    </StepLayout>
  )
}

// ── A9 : ce qui t'embête ─────────────────────────────────────────────────

export const ConcernsStep: FC<StepProps> = ({ draft, update, next, firstName }) => {
  const other = useOther({
    question: 'concerns',
    value: draft.otherConcerns,
    onChange: (t) => update({ otherConcerns: t }),
    onOpen: () => update({ concernsNone: false }),
  })

  // « Chauffe ou rougit » au petit test : on pré-coche « Rougeurs » une seule
  // fois. C'est ce souci que la compatibilité lit comme une sensibilité du
  // visage ; la personne le voit et peut le décocher.
  useEffect(() => {
    if (draft.concernsTouched) return
    const concerns =
      draft.skinSensitive && !draft.concerns.includes('rougeurs') ? [...draft.concerns, 'rougeurs' as const] : draft.concerns
    update({ concerns, concernsTouched: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pick = (key: SkinConcern) => update({ concerns: toggle(draft.concerns, key), concernsNone: false })
  const none = () => {
    other.close()
    update({ concerns: [], concernsNone: !draft.concernsNone })
  }
  const ok = draft.concerns.length > 0 || draft.concernsNone || Boolean(draft.otherConcerns?.trim())
  // Liste verticale de cases à cocher (demande du 24/10/2026), compacte : onze
  // lignes doivent tenir au-dessus du bouton, StepLayout resserre le reste.
  return (
    <StepLayout footer={<PrimaryButton label="Continuer" onPress={next} disabled={!ok} />}>
      <PerleBubble>{`Et qu'est-ce qui t'embête le plus${firstName ? `, ${firstName}` : ''} ?`}</PerleBubble>
      <Gap h={12} />
      <Cascade from="down" step={35} gap={6}>
        {[
          ...CONCERN_OPTIONS.map((c) => (
            <ConcernRow
              key={c.key}
              label={c.label}
              icon={c.icon}
              selected={draft.concerns.includes(c.key)}
              onPress={() => pick(c.key)}
            />
          )),
          <ConcernRow
            key="none"
            label="Rien de spécial"
            icon="rien"
            selected={Boolean(draft.concernsNone)}
            onPress={none}
          />,
          <OptionCard
            key="other"
            label={other.label}
            checkbox
            minHeight={44}
            labelSize={15}
            selected={other.open}
            onPress={other.toggle}
            left={<Ionicons name="create-outline" size={19} color={other.open ? colors.roseDeep : colors.ink} />}
          />,
        ]}
      </Cascade>
      {other.field ? <Gap h={10} /> : null}
      {other.field}
    </StepLayout>
  )
}

/** Une ligne de la liste des soucis : icône, libellé, case à cocher. */
const ConcernRow: FC<{
  label: string
  icon: ConcernIconKey
  selected: boolean
  onPress: () => void
}> = ({ label, icon, selected, onPress }) => {
  const fit = useFit()
  return (
    <OptionCard
      label={label}
      checkbox
      minHeight={44}
      labelSize={15}
      selected={selected}
      onPress={onPress}
      left={<ConcernIcon name={icon} size={fitSize(19, fit)} color={selected ? colors.roseDeep : colors.ink} />}
    />
  )
}

// ── Ajouté : objectifs ───────────────────────────────────────────────────

export const GoalsStep: FC<StepProps> = ({ draft, update, next, firstName }) => {
  const other = useOther({ question: 'goals', value: draft.otherGoals, onChange: (t) => update({ otherGoals: t }) })
  const [preCount] = useState(() => (draft.goalsTouched ? 0 : preselectedGoals(draft.concerns).length))

  // Première arrivée : on coche ce que ses soucis impliquent déjà.
  useEffect(() => {
    if (draft.goalsTouched) return
    const pre = preselectedGoals(draft.concerns)
    const merged = [...new Set([...draft.goals, ...pre])]
    update({ goals: merged, goalsTouched: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pick = (key: ProfileGoal) => update({ goals: toggle(draft.goals, key), goalsTouched: true })
  return (
    <StepLayout footer={<PrimaryButton label="Continuer" onPress={next} />}>
      <Eyebrow>TES OBJECTIFS</Eyebrow>
      <PerleBubble>{goalsBubble(firstName, preCount)}</PerleBubble>
      <Gap h={8} />
      {GOAL_SECTIONS.map((s) => (
        <View key={s.title} style={styles.goalSection}>
          <Text style={styles.sectionLabel}>{s.title}</Text>
          {/* Deux objectifs par ligne : plus compact, plus lisible. */}
          <Cascade from="pop" step={35} style={styles.grid} itemStyle={styles.gridItem}>
            {s.goals.map((g) => (
              <Chip key={g.key} fill label={g.label} selected={draft.goals.includes(g.key)} onPress={() => pick(g.key)} />
            ))}
          </Cascade>
        </View>
      ))}
      <Gap h={16} />
      <View style={styles.chips}>
        <Chip label={other.label} selected={other.open} onPress={other.toggle} />
      </View>
      {other.field ? <Gap h={10} /> : null}
      {other.field}
      <Hint>Tu pourras les modifier à tout moment.</Hint>
    </StepLayout>
  )
}

// ── A11 : ingrédients à éviter ───────────────────────────────────────────

/**
 * Champ « Autre » avec suggestions : au fil de la frappe, les ingrédients de
 * la base qui correspondent (y compris par leur nom français) s'affichent ; un
 * tap les ajoute à la liste à éviter. Ce qui reste tapé sans correspondance est
 * gardé tel quel comme précision (allergie, remarque).
 */
const IngredientPicker: FC<{
  text: string
  onText: (t: string) => void
  chosen: readonly { slug: string; name: string; fr?: string | null }[]
  onAdd: (i: IngredientSuggestion) => void
  onRemove: (slug: string) => void
}> = ({ text, onText, chosen, onAdd, onRemove }) => {
  const [results, setResults] = useState<IngredientSuggestion[]>([])
  const [loading, setLoading] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { ref: inputRef, onPressIn } = useFocusOnOpen()

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current)
    const q = text.trim()
    if (q.length < 2) {
      setResults([])
      setLoading(false)
      return
    }
    setLoading(true)
    let alive = true
    timer.current = setTimeout(async () => {
      const list = await searchIngredients(q, 6)
      if (!alive) return
      setResults(list)
      setLoading(false)
    }, 250)
    return () => {
      alive = false
      if (timer.current) clearTimeout(timer.current)
    }
  }, [text])

  const visible = results.filter((r) => !chosen.some((c) => c.slug === r.slug))

  return (
    <View>
      {chosen.length > 0 ? (
        <View style={styles.chosenRow}>
          {chosen.map((c) => (
            <Animated.View
              key={c.slug}
              entering={softScaleIn(0, 0.85, 240)}
              exiting={FadeOut.duration(150)}
              layout={LinearTransition.duration(220)}
            >
              <Pressable
                onPress={() => {
                  haptic.selection()
                  onRemove(c.slug)
                }}
                accessibilityRole="button"
                accessibilityLabel={`Retirer ${chosenName(c).main}`}
                style={styles.chosenChip}
              >
                <Text style={styles.chosenText}>{capital(chosenName(c).main)}</Text>
                <Ionicons name="close" size={15} color={colors.roseDeep} />
              </Pressable>
            </Animated.View>
          ))}
        </View>
      ) : null}
      <Animated.View entering={fadeUp(0, 12, 320)} style={styles.searchBox}>
        <Ionicons name="search" size={18} color={colors.inkLight} />
        <TextInput
          ref={inputRef}
          value={text}
          onChangeText={onText}
          onPressIn={onPressIn}
          placeholder={OTHER_EXAMPLE.avoid}
          placeholderTextColor={colors.inkLight}
          style={styles.searchInput}
          autoCorrect={false}
          maxLength={OTHER_MAX}
          selectionColor={colors.textSelection}
          accessibilityLabel={`Autre, avec tes mots. ${OTHER_EXAMPLE.avoid}`}
        />
        {loading ? <ActivityIndicator size="small" color={colors.rose} /> : null}
      </Animated.View>
      {visible.length > 0 ? (
        <Cascade key={text.trim().toLowerCase()} from="down" step={35} style={styles.suggestions}>
          {visible.map((r) => {
            const { main, inci } = chosenName(r)
            return (
              <Pressable
                key={r.slug}
                onPress={() => {
                  haptic.select()
                  onAdd(r)
                  inputRef.current?.focus()
                }}
                accessibilityRole="button"
                accessibilityLabel={`Éviter ${[main, inci].filter(Boolean).join(', ')}`}
                style={({ pressed }) => [styles.suggestion, pressed && { backgroundColor: colors.roseSoft }]}
              >
                <View style={styles.flex}>
                  <Text style={styles.suggestionName} numberOfLines={1}>
                    {capital(main)}
                  </Text>
                  {inci ? (
                    <Text style={styles.suggestionInci} numberOfLines={1}>
                      {inci}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.addDot}>
                  <Ionicons name="add" size={18} color={colors.surface} />
                </View>
              </Pressable>
            )
          })}
        </Cascade>
      ) : text.trim().length >= 2 && !loading ? (
        <Text style={styles.noMatch}>Pas d'ingrédient à ce nom : je le garde comme précision.</Text>
      ) : null}
    </View>
  )
}

const ExplainBody: FC<{ title: string; text: string }> = ({ title, text }) => (
  <>
    <Ionicons name="bulb-outline" size={20} color={colors.rose} style={styles.explainIcon} />
    <View style={styles.flex}>
      <Text style={styles.explainTitle}>{title}</Text>
      <Text style={styles.explainText}>{text}</Text>
    </View>
  </>
)

export const RestrictionsStep: FC<StepProps> = ({ draft, update, next }) => {
  const [last, setLast] = useState<RestrictionKey | 'none' | null>(
    draft.restrictions.length > 0 ? draft.restrictions[draft.restrictions.length - 1] : null,
  )
  const [other, setOther] = useState(Boolean(draft.allergiesFreeform) || draft.restrictionIngredients.length > 0)
  const pick = (key: RestrictionKey) => {
    const nextList = toggle(draft.restrictions, key)
    update({ restrictions: nextList, restrictionsNone: false })
    setLast(nextList.includes(key) ? key : nextList[nextList.length - 1] ?? null)
  }
  // « Autre » a ici son propre champ : il propose les ingrédients de la base. Le refermer
  // retire ce qui y est, le rouvrir le rend (même règle que `useOther`).
  const kept = useRef<Pick<typeof draft, 'allergiesFreeform' | 'restrictionIngredients'>>({ restrictionIngredients: [] })
  const closeOther = () => {
    if (!other) return
    kept.current = { allergiesFreeform: draft.allergiesFreeform, restrictionIngredients: draft.restrictionIngredients }
    setOther(false)
    update({ allergiesFreeform: '', restrictionIngredients: [] })
  }
  const toggleOther = () => {
    if (other) return closeOther()
    setOther(true)
    update({ ...kept.current, restrictionsNone: false })
  }
  const none = () => {
    closeOther()
    update({ restrictions: [], restrictionsNone: !draft.restrictionsNone })
    setLast(draft.restrictionsNone ? null : 'none')
  }
  const explain =
    last === 'none'
      ? { title: 'Aucun', text: RESTRICTION_NONE_EXPLAIN }
      : last
        ? (() => {
            // Clé lue dans un brouillon gardé 7 jours : si une mise à jour l'a
            // renommée, pas d'explication plutôt qu'un plantage de l'étape.
            const o = RESTRICTION_OPTIONS.find((r) => r.key === last)
            return o ? { title: o.label, text: o.explain } : null
          })()
        : null
  const ok =
    draft.restrictions.length > 0 ||
    draft.restrictionsNone ||
    draft.restrictionIngredients.length > 0 ||
    Boolean(draft.allergiesFreeform?.trim())
  return (
    <StepLayout
      footer={<PrimaryButton label="Continuer" onPress={next} disabled={!ok} />}
      focusSpace={other ? SUGGESTIONS_SPACE : undefined}
    >
      <PerleBubble>Il y a des ingrédients que tu préfères éviter ?</PerleBubble>
      <Gap h={16} />
      <Cascade from="pop" step={45} style={styles.chips}>
        {[
          ...RESTRICTION_OPTIONS.map((r) => (
            <Chip key={r.key} label={r.label} selected={draft.restrictions.includes(r.key)} onPress={() => pick(r.key)} />
          )),
          <Chip key="none" label="Aucun pour l'instant" selected={Boolean(draft.restrictionsNone)} onPress={none} />,
          <Chip key="other" label={OTHER_LABEL} selected={other} onPress={toggleOther} />,
        ]}
      </Cascade>
      {explain ? (
        <Animated.View key={explain.title} entering={fadeUp(0, 12, 320)} style={styles.explain}>
          <ExplainBody title={explain.title} text={explain.text} />
        </Animated.View>
      ) : (
        <Reserved>
          <View style={styles.explain}>
            <ExplainBody title="Aucun" text={longest([...RESTRICTION_OPTIONS.map((r) => r.explain), RESTRICTION_NONE_EXPLAIN])} />
          </View>
        </Reserved>
      )}
      {other ? (
        <>
          <Gap h={14} />
          <IngredientPicker
            text={draft.allergiesFreeform ?? ''}
            onText={(t) => update({ allergiesFreeform: t })}
            chosen={draft.restrictionIngredients}
            onAdd={(i) =>
              update({
                restrictionIngredients: [...draft.restrictionIngredients, { slug: i.slug, name: i.name, fr: i.fr }],
                restrictionsNone: false,
                allergiesFreeform: '',
              })
            }
            onRemove={(slug) =>
              update({ restrictionIngredients: draft.restrictionIngredients.filter((i) => i.slug !== slug) })
            }
          />
        </>
      ) : null}
    </StepLayout>
  )
}

// ── A12 : produits par jour ──────────────────────────────────────────────

export const VolumeStep: FC<StepProps> = ({ draft, update, next }) => (
  <StepLayout footer={<PrimaryButton label="Continuer" onPress={next} disabled={!draft.productsPerDay} />}>
    <PerleBubble>
      Sur une journée, tu utilises combien de produits ? Visage, corps, cheveux, maquillage : tout compte.
    </PerleBubble>
    <Gap h={14} />
    <Cascade from="right" step={70} gap={10}>
      {VOLUME_OPTIONS.map((o) => (
        <OptionCard
          key={o.value}
          label={o.label}
          minHeight={68}
          selected={draft.productsPerDay === o.value}
          onPress={() => update({ productsPerDay: o.value })}
          left={<ShelfBadge filled={o.filled} />}
        />
      ))}
    </Cascade>
    <ReactionSlot
      text={volumeReaction(draft.productsPerDay)}
      candidates={VOLUME_OPTIONS.map((o) => volumeReaction(o.value) ?? '')}
    />
  </StepLayout>
)

// ── A14 : ta peau, cobaye ────────────────────────────────────────────────

export const AbandonedStep: FC<StepProps> = ({ draft, update, next }) => {
  const chosen = ABANDONED_OPTIONS.find((o) => o.key === draft.abandoned)
  return (
    <StepLayout footer={<PrimaryButton label="Continuer" onPress={next} disabled={!chosen} />}>
      <PerleBubble>
        Et cette année, combien de produits as-tu arrêtés parce qu'ils ne te convenaient pas ?
      </PerleBubble>
      <Gap h={14} />
      <Cascade from="down" step={60} gap={10}>
        {ABANDONED_OPTIONS.map((o) => (
          <OptionCard
            key={o.key}
            label={o.label}
            selected={draft.abandoned === o.key}
            onPress={() => update({ abandoned: o.key })}
          />
        ))}
      </Cascade>
      <ReactionSlot text={chosen?.reaction ?? null} candidates={ABANDONED_OPTIONS.map((o) => o.reaction)} />
    </StepLayout>
  )
}

// ── B : prix d'un soin (12/12/2026) ──────────────────────────────────────
//
// Le moment fort de l'écran : après le choix, « Ton ticket de l'année » se
// pose sous les prix. Ses deux réponses (produits arrêtés × prix moyen), puis
// le total qui compte de 0 jusqu'au montant, et le tampon « PERDUS » qui
// s'abat dessus avec un coup sourd. Perle promet ensuite la sortie. Changer de
// prix recompte (sentiment de recalcul). La place du ticket et de la bulle est
// prise dès l'arrivée, invisible : rien ne bouge à la réponse.

/** Début du compte après l'entrée du ticket, puis durée du compte. */
const TICKET_COUNT_AT = 380
const TICKET_COUNT_MS = 1100
/** Recompte après un changement de prix : presque tout de suite. */
const TICKET_RECOUNT_AT = 60
/** Le tampon met ~230 ms à s'abattre : la vibration tombe avec lui. */
const STAMP_HIT_MS = 210
/** La promesse de Perle, une fois le tampon posé. */
const PROMISE_AFTER_STAMP = 480

const PRICE_LEVELS = PRICE_OPTIONS.map((_, i) => i + 1)
/** Ticket le plus long possible : il réserve la place avant la réponse. */
const TICKET_SIZER = wasteReceipt('plus_cinq', Math.max(...PRICE_OPTIONS.map((o) => o.value))) as WasteReceipt

/** Le tampon arrive grand et transparent, accélère et se pose net (aucun rebond). */
const STAMP_EASE = Easing.in(Easing.quad)
function stampIn() {
  return (_values: EntryAnimationsValues): LayoutAnimation => {
    'worklet'
    return {
      initialValues: { opacity: 0, transform: [{ scale: 1.9 }] },
      animations: {
        opacity: withTiming(1, { duration: 140, reduceMotion: RM }),
        transform: [{ scale: withTiming(1, { duration: 230, easing: STAMP_EASE, reduceMotion: RM }) }],
      },
    }
  }
}

/** Une étiquette de prix : des « € » qui se remplissent selon la gamme, et le libellé. */
const PriceTag: FC<{ label: string; level: number; selected: boolean; onPress: () => void }> = ({
  label,
  level,
  selected,
  onPress,
}) => {
  const fit = useFit()
  const p = useSelectProgress(selected)
  const card = useCardColors(p)
  const coin = fitFont(15, fit)
  const text = fitFont(15, fit)
  return (
    <HapticPressable
      haptic={selected ? 'selection' : 'secondary'}
      pressScale={0.97}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      style={styles.grow}
    >
      <Animated.View
        style={[styles.priceTag, { minHeight: fitSize(62, fit), paddingVertical: fitSize(9, fit), gap: fitSize(2, fit) }, card]}
      >
        <Text
          style={[styles.coins, { fontSize: coin, lineHeight: Math.round(coin * 1.25) }]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {PRICE_LEVELS.map((k) => (
            <Text key={k} style={k <= level ? styles.coinOn : styles.coinOff}>
              €
            </Text>
          ))}
        </Text>
        <Text
          style={[styles.priceLabel, { fontSize: text, lineHeight: Math.round(text * 1.3) }, selected && styles.priceLabelOn]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {label}
        </Text>
      </Animated.View>
    </HapticPressable>
  )
}

/** Ligne prédécoupée du ticket : des pointillés et deux encoches sur les bords. */
const Perforation: FC = () => {
  const fit = useFit()
  const h = fitSize(24, fit)
  const notch = fitSize(18, fit)
  const half = { width: notch / 2 + 1, height: notch, top: (h - notch) / 2 }
  return (
    <View style={[styles.perforation, { height: h }]}>
      <Svg width="100%" height={2}>
        <Line x1="0" y1="1" x2="100%" y2="1" stroke={BOX} strokeWidth={1.5} strokeDasharray="5 5" />
      </Svg>
      <View
        style={[styles.notch, styles.notchLeft, half, { borderTopRightRadius: notch / 2, borderBottomRightRadius: notch / 2 }]}
      />
      <View
        style={[styles.notch, styles.notchRight, half, { borderTopLeftRadius: notch / 2, borderBottomLeftRadius: notch / 2 }]}
      />
    </View>
  )
}

/** Le tampon « PERDUS », posé en biais sur le total, avec un coup sourd. */
const Stamp: FC = () => {
  const fit = useFit()
  const size = fitFont(15, fit)
  useEffect(() => {
    const t = setTimeout(haptic.thud, STAMP_HIT_MS)
    return () => clearTimeout(t)
  }, [])
  return (
    <Animated.View
      entering={stampIn()}
      pointerEvents="none"
      style={[styles.stampHost, { right: fitSize(14, fit), top: fitSize(16, fit) }]}
    >
      {/* La rotation vit sur l'enfant : l'entrée (échelle) ne l'écrase pas. */}
      <View style={styles.stamp}>
        <Text style={[styles.stampText, { fontSize: size, lineHeight: Math.round(size * 1.3) }]}>{WASTE_STAMP}</Text>
      </View>
    </Animated.View>
  )
}

/**
 * Le total qui compte de 0 au montant. Le montant final, invisible, fixe la
 * largeur : le « € » reste à sa place pendant tout le compte.
 */
const CountingEuros: FC<{
  euros: number
  startDelay: number
  style: StyleProp<TextStyle>
  onLanded: (euros: number) => void
}> = ({ euros, startDelay, style, onLanded }) => {
  const reduce = useReducedMotion()
  // Figés au montage : un nouveau rendu de l'écran ne doit jamais relancer le compte.
  const [first] = useState(() => ({ euros, delay: startDelay }))
  const delay = reduce ? 0 : euros === first.euros ? first.delay : TICKET_RECOUNT_AT
  const shown = useCountUp(euros, euros, reduce ? 1 : TICKET_COUNT_MS, delay)
  const landedFor = useRef<number | null>(null)
  const cb = useRef(onLanded)
  cb.current = onLanded
  // Nouveau montant : il devra retomber, même s'il a déjà été affiché (A, B, puis A).
  useEffect(() => {
    landedFor.current = null
  }, [euros])
  useEffect(() => {
    if (shown !== euros || landedFor.current === euros) return
    landedFor.current = euros
    cb.current(euros)
  }, [shown, euros])
  return (
    <View>
      <Text style={[style, styles.ghost]}>{euroLabel(euros)}</Text>
      {/* L'ancien montant, plus large, ne doit pas passer à la ligne avant que le compte reparte. */}
      <Text style={[style, styles.countLayer]}>{euroLabel(shown > euros ? 0 : shown)}</Text>
    </View>
  )
}

/** Le contenu du ticket ; `total` est le montant (qui compte, ou figé pour réserver la place). */
const TicketBody: FC<{ receipt: WasteReceipt; total: ReactNode; stamp?: ReactNode }> = ({ receipt, total, stamp }) => {
  const fit = useFit()
  const item = fitFont(15, fit)
  const small = fitFont(11.5, fit)
  const caption = fitFont(14, fit)
  return (
    <View style={[styles.ticket, { paddingTop: fitSize(14, fit), paddingBottom: fitSize(12, fit) }]}>
      <Text style={[styles.ticketHead, { fontSize: small }]}>{WASTE_TICKET_TITLE}</Text>
      <View style={[styles.ticketLine, { marginTop: fitSize(8, fit) }]}>
        <Text
          style={[styles.ticketItem, { fontSize: item, lineHeight: Math.round(item * 1.3) }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {receipt.products}
        </Text>
        <Text style={[styles.ticketUnit, { fontSize: item, lineHeight: Math.round(item * 1.3) }]}>{receipt.unit}</Text>
      </View>
      <Perforation />
      <View style={styles.ticketTotal}>
        <Text style={[styles.ticketPrefix, { fontSize: small }]}>{receipt.prefix.toUpperCase()}</Text>
        {total}
        <Text
          style={[styles.ticketCaption, { fontSize: caption, lineHeight: Math.round(caption * 1.3) }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {receipt.caption}
        </Text>
        {stamp}
      </View>
    </View>
  )
}

/** Le ticket de l'année, invisible (place réservée) tant que le prix n'est pas choisi. */
const TicketSlot = selfAnimated<
  FC<{ receipt: WasteReceipt | null; landed: number | null; onLanded: (euros: number) => void }>
>(({ receipt, landed, onLanded }) => {
  const base = useRevealDelay()
  const fit = useFit()
  const big = fitFont(48, fit)
  const bigStyle = [styles.ticketBig, { fontSize: big, lineHeight: Math.round(big * 1.12) }]
  if (!receipt) {
    return (
      <Reserved>
        <TicketBody receipt={TICKET_SIZER} total={<Text style={bigStyle}>{euroLabel(TICKET_SIZER.euros)}</Text>} />
      </Reserved>
    )
  }
  return (
    <Animated.View
      entering={fadeUp(base, 18, 440)}
      accessible
      accessibilityLiveRegion="polite"
      accessibilityLabel={`${receipt.products}, à ${euroLabel(receipt.unitPrice)} en moyenne. ${receipt.prefix} ${euroLabel(
        receipt.euros,
      )} ${receipt.caption}.`}
    >
      <TicketBody
        receipt={receipt}
        total={<CountingEuros euros={receipt.euros} startDelay={base + TICKET_COUNT_AT} style={bigStyle} onLanded={onLanded} />}
        stamp={landed === receipt.euros ? <Stamp key={receipt.euros} /> : null}
      />
    </Animated.View>
  )
})

export const PriceStep: FC<StepProps> = ({ draft, update, next }) => {
  const receipt = wasteReceipt(draft.abandoned, draft.productPrice)
  // Montant sur lequel le tampon est tombé, et la promesse (une fois dite, elle reste).
  const [landed, setLanded] = useState<number | null>(null)
  const [promised, setPromised] = useState(false)
  const onLanded = (euros: number) => {
    setLanded(euros)
    setPromised(true)
  }
  return (
    <StepLayout footer={<PrimaryButton label="Continuer" onPress={next} disabled={!draft.productPrice} />}>
      <PerleBubble>{PRICE_QUESTION}</PerleBubble>
      <Gap h={14} />
      <Cascade from="pop" step={60} style={styles.grid} itemStyle={styles.gridItem}>
        {PRICE_OPTIONS.map((o, i) => (
          <PriceTag
            key={o.value}
            label={o.label}
            level={PRICE_LEVELS[i]}
            selected={draft.productPrice === o.value}
            onPress={() => {
              // Le tampon se lève tout de suite, il retombera à la fin du nouveau compte.
              if (draft.productPrice !== o.value) setLanded(null)
              update({ productPrice: o.value })
            }}
          />
        ))}
      </Cascade>
      <Gap h={16} />
      <TicketSlot receipt={receipt} landed={landed} onLanded={onLanded} />
      <ReactionSlot text={promised ? PRICE_PROMISE : null} candidates={[PRICE_PROMISE]} delay={PROMISE_AFTER_STAMP} />
    </StepLayout>
  )
}

// ── C : depuis quand (12/12/2026) ────────────────────────────────────────
//
// Une frise du temps : quatre points reliés par un rail. Choisir une durée
// remplit le rail en rose depuis le haut jusqu'à elle ; plus ça dure, plus le
// trait est long, et chaque point franchi donne un petit tap. Les positions des
// points sont MESURÉES (onLayout) : une ligne qui passe sur deux lignes de texte
// ne décale rien.

const SINCE_RAIL_W = 3
const SINCE_ROW_STEP = 70
const SINCE_FILL_EASE = Easing.out(Easing.quad)
/** Durée du remplissage jusqu'au point `idx` (le premier est atteint d'emblée). */
const sinceFillMs = (idx: number): number => (idx <= 0 ? 200 : 200 + 240 * idx)

const SinceRow: FC<{
  label: string
  selected: boolean
  /** Distance du point au premier point de la frise (null tant que non mesurée). */
  offset: number | null
  fill: SharedValue<number>
  on: SharedValue<number>
  haloDelay: number
  railWidth: number
  onPress: () => void
}> = ({ label, selected, offset, fill, on, haloDelay, railWidth, onPress }) => {
  const fit = useFit()
  const p = useSelectProgress(selected)
  const card = useCardColors(p)
  const dot = fitSize(16, fit)
  const size = fitFont(15.5, fit)
  const at = offset ?? 0
  const known = offset !== null
  const dotStyle = useAnimatedStyle(() => {
    // Le point s'allume quand le rose l'atteint (fondu sur les 6 derniers pixels).
    const reach = known ? Math.min(1, Math.max(0, (fill.value - at) / 6 + 1)) : 0
    const lit = on.value * reach
    return {
      backgroundColor: interpolateColor(lit, [0, 1], [SURFACE, ROSE]),
      borderColor: interpolateColor(lit, [0, 1], [BOX, ROSE]),
    }
  }, [at, known])
  return (
    <HapticPressable
      haptic={selected ? 'selection' : 'secondary'}
      pressScale={0.985}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      style={styles.sinceRow}
    >
      <View style={[styles.sinceRailCol, { width: railWidth }]}>
        <View style={{ width: dot, height: dot }}>
          {selected ? (
            <Animated.View
              entering={softScaleIn(haloDelay, 0.3, 340)}
              style={[styles.sinceHalo, { width: dot * 2, height: dot * 2, borderRadius: dot, top: -dot / 2, left: -dot / 2 }]}
            />
          ) : null}
          <Animated.View style={[styles.sinceDot, { width: dot, height: dot, borderRadius: dot / 2 }, dotStyle]} />
        </View>
      </View>
      <Animated.View
        style={[styles.sinceCard, { minHeight: fitSize(52, fit), paddingVertical: fitSize(10, fit) }, card]}
      >
        <Text style={[styles.sinceLabel, { fontSize: size, lineHeight: Math.round(size * 1.3) }, selected && styles.sinceLabelOn]}>
          {label}
        </Text>
      </Animated.View>
    </HapticPressable>
  )
}

const SinceTimeline = selfAnimated<FC<{ selected: SinceKey | undefined; onPick: (k: SinceKey) => void }>>(
  ({ selected, onPick }) => {
    const base = useRevealDelay()
    const fit = useFit()
    const reduce = useReducedMotion()
    const railWidth = fitSize(30, fit)
    // Milieu de chaque ligne, mesuré : c'est là que se trouve son point.
    const [centers, setCenters] = useState<(number | null)[]>(() => SINCE_OPTIONS.map(() => null))
    const first = centers[0]
    const pos = centers.map((c) => (c === null || first === null ? null : c - first))
    const measured = pos.every((c) => c !== null)
    const last = pos[pos.length - 1]
    const idx = SINCE_OPTIONS.findIndex((o) => o.key === selected)
    const fill = useSharedValue(0)
    const on = useSharedValue(0)
    const prevIdx = useRef(-1)
    // Arrivée avec une réponse (retour arrière) : le remplissage se rejoue après l'entrée des lignes.
    const [arrivalDelay] = useState(() => base + SINCE_OPTIONS.length * SINCE_ROW_STEP + 200)
    const picked = useRef(false)

    useEffect(() => {
      if (!measured) return
      const p = pos as number[]
      const from = prevIdx.current >= 0 ? p[prevIdx.current] : 0
      const to = idx >= 0 ? p[idx] : 0
      const duration = sinceFillMs(idx)
      const wait = picked.current ? 0 : arrivalDelay
      fill.value = withDelay(wait, withTiming(to, { duration, easing: SINCE_FILL_EASE, reduceMotion: RM }))
      on.value = withDelay(wait, withTiming(idx >= 0 ? 1 : 0, { duration: 180, reduceMotion: RM }))
      const timers: ReturnType<typeof setTimeout>[] = []
      if (!reduce && picked.current && to > from) {
        // Un petit tap à chaque point franchi : plus ça dure, plus ça tape.
        for (let j = Math.max(1, prevIdx.current + 1); j <= idx; j++) {
          const f = (p[j] - from) / (to - from)
          const t = 1 - Math.sqrt(Math.max(0, 1 - f)) // inverse de Easing.out(quad)
          timers.push(setTimeout(haptic.tick, Math.round(t * duration)))
        }
      }
      prevIdx.current = idx
      return () => timers.forEach(clearTimeout)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [idx, measured, centers])

    const fillStyle = useAnimatedStyle(() => ({ height: fill.value }))
    const onRowLayout = (i: number) => (e: LayoutChangeEvent) => {
      const { y, height } = e.nativeEvent.layout
      const mid = y + height / 2
      setCenters((prev) => {
        const old = prev[i]
        if (old !== null && Math.abs(old - mid) < 0.5) return prev
        return prev.map((v, k) => (k === i ? mid : v))
      })
    }
    const haloDelay = (picked.current ? 0 : arrivalDelay) + sinceFillMs(idx)

    return (
      <View style={{ gap: fitSize(10, fit) }}>
        {measured && first !== null && last !== null ? (
          <Animated.View
            entering={fade(base, 420)}
            pointerEvents="none"
            style={[styles.sinceTrack, { left: railWidth / 2 - SINCE_RAIL_W / 2, top: first, height: last }]}
          >
            <Animated.View style={[styles.sinceFill, fillStyle]} />
          </Animated.View>
        ) : null}
        {SINCE_OPTIONS.map((o, i) => (
          <Animated.View key={o.key} entering={fadeUp(base + i * SINCE_ROW_STEP, 16, 380)} onLayout={onRowLayout(i)}>
            <SinceRow
              label={o.label}
              selected={i === idx}
              offset={pos[i]}
              fill={fill}
              on={on}
              haloDelay={haloDelay}
              railWidth={railWidth}
              onPress={() => {
                picked.current = true
                onPick(o.key)
              }}
            />
          </Animated.View>
        ))}
      </View>
    )
  },
)

// ── C : déjà essayé (12/12/2026) ─────────────────────────────────────────
//
// « Depuis quand » et « déjà essayé » sur un seul écran depuis le 31/12/2026 :
// la première réponse se replie sur une ligne, la suite arrive dessous. Les deux
// donnent la phrase la plus forte de l'offre (`storyLine`).

const TRIED_ICONS: Record<TriedKey, IconName> = {
  pharmacie: 'medkit-outline',
  dermato: 'medical-outline',
  avis: 'star-half-outline',
  reseaux: 'phone-portrait-outline',
  cher: 'diamond-outline',
  rien: 'remove-circle-outline',
}

const TriedTile: FC<{ label: string; icon: IconName; selected: boolean; onPress: () => void }> = ({
  label,
  icon,
  selected,
  onPress,
}) => {
  const fit = useFit()
  const p = useSelectProgress(selected)
  const card = useCardColors(p)
  const size = fitFont(14.5, fit)
  return (
    <HapticPressable
      haptic={selected ? 'selection' : 'secondary'}
      pressScale={0.97}
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      style={styles.grow}
    >
      <Animated.View
        style={[styles.triedTile, { minHeight: fitSize(58, fit), paddingVertical: fitSize(8, fit), gap: fitSize(10, fit) }, card]}
      >
        <IconBadge icon={icon} progress={p} size={fitSize(34, fit)} />
        <Text
          style={[styles.triedLabel, { fontSize: size, lineHeight: Math.round(size * 1.28) }, selected && styles.triedLabelOn]}
          numberOfLines={2}
        >
          {label}
        </Text>
      </Animated.View>
    </HapticPressable>
  )
}

/** La première réponse, repliée : une ligne, qu'on peut rouvrir. */
const SinceFolded: FC<{ label: string; onChange: () => void }> = ({ label, onChange }) => {
  const fit = useFit()
  const size = fitFont(15.5, fit)
  return (
    <View style={[styles.folded, { paddingVertical: fitSize(12, fit) }]}>
      <Ionicons name="time-outline" size={Math.round(size * 1.35)} color={ROSE} />
      <Text style={[styles.foldedLabel, { fontSize: size }]} numberOfLines={1}>
        {label.charAt(0).toUpperCase() + label.slice(1)}
      </Text>
      <HapticPressable
        haptic="selection"
        onPress={onChange}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel="Changer ma réponse"
      >
        <Text style={[styles.foldedChange, { fontSize: fitFont(14.5, fit) }]}>Changer</Text>
      </HapticPressable>
    </View>
  )
}

/** Le temps de voir le rose arriver au point choisi, puis la question se replie. */
const FOLD_AFTER = 380

export const TriedStep: FC<StepProps> = ({ draft, update, next, firstName }) => {
  const tried = draft.tried ?? []
  const other = useOther({
    question: 'tried',
    value: draft.otherTried,
    onChange: (t) => update({ otherTried: t }),
    onOpen: () => update({ tried: tried.filter((k) => k !== 'rien') }),
  })
  const wrote = Boolean(otherText(draft.otherTried))
  const since = SINCE_OPTIONS.find((o) => o.key === draft.since)
  const [folded, setFolded] = useState(Boolean(since))
  const folding = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (folding.current) clearTimeout(folding.current)
    },
    [],
  )

  if (!folded || !since) {
    // Ses soucis à elle ou lui : « Tes boutons, ça dure depuis quand ? »
    const mines = CONCERN_OPTIONS.filter((c) => draft.concerns.includes(c.key)).map((c) => c.mine)
    return (
      <StepLayout key="depuis" footer={<PrimaryButton label="Continuer" onPress={() => setFolded(true)} disabled={!since} />}>
        <PerleBubble>{sinceQuestion(mines, firstName)}</PerleBubble>
        <Gap h={16} />
        <SinceTimeline
          selected={draft.since}
          onPick={(k) => {
            update({ since: k })
            if (folding.current) clearTimeout(folding.current)
            const idx = SINCE_OPTIONS.findIndex((o) => o.key === k)
            folding.current = setTimeout(() => setFolded(true), sinceFillMs(idx) + FOLD_AFTER)
          }}
        />
      </StepLayout>
    )
  }

  const pick = (key: TriedKey) => {
    if (key === 'rien') {
      other.close()
      update({ tried: tried.includes('rien') ? [] : ['rien'] })
      return
    }
    update({ tried: toggle(tried.filter((k) => k !== 'rien'), key) })
  }
  const candidates = [triedReaction(['rien']), triedReaction(['avis']), triedReaction(['avis', 'cher'])].filter(
    (t): t is string => Boolean(t),
  )
  return (
    <StepLayout key="essaye" footer={<PrimaryButton label="Continuer" onPress={next} disabled={tried.length === 0 && !wrote} />}>
      <SinceFolded label={since.since} onChange={() => setFolded(false)} />
      <Gap h={14} />
      <PerleBubble>{TRIED_QUESTION}</PerleBubble>
      <Gap h={14} />
      <Cascade from="pop" step={45} style={styles.grid} itemStyle={styles.gridItem}>
        {[
          ...TRIED_OPTIONS.map((o) => (
            <TriedTile
              key={o.key}
              label={o.label}
              icon={TRIED_ICONS[o.key]}
              selected={tried.includes(o.key)}
              onPress={() => pick(o.key)}
            />
          )),
          <TriedTile key="other" label={other.label} icon="create-outline" selected={other.open} onPress={other.toggle} />,
        ]}
      </Cascade>
      {other.field ? <Gap h={10} /> : null}
      {other.field}
      <ReactionSlot text={triedReaction(tried, wrote)} candidates={candidates} />
    </StepLayout>
  )
}

// ── A18 : cheveux ────────────────────────────────────────────────────────

const HAIR_NOTED = {
  ok: 'Parfait. Je le garde dans ton profil.',
  concerns: 'Noté. Je le garde dans ton profil.',
} as const

export const HairStep: FC<StepProps> = ({ draft, update, next, firstName }) => {
  const other = useOther({
    question: 'hair',
    value: draft.hairOther,
    onChange: (t) => update({ hairOther: t }),
    onOpen: () => update({ hairOk: false }),
  })
  const pick = (key: HairConcern | 'ok') => {
    if (key === 'ok') {
      other.close()
      update({ hair: [], hairOk: !draft.hairOk })
      return
    }
    update({ hair: toggle(draft.hair, key), hairOk: false })
  }
  const answered = draft.hair.length > 0 || draft.hairOk || Boolean(otherText(draft.hairOther))
  return (
    <StepLayout
      footer={
        <>
          <PrimaryButton label="Continuer" onPress={next} disabled={!answered} />
          <TextLink label="Passer" onPress={next} />
        </>
      }
    >
      <Eyebrow>TES CHEVEUX</Eyebrow>
      <PerleBubble>{`Tes cheveux${firstName ? `, ${firstName}` : ''}, ils sont plutôt comment ?`}</PerleBubble>
      <Gap h={16} />
      <Cascade from="pop" step={45} style={styles.chips}>
        {[
          ...HAIR_OPTIONS.map((h) => (
            <Chip
              key={h.key}
              label={h.label}
              selected={h.key === 'ok' ? Boolean(draft.hairOk) : draft.hair.includes(h.key)}
              onPress={() => pick(h.key)}
            />
          )),
          <Chip key="other" label={other.label} selected={other.open} onPress={other.toggle} />,
        ]}
      </Cascade>
      {other.field ? <Gap h={12} /> : null}
      {other.field}
      {answered ? (
        <Animated.View entering={fadeUp(0, 12, 320)} style={styles.noted}>
          <Animated.View entering={softScaleIn(120, 0.6, 240)} style={styles.notedDot}>
            <Ionicons name="checkmark" size={13} color={colors.surface} />
          </Animated.View>
          <Text style={styles.notedText}>{draft.hairOk ? HAIR_NOTED.ok : HAIR_NOTED.concerns}</Text>
        </Animated.View>
      ) : (
        <Reserved>
          <View style={styles.noted}>
            <View style={styles.notedDot} />
            <Text style={styles.notedText}>{longest(Object.values(HAIR_NOTED))}</Text>
          </View>
        </Reserved>
      )}
    </StepLayout>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  reserved: { opacity: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  gridItem: { width: '48.5%' },
  nameInput: {
    height: 60,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: colors.rose,
    backgroundColor: colors.surface,
    paddingHorizontal: 24,
    fontFamily: fontFamilies.regular,
    fontSize: 19,
    color: colors.ink,
  },
  // Écrans de qualification (12/12/2026). Fond et liseré des cartes : animés
  // (`useCardColors`), même épaisseur cochée ou non.
  center: { alignItems: 'center', justifyContent: 'center' },
  grow: { flexGrow: 1 },
  ghost: { opacity: 0 },
  badge: { alignItems: 'center', justifyContent: 'center' },
  checkSquare: { borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  painCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: 1.5,
    paddingHorizontal: 14,
  },
  painTexts: { flex: 1, gap: 2 },
  painTitle: { fontFamily: fontFamilies.semiBold, color: colors.ink },
  painSub: { fontFamily: fontFamilies.regular, color: colors.inkMuted },

  priceTag: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    borderWidth: 1.5,
    paddingHorizontal: 10,
  },
  coins: { fontFamily: fontFamilies.bold, letterSpacing: 2, textAlign: 'center' },
  coinOn: { color: colors.rose },
  coinOff: { color: colors.gray300 },
  priceLabel: { fontFamily: fontFamilies.medium, color: colors.ink, textAlign: 'center' },
  priceLabelOn: { fontFamily: fontFamilies.semiBold, color: colors.roseDeep },
  ticket: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
  },
  ticketHead: {
    fontFamily: fontFamilies.semiBold,
    letterSpacing: 1.8,
    color: colors.inkMuted,
    textAlign: 'center',
    paddingHorizontal: 18,
  },
  ticketLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 18,
  },
  ticketItem: { flex: 1, fontFamily: fontFamilies.regular, color: colors.ink },
  ticketUnit: { fontFamily: fontFamilies.semiBold, color: colors.ink, fontVariant: ['tabular-nums'] },
  perforation: { justifyContent: 'center', paddingHorizontal: 16 },
  /** Demi-disque couleur du fond, posé sur le liseré : le ticket a l'air prédécoupé. */
  notch: { position: 'absolute', backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  notchLeft: { left: -1, borderLeftWidth: 0 },
  notchRight: { right: -1, borderRightWidth: 0 },
  ticketTotal: { alignItems: 'center', paddingHorizontal: 18 },
  ticketPrefix: { fontFamily: fontFamilies.semiBold, letterSpacing: 1.6, color: colors.inkMuted },
  ticketBig: {
    fontFamily: fontFamilies.bold,
    color: colors.rose,
    letterSpacing: -1.5,
    fontVariant: ['tabular-nums'],
  },
  countLayer: { position: 'absolute', top: 0, left: 0, right: 0, textAlign: 'right' },
  ticketCaption: { fontFamily: fontFamilies.regular, color: colors.inkMuted },
  stampHost: { position: 'absolute' },
  stamp: {
    borderWidth: 2.5,
    borderColor: colors.rating.rouge.DEFAULT,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 1,
    transform: [{ rotate: '-12deg' }],
  },
  stampText: { fontFamily: fontFamilies.bold, letterSpacing: 2, color: colors.rating.rouge.DEFAULT },

  sinceRow: { flexDirection: 'row', alignItems: 'center' },
  sinceRailCol: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  sinceDot: { borderWidth: 2 },
  sinceHalo: { position: 'absolute', backgroundColor: colors.roseSoft },
  sinceTrack: {
    position: 'absolute',
    width: SINCE_RAIL_W,
    borderRadius: SINCE_RAIL_W,
    backgroundColor: colors.gray200,
    overflow: 'hidden',
  },
  sinceFill: { width: '100%', borderRadius: SINCE_RAIL_W, backgroundColor: colors.rose },
  sinceCard: { flex: 1, justifyContent: 'center', borderRadius: 18, borderWidth: 1.5, paddingHorizontal: 16 },
  sinceLabel: { fontFamily: fontFamilies.regular, color: colors.ink },
  sinceLabelOn: { fontFamily: fontFamilies.semiBold, color: colors.roseDeep },

  triedTile: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1.5,
    paddingHorizontal: 10,
  },
  triedLabel: { flex: 1, fontFamily: fontFamilies.regular, color: colors.ink },
  triedLabelOn: { fontFamily: fontFamilies.medium, color: colors.roseDeep },
  folded: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 18,
    backgroundColor: colors.roseSoft,
    paddingHorizontal: 16,
  },
  foldedLabel: { flex: 1, fontFamily: fontFamilies.semiBold, color: colors.ink },
  foldedChange: { fontFamily: fontFamilies.semiBold, color: colors.roseDeep },
  goalSection: { marginTop: 18, gap: 10 },
  sectionLabel: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12,
    letterSpacing: 1.6,
    color: colors.inkLight,
    textAlign: 'center',
  },
  explain: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 18,
    padding: 16,
    borderRadius: 16,
    backgroundColor: colors.roseSoft,
  },
  explainIcon: { marginTop: 1 },
  explainTitle: { fontFamily: fontFamilies.semiBold, fontSize: 15, color: colors.roseDeep, marginBottom: 2 },
  explainText: { fontFamily: fontFamilies.regular, fontSize: 15, lineHeight: 21, color: colors.ink },
  chosenRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chosenChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.roseSoft,
    borderWidth: 1.5,
    borderColor: colors.rose,
    borderRadius: 999,
    paddingLeft: 14,
    paddingRight: 10,
    paddingVertical: 8,
  },
  chosenText: { fontFamily: fontFamilies.medium, fontSize: 14.5, color: colors.roseDeep },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 56,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.rose,
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
  },
  searchInput: { flex: 1, fontFamily: fontFamilies.regular, fontSize: 16, color: colors.ink, paddingVertical: 12 },
  suggestions: {
    marginTop: 8,
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  suggestionName: { fontFamily: fontFamilies.semiBold, fontSize: 15, color: colors.ink },
  suggestionInci: { fontFamily: fontFamilies.regular, fontSize: 13, color: colors.inkMuted, marginTop: 1 },
  addDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.rose,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noMatch: { fontFamily: fontFamilies.regular, fontSize: 13.5, color: colors.inkMuted, marginTop: 8, textAlign: 'center' },
  shelfBadge: {
    backgroundColor: colors.gray100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noted: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 18, justifyContent: 'center' },
  notedDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.rose,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notedText: { fontFamily: fontFamilies.regular, fontSize: 15, color: colors.ink, flexShrink: 1 },
})
