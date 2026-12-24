/**
 * OnboardingPaywall (A21) : LE paywall de l'app. Né pour la fin d'onboarding
 * « Le diagnostic de Perle » ; depuis le 28/09/2026 c'est aussi lui que rend
 * /offre partout (pastille crédits, crédits épuisés, profil, menu).
 *
 * Personnalisé avec le profil qui vient d'être écrit (prénom, peau, soucis,
 * ingrédients évités) et bâti sur la même logique d'achat que /offre
 * (`usePaywallCheckout`). Règles tenues :
 *   - « Plus tard » visible dès l'arrivée pour les comptes d'avant le 12/12/2026.
 *     Hard paywall pour les autres (sans `onLater`) : pas de sortie sans payer,
 *     pas de tableau, déconnexion et suppression du compte en bas ;
 *   - à la place du tableau, le hard paywall montre « Ton diagnostic »
 *     (12/12/2026, `lib/onboarding/paywallDiagnostic`) : SON produit scanné et
 *     son score, les euros perdus cette année posés à côté du prix, ce qui
 *     change pour elle, puis ce que Premium débloque. Chiffres tirés de ses
 *     réponses, du magasin ou de `credit_tiers`, jamais inventés ; chaque bloc
 *     s'efface quand sa donnée manque ;
 *   - prix, durée, renouvellement et liens légaux lisibles avant l'achat
 *     (Apple 3.1.2). Formules, bouton et liens sont FIXÉS en bas (visibles sans
 *     défiler) ; le texte complet de renouvellement clôt la zone qui défile ;
 *   - aucun prix barré : l'économie se lit en pourcentage ;
 *   - essai gratuit de l'annuel, de retour le 24/12/2026 (choix de Brian ; retiré
 *     du 31/10 au 24/12) : affiché SEULEMENT si le magasin l'accorde à cette
 *     personne (`labels.trial`, `labels.yearlyTrial`). Alors, et alors seulement :
 *     badge « 3 jours gratuits », prix annuel en grand sur la carte (plus le prix
 *     par jour : Apple 3.1.2 veut le montant prélevé plus visible que tout calcul),
 *     bouton « Commencer mes 3 jours gratuits », et dessous « puis 59,99 € par an »
 *     avec le jour du premier paiement. Le mur reste dur : l'essai passe par le
 *     magasin, il n'y a toujours pas d'accès sans abonnement ;
 *   - formules sur le modèle validé par Brian le 10/11/2026 : l'annuel en haut,
 *     présélectionné, badge « Économise XX % », prix ramené à la journée à
 *     droite, montant facturé par an en clair (le montant prélevé reste le
 *     plus lisible, Apple 3.1.2) ; le mensuel dessous, « Sans engagement ».
 *     Pourcentage et prix calculés sur les packages RevenueCat, jamais écrits ;
 *   - le tableau Gratuit / Premium (28/09/2026, sur le modèle de MemoryPilot)
 *     ne met AUCUNE croix mensongère : aucune fonction n'est réservée à
 *     Premium, la différence est le nombre de crédits IA. Les chiffres sont
 *     lus en direct dans `credit_tiers` (`useCreditTiers`), et une note dit
 *     que les crédits sont partagés entre les fonctions.
 */

import { useEffect, useRef, useState, type FC } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import Animated, { useAnimatedProps, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'
import Svg, { Circle } from 'react-native-svg'
import { LinearGradient } from 'expo-linear-gradient'
import { StatusBar } from 'expo-status-bar'

import { colors } from '@/constants/colors'
import { shadows } from '@/constants/shadows'
import { fontFamilies } from '@/constants/typography'
import { useProfile } from '@/hooks/useProfile'
import { STORE_NAME, type usePaywallCheckout } from '@/hooks/usePaywallCheckout'
import { type ProfileGoal, type SkinConcern, type SkinTypeFace } from '@/lib/skin/profile'
import { CATALOG_SIZE_LABEL, RESTRICTION_OPTIONS, withoutLabel } from '@/lib/onboarding/content'
import { buildPaywallPromise } from '@/lib/onboarding/paywallPromise'
import {
  buildPaywallDiagnostic,
  splitChange,
  type DiagnosticMoney,
  type DiagnosticProduct,
  type PaywallDiagnostic,
  type UnlockKey,
} from '@/lib/onboarding/paywallDiagnostic'
import { trackPaywall, type PaywallSource } from '@/lib/analytics/funnel'
import { getPermissionStatus } from '@/lib/notifications/scheduler'
import type { TrialOffer } from '@/lib/paywall/prices'
import { periodLabel, useCreditTiers } from '@/hooks/useCreditTiers'
import { Image } from 'expo-image'
import { LegalModal, type LegalDoc } from '@/components/legal/LegalModal'
import { PressableScale, StaggerItem, useCountUp } from '@/components/design/motion'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'

const LAUREL_L = require('../../../assets/images/onboarding/laurel-left.webp')
const LAUREL_R = require('../../../assets/images/onboarding/laurel-right.webp')
const PERLE = require('../../../assets/images/onboarding/perle.webp')
import { FLOW_MAX_WIDTH, PERLE_AVATAR, PrimaryButton } from '@/components/onboarding/flow/ui'
import { EASE_OUT, RM, fadeUp } from '@/components/onboarding/flow/motion'

/** Fond crème réservé à l'offre Premium (règle du design system). */
export const PREMIUM_CREAM = '#FDF6EC'
/**
 * En-tête sombre (03/11/2026) : nuit prune qui démarque la promesse du
 * tableau et des formules, restés sur crème. Pas de violet (`accent` fait « IA »).
 */
export const PAYWALL_NIGHT = '#1A1219'
const NIGHT_GRADIENT = ['#120D12', '#2A1520'] as const
/** Rose éclairci : `rose` pur manque de contraste sur la nuit. */
const ROSE_ON_NIGHT = '#FB7185'
const PRIX_INCONNU = '…'
/** En dessous (en dp), les formules du hard paywall se resserrent. */
const COMPACT_HEIGHT = 740
/** Espace insécable : « 50 % » ne se coupe jamais. */
const NBSP = String.fromCharCode(0xa0)
/** « 27 décembre », « 3 jours » : jamais coupés en fin de ligne. */
const nb = (t: string) => t.replace(/ /g, NBSP)

type Cell = { kind: 'check' } | { kind: 'infinite' } | { kind: 'text'; value: string }

interface Row {
  label: string
  free: Cell
  premium: Cell
  strong?: boolean
}

const CHECK: Cell = { kind: 'check' }
const txt = (value: string): Cell => ({ kind: 'text', value })

/** Lignes du tableau, construites sur les VRAIS quotas de crédits. */
function buildRows(
  tiers: ReturnType<typeof useCreditTiers>['data'],
): { rows: Row[]; note: string | null } {
  const free = tiers?.free
  const prem = tiers?.premium
  const routine: Row = { label: 'Routine, historique et fiches ingrédients', free: CHECK, premium: CHECK }
  if (!free || !prem) {
    return {
      rows: [
        routine,
        { label: 'Fonctions IA personnalisées', free: txt('Limitées'), premium: txt('Étendues'), strong: true },
      ],
      note: null,
    }
  }
  const same = free.period === prem.period
  const per = same ? periodLabel(free.period) : ''
  // « Scan personnalisé » = l'analyse « pour toi » d'un produit (3 blocs IA),
  // 1 crédit IA. Le scan simple reste gratuit et illimité (voir analyser) : on
  // n'affiche donc pas de limite sur « scanner », seulement sur la version
  // personnalisée, qui consomme réellement des crédits.
  const rows: Row[] = [
    {
      label: 'Scan personnalisé',
      free: txt(same ? `${free.amount}` : `${free.amount} ${periodLabel(free.period)}`),
      premium: txt(same ? `${prem.amount}` : `${prem.amount} ${periodLabel(prem.period)}`),
    },
    routine,
  ]
  rows.push({
    label: `Crédits IA${per ? ` ${per}` : ''}`,
    free: txt(same ? `${free.amount}` : `${free.amount} ${periodLabel(free.period)}`),
    premium: txt(same ? `${prem.amount}` : `${prem.amount} ${periodLabel(prem.period)}`),
    strong: true,
  })
  if (!same) return { rows, note: null }
  rows.push(
    { label: 'Questions au Beauty Advisor', free: txt(`${free.amount}`), premium: txt(`${prem.amount}`) },
    {
      label: 'Couverture de tes objectifs',
      free: txt(`${Math.floor(free.amount / 3)}`),
      premium: txt(`${Math.floor(prem.amount / 3)}`),
    },
  )
  return {
    rows,
    note: `Chiffres ${per}. Les crédits IA sont partagés entre ces fonctions : 1 par scan personnalisé ou question, 3 pour la couverture des objectifs.`,
  }
}

const CellView: FC<{ cell: Cell; premium: boolean; strong?: boolean }> = ({ cell, premium, strong }) => {
  if (cell.kind === 'check') {
    return <Ionicons name="checkmark" size={20} color={premium ? colors.success : colors.inkMuted} />
  }
  if (cell.kind === 'infinite') {
    return <Text style={[styles.cellInf, { color: premium ? colors.success : colors.inkMuted }]}>∞</Text>
  }
  return (
    <Text style={[styles.cellText, premium && styles.cellTextPremium, strong && premium && styles.cellTextStrong]}>
      {cell.value}
    </Text>
  )
}

const COL_W = 92

const ComparisonTable: FC<{ rows: Row[] }> = ({ rows }) => (
  <View style={styles.table}>
    <View style={styles.freeCol} pointerEvents="none" />
    <View style={styles.premiumCol} pointerEvents="none" />
    <View style={[styles.tRow, styles.tHead]}>
      <View style={styles.tLabelCell} />
      <View style={styles.tCell}>
        <Text style={styles.freeHead}>GRATUIT</Text>
      </View>
      <View style={styles.tCell}>
        <View style={styles.premiumHead}>
          <Text style={styles.premiumHeadText}>PREMIUM</Text>
        </View>
      </View>
    </View>
    {rows.map((r) => (
      <View
        key={r.label}
        style={[styles.tRow, styles.tDivider]}
        accessible
        accessibilityLabel={`${r.label} : gratuit ${describe(r.free)}, Premium ${describe(r.premium)}`}
      >
        <View style={styles.tLabelCell}>
          <Text style={[styles.tLabel, r.strong && styles.tLabelStrong]}>{r.label}</Text>
        </View>
        <View style={styles.tCell}>
          <CellView cell={r.free} premium={false} strong={r.strong} />
        </View>
        <View style={styles.tCell}>
          <CellView cell={r.premium} premium strong={r.strong} />
        </View>
      </View>
    ))}
  </View>
)

function describe(c: Cell): string {
  if (c.kind === 'check') return 'inclus'
  if (c.kind === 'infinite') return 'illimité'
  return c.value
}

// ── Hard paywall : « Ton diagnostic » (12/12/2026) ───────────────────────

type Tone = NonNullable<DiagnosticProduct['tone']>

/** Couleurs de notation, comme l'écran du score de compatibilité. */
const TONE: Record<Tone, { fg: string; bg: string }> = {
  vert: { fg: colors.rating.vert.DEFAULT, bg: colors.rating.vert.bg },
  jaune: { fg: colors.rating.jaune.DEFAULT, bg: colors.rating.jaune.bg },
  orange: { fg: colors.rating.orange.DEFAULT, bg: colors.rating.orange.bg },
  rouge: { fg: colors.rating.rouge.DEFAULT, bg: colors.rating.rouge.bg },
}

const UNLOCK_ICON: Record<Exclude<UnlockKey, 'advisor'>, keyof typeof Ionicons.glyphMap> = {
  compat: 'pie-chart-outline',
  scan: 'barcode-outline',
  alerts: 'shield-checkmark-outline',
  routine: 'layers-outline',
  compare: 'git-compare-outline',
}

const RING = 68
const RING_STROKE = 7
const RING_AT = 450
const RING_MS = 1200

const AnimatedCircle = Animated.createAnimatedComponent(Circle)

/** Petit anneau du score : se remplit en douceur pendant que le chiffre compte. */
const DiagRing: FC<{ score: number; color: string }> = ({ score, color }) => {
  const r = (RING - RING_STROKE) / 2
  const c = 2 * Math.PI * r
  const progress = useSharedValue(0)
  const shown = useCountUp(score, score, RING_MS, RING_AT)
  useEffect(() => {
    progress.value = withDelay(RING_AT, withTiming(score / 100, { duration: RING_MS, easing: EASE_OUT, reduceMotion: RM }))
  }, [progress, score])
  const arc = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - progress.value) }))
  return (
    <View style={styles.ring}>
      <Svg width={RING} height={RING} style={styles.ringSvg}>
        <Circle cx={RING / 2} cy={RING / 2} r={r} stroke={colors.gray200} strokeWidth={RING_STROKE} fill="none" />
        <AnimatedCircle
          cx={RING / 2}
          cy={RING / 2}
          r={r}
          stroke={color}
          strokeWidth={RING_STROKE}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={[c, c]}
          animatedProps={arc}
        />
      </Svg>
      <Text style={styles.ringNum}>
        {shown}
        <Text style={styles.ringPct}>%</Text>
      </Text>
    </View>
  )
}

/** Le produit scanné pendant le parcours, noté pour elle. */
const DiagProduct: FC<{ product: DiagnosticProduct }> = ({ product }) => {
  const tone = product.tone ? TONE[product.tone] : null
  const a11y = [
    'Ton premier scan',
    product.brand,
    product.name,
    product.score !== null ? `score de compatibilité ${product.score} sur 100` : null,
    product.label,
    product.watchLine,
  ]
    .filter(Boolean)
    .join(', ')
  return (
    <View style={styles.diagProduct} accessible accessibilityLabel={a11y}>
      {product.score !== null && tone ? (
        <DiagRing score={product.score} color={tone.fg} />
      ) : (
        <View style={styles.diagIcon}>
          <Ionicons name="scan-outline" size={28} color={colors.rose} />
        </View>
      )}
      <View style={styles.flex}>
        <Text style={styles.diagKicker}>TON PREMIER SCAN</Text>
        {product.brand ? (
          <Text style={styles.diagBrand} numberOfLines={1}>
            {product.brand}
          </Text>
        ) : null}
        <Text style={styles.diagName} numberOfLines={2}>
          {product.name}
        </Text>
        {product.label ? (
          <View style={[styles.diagChip, { backgroundColor: tone?.bg ?? colors.gray100 }]}>
            <Text style={[styles.diagChipText, { color: tone?.fg ?? colors.inkMuted }]}>{product.label}</Text>
          </View>
        ) : null}
        {product.watchLine ? (
          <View style={styles.diagWatch}>
            <Ionicons name="alert-circle" size={16} color={colors.rating.orange.DEFAULT} />
            <Text style={styles.diagWatchText}>{product.watchLine}</Text>
          </View>
        ) : null}
      </View>
    </View>
  )
}

/** Les euros perdus, posés à côté du prix de Premium : deux chiffres, aucune conclusion à sa place. */
const DiagMoney: FC<{ money: DiagnosticMoney }> = ({ money }) => (
  <View
    style={styles.money}
    accessible
    accessibilityLabel={[
      `Environ ${money.euros} euros ${money.caption}`,
      money.premium ? `${money.premium.value} ${money.premium.caption}` : null,
    ]
      .filter(Boolean)
      .join('. ')}
  >
    <View style={[styles.moneyTile, styles.moneyLost]}>
      <Text style={styles.moneyLostAmount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {money.amount}
      </Text>
      <Text style={styles.moneyLostCaption}>{money.caption}</Text>
    </View>
    {money.premium ? (
      <View style={[styles.moneyTile, styles.moneyPremium]}>
        <Text style={styles.moneyPremiumAmount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {money.premium.value}
        </Text>
        <Text style={styles.moneyPremiumCaption}>{money.premium.caption}</Text>
      </View>
    ) : null}
  </View>
)

const SectionTitle: FC<{ children: string }> = ({ children }) => (
  <Text style={styles.sectionTitle} accessibilityRole="header">
    {children}
  </Text>
)

/**
 * Remplace le tableau dans le hard paywall : sa douleur et son résultat
 * (produit, euros), puis la solution (ce qui change, ce qui se débloque).
 */
const HardDiagnostic: FC<{ diag: PaywallDiagnostic }> = ({ diag }) => {
  const { product, money, changes, unlocks, creditsNote } = diag
  let i = 0
  return (
    <>
      {product || money ? (
        <StaggerItem index={i++} step={90}>
          <SectionTitle>TON DIAGNOSTIC</SectionTitle>
          <View style={styles.card}>
            {product ? <DiagProduct product={product} /> : null}
            {product && money ? <View style={styles.cardDivider} /> : null}
            {money ? <DiagMoney money={money} /> : null}
          </View>
        </StaggerItem>
      ) : null}

      {changes.length > 0 ? (
        <StaggerItem index={i++} step={90}>
          <SectionTitle>{diag.changesTitle}</SectionTitle>
          <View style={styles.changes}>
            {changes.map((t) => {
              const { head, tail } = splitChange(t)
              return (
                <View key={t} style={styles.changeRow} accessible accessibilityLabel={tail ? `${head}. ${tail}` : head}>
                  <View style={styles.changeDot}>
                    <Ionicons name="checkmark" size={15} color={colors.surface} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.changeHead}>{head}</Text>
                    {tail ? <Text style={styles.changeTail}>{tail}</Text> : null}
                  </View>
                </View>
              )
            })}
          </View>
        </StaggerItem>
      ) : null}

      <StaggerItem index={i++} step={90}>
        <SectionTitle>CE QUE TU DÉBLOQUES</SectionTitle>
        <View style={[styles.card, styles.unlockCard]}>
          {unlocks.map((u, n) => (
            <View
              key={u.key}
              style={[styles.unlockRow, n > 0 && styles.unlockDivider]}
              accessible
              accessibilityLabel={`${u.title}. ${u.sub}`}
            >
              <View style={styles.unlockIcon}>
                {u.key === 'advisor' ? (
                  <Image source={PERLE_AVATAR} style={styles.unlockAvatar} contentFit="cover" />
                ) : (
                  <Ionicons name={UNLOCK_ICON[u.key]} size={20} color={colors.rose} />
                )}
              </View>
              <View style={styles.flex}>
                <Text style={styles.unlockTitle}>{u.title}</Text>
                <Text style={styles.unlockSub}>{u.sub}</Text>
              </View>
            </View>
          ))}
          {creditsNote ? <Text style={styles.unlockNote}>{creditsNote}</Text> : null}
        </View>
      </StaggerItem>
    </>
  )
}

/**
 * Ce que le paywall affiche de la personne. Sans compte (paywall du parcours
 * invité), ça vient des réponses du parcours ; sinon, du profil enregistré.
 */
export interface PaywallPerson {
  firstName: string | null
  skinTypeFace?: SkinTypeFace
  concerns: readonly SkinConcern[]
  goals: readonly ProfileGoal[]
  restrictionFamilies: readonly string[]
  /** Trace du parcours, même forme que `preferences.onboarding`. */
  onboarding?: unknown
}

interface Props {
  checkout: ReturnType<typeof usePaywallCheckout>
  /**
   * « Plus tard ». ABSENT = hard paywall (12/12/2026, `lib/paywall/hardPaywall`) :
   * aucune sortie sans payer, pas de tableau Gratuit / Premium (il n'y a pas de
   * formule gratuite pour ces comptes), et `account` ou `onSignIn` est fourni.
   */
  onLater?: () => void
  /** Hard paywall : déconnexion et suppression du compte (Apple 5.1.1 v). */
  account?: { onSignOut: () => void; onDelete: () => void }
  /** Paywall du parcours, avant le compte : « J'ai déjà un compte ». */
  onSignIn?: () => void
  /** Réponses du parcours invité ; absent = lire le profil enregistré. */
  person?: PaywallPerson
  /** Rendu dans le parcours, qui gère déjà la zone sûre du haut. */
  embedded?: boolean
}

export const OnboardingPaywall: FC<Props> = ({ checkout, onLater, account, onSignIn, person, embedded = false }) => {
  const hard = !onLater
  // Petit écran (iPhone SE) : le pied fixe prenait 60 % de la hauteur et cachait
  // « Ton diagnostic ». Formules resserrées, prix et durée restent lisibles.
  const { height: windowHeight } = useWindowDimensions()
  const compact = hard && windowHeight < COMPACT_HEIGHT
  const profile = useProfile()
  const firstName = person ? person.firstName : profile.firstName
  // Affiché en tête de titre : « brian » tapé au clavier devient « Brian ».
  const name = firstName?.trim() ? firstName.trim().charAt(0).toUpperCase() + firstName.trim().slice(1) : null
  const skin = person
    ? { skinTypeFace: person.skinTypeFace, concerns: [...person.concerns] }
    : profile.skin
  const restrictions = person ? { families: [...person.restrictionFamilies] } : profile.restrictions
  const { data: tiers } = useCreditTiers()
  const { rows, note } = buildRows(tiers)
  const [legalDoc, setLegalDoc] = useState<LegalDoc | null>(null)

  const {
    monthly,
    yearly,
    selected,
    setSelected,
    isLoadingPrices,
    isPurchasing,
    isFallbackPrice,
    diagnostic,
    retrying,
    labels,
    handlePurchase,
    handleRestore,
  } = checkout

  const insets = useSafeAreaInsets()

  const avoided = RESTRICTION_OPTIONS.filter((o) => o.families.some((f) => restrictions.families.includes(f)))

  // Promesse bâtie sur le profil que le parcours vient d'écrire.
  const promise = buildPaywallPromise({
    name,
    skinTypeFace: skin.skinTypeFace,
    concerns: skin.concerns ?? [],
    goals: (person ? person.goals : profile.skin.goals) ?? [],
    without: withoutLabel(avoided.map((o) => o.short)),
  })

  // Hard paywall : « Ton diagnostic » à la place du tableau. La trace du
  // parcours (`preferences.onboarding`) n'existe qu'avec un compte ; un prix
  // indicatif (magasin muet) n'est jamais comparé aux euros perdus.
  const prefs = profile.profile?.preferences as unknown as Record<string, unknown> | null | undefined
  const diag = hard
    ? buildPaywallDiagnostic({
        onboarding: person ? person.onboarding : prefs?.onboarding,
        yearlyPerDay: isFallbackPrice ? null : labels.yearlyPerDay,
        yearlyPrice: isFallbackPrice ? null : labels.yearlyPrice,
        fallbackGoals: promise.pills,
        avoided: avoided.map((o) => o.alert),
        premiumCredits: tiers?.premium
          ? { amount: tiers.premium.amount, per: periodLabel(tiers.premium.period) }
          : null,
      })
    : null
  // Objectifs déjà repris dans le diagnostic (aucune situation cochée) : pas en double plus bas.
  const pillsShownAbove = !!diag && !diag.changesFromPains && diag.changes.length > 0

  // « Vu » = resté affiché une seconde : sur /offre, l'offre peut apparaître un
  // instant avant que le profil d'un abonné soit lu.
  const source: PaywallSource = onSignIn ? 'onboarding' : account ? 'locked' : 'app'
  const seen = useRef<{ source: PaywallSource; trial: boolean | null }>({ source, trial: null })
  seen.current = { source, trial: isLoadingPrices ? null : labels.yearlyTrial !== null }
  useEffect(() => {
    const t = setTimeout(() => trackPaywall('paywall_viewed', seen.current), 1000)
    return () => clearTimeout(t)
  }, [])

  // « On te rappelle » n'est promis que si on peut vraiment notifier.
  const [canNotify, setCanNotify] = useState(false)
  useEffect(() => {
    void getPermissionStatus().then((status) => setCanNotify(status === 'granted'))
  }, [])

  const buy = async () => {
    await handlePurchase()
  }

  const yearlyPrice = labels.yearlyPrice ?? PRIX_INCONNU
  const monthlyPrice = labels.monthlyPrice ?? PRIX_INCONNU
  // Essai seulement si le magasin l'accorde à cette personne, pour cette formule.
  const { trial, yearlyTrial } = labels
  const cta = isFallbackPrice ? 'Recharger les tarifs' : trial ? trial.cta : 'Prendre soin de ma peau'

  return (
    <SafeAreaView style={styles.safe} edges={[]}>
      <StatusBar style="light" />
      {/* « Plus tard » reste fixe (Apple 3.1.1) ; l'en-tête sombre défile dessous. */}
      {onLater ? (
        <View style={[styles.topBar, { paddingTop: (embedded ? 0 : insets.top) + 6 }]}>
          <Pressable
            onPress={() => {
              trackPaywall('paywall_dismissed', {})
              onLater()
            }}
            haptic="secondary"
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Plus tard"
          >
            <Text style={styles.later}>Plus tard</Text>
          </Pressable>
        </View>
      ) : null}
      {/* Sans « Plus tard », le contenu passait sous l'heure et la batterie
          (icônes blanches sur crème) : bandeau nuit fixe, invisible au repos. */}
      {hard && !embedded ? (
        <View style={[styles.statusStrip, { height: insets.top }]} pointerEvents="none" />
      ) : null}
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Nuit prolongée au-dessus : le rebond iOS ne découvre jamais de crème. */}
        <View style={styles.overscroll} pointerEvents="none" />
        {/* En-tête sombre (03/11/2026) : Perle et la promesse. */}
        {/* Sans « Plus tard » (hard paywall), rien ne réserve la zone sûre du
            haut : l'en-tête la prend lui-même, sinon Perle passe sous l'encoche. */}
        <LinearGradient
          colors={NIGHT_GRADIENT}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[styles.hero, !onLater && { paddingTop: (embedded ? 0 : insets.top) + 18 }]}
        >
          <View style={styles.column}>
            {/* Perle à gauche, la promesse à droite, sur la même ligne. */}
            <Animated.View entering={fadeUp(0)} style={styles.heroHead}>
              <Image source={PERLE} style={styles.perle} contentFit="contain" />
              <Text
                style={styles.title}
                accessibilityRole="header"
                numberOfLines={4}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {promise.lead}
                <Text style={styles.titleRose}>{promise.highlight}</Text>
                {promise.tail}
              </Text>
            </Animated.View>
          </View>
        </LinearGradient>

        <View style={[styles.column, styles.body]}>
          {/* Hard paywall : pas de colonne « Gratuit », ces comptes n'ont pas de
              formule gratuite. Le diagnostic personnel prend sa place. */}
          {diag ? (
            <HardDiagnostic diag={diag} />
          ) : (
            <>
              <StaggerItem index={0}>
                <ComparisonTable rows={rows} />
              </StaggerItem>
              {note ? <Text style={styles.note}>{note}</Text> : null}
            </>
          )}
          {trial ? <TrialTimeline trial={trial} canNotify={canNotify} /> : null}
          {/* Preuve juste sous le tableau (ou le diagnostic). */}
          <View style={[styles.proof, diag && styles.proofAfterDiag]}>
            <Image source={LAUREL_L} style={styles.laurel} contentFit="contain" />
            <View style={styles.proofCol}>
              <Text style={styles.proofNum} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {CATALOG_SIZE_LABEL}
              </Text>
              <Text style={styles.proofLabel}>produits décryptés</Text>
            </View>
            <Image source={LAUREL_R} style={styles.laurel} contentFit="contain" />
          </View>
          {/* Sous le tableau (03/11/2026) : la phrase perso et les objectifs. */}
          <Text style={styles.subtitle}>{promise.subtitle}</Text>
          {promise.pills.length > 0 && !pillsShownAbove ? (
            <View style={styles.goals}>
              {promise.pills.map((g) => (
                <View key={g} style={styles.goal}>
                  <Ionicons name="checkmark-circle" size={15} color={colors.rose} />
                  <Text style={styles.goalText} numberOfLines={1}>
                    {g}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.reassure}>
            <Ionicons name="lock-closed" size={14} color={colors.inkMuted} />
            <Text style={styles.reassureText}>
              {trial ? "Rien à payer aujourd'hui · Annulable à tout moment" : 'Sans engagement · Annulable à tout moment'}
            </Text>
          </View>
          <Text style={styles.legal}>{labels.legal}</Text>
          {/* Prix indicatif (magasin muet) : en bas de la zone qui défile, plus
              dans le pied fixe où il poussait tout l'écran. */}
          {isFallbackPrice ? (
            <View style={styles.fallback}>
              <Ionicons name="information-circle-outline" size={16} color={colors.inkMuted} />
              <View style={styles.flex}>
                <Text style={styles.fallbackText}>
                  Prix indicatif : {STORE_NAME} n'a pas répondu. Recharge pour voir le tarif exact et t'abonner.
                </Text>
                {/* La raison exacte (SDK absent, clé, magasin qui refuse...). Seule
                    ligne qui distingue les pannes entre elles ; sélectionnable
                    pour être collée dans un message. Déjà envoyée à Sentry. */}
                {diagnostic ? (
                  <Text style={styles.diagnostic} selectable>
                    {diagnostic}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}

        </View>
      </ScrollView>

      {/* Fixé en bas (28/09/2026) : les formules, le bouton et les liens se
          voient sans faire défiler. Prix et durée restent sur les cartes. */}
      {/* Pied sombre (03/11/2026), comme l'en-tête, coins hauts arrondis. */}
      <View style={[styles.footer, compact && styles.footerCompact, { paddingBottom: insets.bottom + 6 }]}>
        <View style={styles.column}>
          <View style={[styles.plans, compact && styles.plansCompact]} accessibilityRole="radiogroup">
            {/* Annuel en haut, présélectionné, mis en avant subtilement. */}
            <AnnualCard
              selected={selected === 'yearly'}
              onPress={() => setSelected('yearly')}
              savePercent={labels.savePercent}
              billed={yearlyPrice}
              perDay={labels.yearlyPerDay}
              trial={yearlyTrial}
              loading={isLoadingPrices && !yearly}
              compact={compact}
            />
            <MonthlyCard
              selected={selected === 'monthly'}
              onPress={() => setSelected('monthly')}
              price={monthlyPrice}
              loading={isLoadingPrices && !monthly}
              compact={compact}
            />
          </View>

          <View style={styles.ctaWrap}>
            <PrimaryButton compact label={cta} onPress={() => void buy()} loading={isPurchasing || retrying} />
          </View>
          {/* Ce qui sera prélevé, et quand, collé au bouton. Au mensuel, on dit qu'il
              n'y a pas d'essai : la carte du dessus vient d'en promettre un. */}
          {yearlyTrial ? (
            <View style={styles.terms} accessible accessibilityLiveRegion="polite">
              <Text style={styles.termsStrong} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {trial ? `${trial.then}.` : `${monthlyPrice} aujourd'hui, puis chaque mois.`}
              </Text>
              <Text style={styles.termsSoft} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {!trial
                  ? 'Sans essai gratuit. Annulable à tout moment.'
                  : trial.firstPayment
                    ? `Premier paiement le ${trial.firstPayment}, annulable avant.`
                    : 'Annulable à tout moment.'}
              </Text>
            </View>
          ) : null}
          {/* Une seule ligne, tout en bas : réduite plutôt que coupée sur un écran étroit. */}
          <Text style={styles.links} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            <Text style={styles.link} onPress={() => setLegalDoc('cgu')} accessibilityRole="link">
              Conditions
            </Text>
            <Text style={styles.dot}>{'   ·   '}</Text>
            <Text style={styles.link} onPress={() => setLegalDoc('privacy')} accessibilityRole="link">
              Confidentialité
            </Text>
            <Text style={styles.dot}>{'   ·   '}</Text>
            <Text style={styles.link} onPress={() => void handleRestore()} accessibilityRole="link">
              Restaurer mes achats
            </Text>
          </Text>
          {onSignIn ? (
            <Text style={styles.links}>
              <Text style={styles.link} onPress={onSignIn} accessibilityRole="link">
                J'ai déjà un compte
              </Text>
            </Text>
          ) : null}
          {account ? (
            <Text style={styles.links} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              <Text style={styles.link} onPress={account.onSignOut} accessibilityRole="button">
                Se déconnecter
              </Text>
              <Text style={styles.dot}>{'   ·   '}</Text>
              <Text style={styles.link} onPress={account.onDelete} accessibilityRole="button">
                Supprimer mon compte
              </Text>
            </Text>
          ) : null}
        </View>
      </View>
      <LegalModal doc={legalDoc} onClose={() => setLegalDoc(null)} />
    </SafeAreaView>
  )
}

/** Coche ronde : pleine quand la formule est choisie, grise sinon (comme le modèle). */
const PlanCheck: FC<{ selected: boolean }> = ({ selected }) => (
  <View style={[styles.check, selected && styles.checkOn]}>
    <Ionicons name="checkmark" size={18} color={selected ? colors.surface : 'rgba(255,255,255,0.45)'} />
  </View>
)

/**
 * Carte de l'annuel (modèle du 10/11/2026) : badge d'économie, montant facturé
 * par an, comparaison avec douze mensuels, et le prix ramené à la journée à
 * droite. Le badge et sa ligne de comparaison disparaissent si le pourcentage
 * n'est pas calculable ; sans prix par jour, la droite affiche le prix annuel.
 *
 * Avec un essai (24/12/2026) : le badge dit la durée gratuite et la droite montre
 * le prix ANNUEL en grand, sans prix par jour : à côté de « gratuit », c'est le
 * montant prélevé qui doit se voir d'abord. L'économie passe en petit.
 */
const AnnualCard: FC<{
  selected: boolean
  onPress: () => void
  savePercent: number | null
  billed: string
  perDay: string | null
  trial: TrialOffer | null
  loading: boolean
  compact?: boolean
}> = ({ selected, onPress, savePercent, billed, perDay, trial, loading, compact = false }) => {
  const saving = savePercent ? `Économise ${savePercent}${NBSP}%` : null
  const badge = trial ? nb(trial.free) : saving
  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.985}
      haptic="selection"
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={(trial
        ? ['Annuel', trial.then, saving]
        : ['Annuel', saving, `${billed} facturés par an`, perDay ? `soit ${perDay} par jour` : null]
      )
        .filter(Boolean)
        .join(', ')}
      style={[styles.plan, compact && styles.planCompact, selected && styles.planOn]}
    >
      <View style={styles.flex}>
        {badge && !compact ? (
          <View style={styles.save}>
            <Text style={styles.saveText}>{badge}</Text>
          </View>
        ) : null}
        {compact ? (
          <View style={styles.planTitleRow}>
            <Text style={styles.planTitle}>Annuel</Text>
            {savePercent && !trial ? (
              <View style={[styles.save, styles.saveInline]}>
                <Text style={styles.saveText}>{`-${savePercent}${NBSP}%`}</Text>
              </View>
            ) : null}
          </View>
        ) : (
          <Text style={styles.planTitle}>Annuel</Text>
        )}
        {loading ? (
          <ActivityIndicator color={colors.rose} style={styles.planLoading} />
        ) : trial && compact ? (
          // Pas de badge à côté du titre : il passait sous le prix sur un iPhone SE.
          <Text style={[styles.planSub, styles.planSubTrial]}>{nb(trial.free)}</Text>
        ) : trial ? (
          saving ? <Text style={styles.planSub}>{saving}</Text> : null
        ) : (
          <Text style={styles.billed}>{`${billed} facturés par an`}</Text>
        )}
        {badge && !trial && !compact ? <Text style={styles.compare}>comparé à 12 paiements mensuels</Text> : null}
      </View>
      {!loading ? (
        <View style={styles.side}>
          <Text
            style={trial ? styles.sidePrice : styles.sidePriceSoft}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
          >
            {trial ? billed : (perDay ?? billed)}
          </Text>
          <Text style={styles.sideUnit}>{!trial && perDay ? 'par jour' : 'par an'}</Text>
        </View>
      ) : null}
      <PlanCheck selected={selected} />
    </PressableScale>
  )
}

/**
 * « Comment marche ton essai » : aujourd'hui, le rappel, le premier paiement.
 * La ligne du rappel n'existe que si les notifications sont permises
 * (`scheduleTrialReminder` tient cette promesse après l'achat).
 */
const TrialTimeline: FC<{ trial: TrialOffer; canNotify: boolean }> = ({ trial, canNotify }) => (
  <View>
    <SectionTitle>COMMENT MARCHE TON ESSAI</SectionTitle>
    <View style={styles.card}>
      <TimelineStep icon="lock-open" strong title="Aujourd'hui" text="Tu débloques tout, sans rien payer." />
      {canNotify && trial.reminder ? (
        <TimelineStep icon="notifications" title={`Le ${nb(trial.reminder)}`} text="On te rappelle que l'essai se termine." />
      ) : null}
      <TimelineStep
        icon="card"
        title={trial.firstPayment ? `Le ${nb(trial.firstPayment)}` : "À la fin de l'essai"}
        text={`Premier paiement : ${nb(trial.price)} pour un an. Rien à payer si tu annules au moins 24${NBSP}h avant, dans ton compte ${STORE_NAME}.`}
        last
      />
    </View>
  </View>
)

const TimelineStep: FC<{
  icon: keyof typeof Ionicons.glyphMap
  title: string
  text: string
  strong?: boolean
  last?: boolean
}> = ({ icon, title, text, strong = false, last = false }) => (
  <View style={styles.tlRow} accessible accessibilityLabel={`${title}. ${text}`}>
    <View style={styles.tlRail}>
      <View style={[styles.tlDot, strong && styles.tlDotStrong]}>
        <Ionicons name={icon} size={16} color={strong ? colors.surface : colors.rose} />
      </View>
      {!last ? <View style={styles.tlLine} /> : null}
    </View>
    <View style={[styles.flex, !last && styles.tlGap]}>
      <Text style={styles.changeHead}>{title}</Text>
      <Text style={styles.changeTail}>{text}</Text>
    </View>
  </View>
)

/** Carte du mensuel : « Sans engagement », prix du mois en grand à droite. */
const MonthlyCard: FC<{
  selected: boolean
  onPress: () => void
  price: string
  loading: boolean
  compact?: boolean
}> = ({ selected, onPress, price, loading, compact = false }) => (
  <PressableScale
    onPress={onPress}
    scaleTo={0.985}
    haptic="selection"
    accessibilityRole="radio"
    accessibilityState={{ checked: selected }}
    accessibilityLabel={`Mensuel, sans engagement, ${price} par mois`}
    style={[styles.plan, compact && styles.planCompact, selected && styles.planOn]}
  >
    <View style={styles.flex}>
      <Text style={styles.planTitle}>Mensuel</Text>
      <Text style={styles.planSub}>Sans engagement</Text>
    </View>
    {loading ? (
      <ActivityIndicator color={colors.rose} />
    ) : (
      <View style={styles.side}>
        <Text style={styles.sidePrice} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {price}
        </Text>
        <Text style={styles.sideUnit}>par mois</Text>
      </View>
    )}
    <PlanCheck selected={selected} />
  </PressableScale>
)

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: PREMIUM_CREAM },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 22,
    backgroundColor: NIGHT_GRADIENT[0],
  },
  // Discret à la demande (03/11/2026) mais PAS en dessous de 0,25 : Apple 3.1.1
  // veut une sortie visible, un « Plus tard » invisible fait refuser la review.
  later: { fontFamily: fontFamilies.medium, fontSize: 16, color: 'rgba(255,255,255,0.25)', paddingVertical: 6 },
  statusStrip: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 5, backgroundColor: NIGHT_GRADIENT[0] },
  scroll: { paddingBottom: 28 },
  column: { width: '100%', maxWidth: FLOW_MAX_WIDTH, alignSelf: 'center' },
  overscroll: {
    position: 'absolute',
    top: -1000,
    left: 0,
    right: 0,
    height: 1000,
    backgroundColor: NIGHT_GRADIENT[0],
  },
  hero: {
    paddingHorizontal: 24,
    paddingBottom: 22,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    overflow: 'hidden',
  },
  heroHead: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 4 },
  perle: { width: 64, height: 74 },
  title: {
    fontFamily: fontFamilies.bold,
    flex: 1,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.5,
    color: colors.surface,
  },
  titleRose: { color: ROSE_ON_NIGHT, fontFamily: fontFamilies.bold },
  subtitle: {
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.inkMuted,
    textAlign: 'center',
    marginTop: 18,
    paddingHorizontal: 6,
  },
  goals: { alignSelf: 'center', alignItems: 'stretch', gap: 8, marginTop: 12 },
  goal: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.roseSoft,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  goalText: { fontFamily: fontFamilies.semiBold, fontSize: 13.5, color: colors.ink, flexShrink: 1 },
  body: { paddingHorizontal: 20 },

  table: {
    marginTop: 18,
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  // Filet entre les libellés et la colonne Gratuit.
  freeCol: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: COL_W,
    width: COL_W,
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
  },
  premiumCol: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: COL_W,
    // Colonne Premium en vert (03/11/2026), le vert unique de l'app.
    backgroundColor: '#F0FDF4',
    borderLeftWidth: 1.5,
    borderLeftColor: colors.success,
  },
  tRow: { flexDirection: 'row', alignItems: 'center', minHeight: 54 },
  tHead: { minHeight: 56 },
  tDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  tLabelCell: { flex: 1, paddingHorizontal: 16, paddingVertical: 10 },
  tLabel: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.ink },
  tLabelStrong: { fontFamily: fontFamilies.bold },
  tCell: { width: COL_W, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 6 },
  freeHead: { fontFamily: fontFamilies.bold, fontSize: 12, letterSpacing: 1.4, color: colors.inkLight },
  premiumHead: {
    backgroundColor: colors.goldSoft,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 5,
  },
  premiumHeadText: { fontFamily: fontFamilies.bold, fontSize: 11, letterSpacing: 0.8, color: colors.gold },
  cellInf: { fontFamily: fontFamilies.bold, fontSize: 22, lineHeight: 26 },
  cellText: { fontFamily: fontFamilies.semiBold, fontSize: 16, color: colors.inkMuted, textAlign: 'center' },
  cellTextPremium: { color: colors.success, fontFamily: fontFamilies.bold },
  cellTextStrong: { fontSize: 19 },
  note: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.inkMuted,
    textAlign: 'center',
    marginTop: 10,
    paddingHorizontal: 8,
  },
  proof: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 16 },
  proofAfterDiag: { marginTop: 26 },
  laurel: { width: 20, height: 46 },
  proofCol: { alignItems: 'center' },
  proofNum: { fontFamily: fontFamilies.bold, fontSize: 24, color: colors.ink },
  proofLabel: { fontFamily: fontFamilies.regular, fontSize: 13, color: colors.inkMuted },
  footer: {
    backgroundColor: PAYWALL_NIGHT,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    // Place pour la pastille « Le plus choisi », posée à cheval sur la carte.
    paddingTop: 22,
  },
  footerCompact: { paddingTop: 12 },
  plans: { gap: 10 },
  plansCompact: { gap: 8 },
  // Cartes du modèle (10/11/2026) : sombres, l'annuel choisi d'office.
  plan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  planCompact: { paddingVertical: 6 },
  planTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  saveInline: { alignSelf: 'center', marginBottom: 0, paddingHorizontal: 8, paddingVertical: 2 },
  planOn: { borderColor: colors.rose, backgroundColor: 'rgba(244,63,94,0.10)' },
  planTitle: { fontFamily: fontFamilies.bold, fontSize: 19, color: colors.surface },
  planSub: { fontFamily: fontFamilies.regular, fontSize: 14, color: 'rgba(255,255,255,0.6)', marginTop: 2 },
  planSubTrial: { fontFamily: fontFamilies.bold, color: ROSE_ON_NIGHT },
  planLoading: { alignSelf: 'flex-start', marginTop: 6 },
  save: {
    alignSelf: 'flex-start',
    backgroundColor: colors.rose,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    marginBottom: 6,
  },
  saveText: { fontFamily: fontFamilies.bold, fontSize: 13, color: colors.surface },
  // Montant prélevé : le plus lisible des prix de la carte (Apple 3.1.2).
  billed: { fontFamily: fontFamilies.bold, fontSize: 16, lineHeight: 21, color: colors.surface, marginTop: 4 },
  compare: { fontFamily: fontFamilies.regular, fontSize: 12.5, color: 'rgba(255,255,255,0.5)', marginTop: 4 },
  side: { alignItems: 'flex-end', maxWidth: 110 },
  sidePriceSoft: { fontFamily: fontFamilies.semiBold, fontSize: 20, color: 'rgba(255,255,255,0.72)' },
  sidePrice: { fontFamily: fontFamilies.bold, fontSize: 24, color: colors.surface },
  sideUnit: { fontFamily: fontFamilies.regular, fontSize: 14, color: 'rgba(255,255,255,0.6)', marginTop: 1 },
  check: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.rose },
  fallback: { flexDirection: 'row', gap: 8, marginTop: 16, alignItems: 'flex-start' },
  fallbackText: { fontFamily: fontFamilies.regular, fontSize: 12.5, lineHeight: 17, color: colors.inkMuted },
  diagnostic: { fontFamily: fontFamilies.regular, fontSize: 11, lineHeight: 15, color: colors.inkLight, marginTop: 4 },
  ctaWrap: { marginTop: 10 },
  // Sous le bouton : montant, date et annulation. Blanc franc sur la nuit (Apple 3.1.2).
  terms: { alignItems: 'center', marginTop: 8 },
  termsStrong: { fontFamily: fontFamilies.bold, fontSize: 14.5, lineHeight: 20, color: colors.surface, textAlign: 'center' },
  termsSoft: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(255,255,255,0.75)',
    textAlign: 'center',
  },
  tlRow: { flexDirection: 'row', gap: 12 },
  tlRail: { alignItems: 'center' },
  tlDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.roseSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tlDotStrong: { backgroundColor: colors.rose },
  tlLine: { flex: 1, width: 2, backgroundColor: colors.roseSoft, marginVertical: 2 },
  tlGap: { paddingBottom: 16 },
  reassure: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 20 },
  reassureText: { fontFamily: fontFamilies.regular, fontSize: 13.5, color: colors.inkMuted },
  legal: {
    fontFamily: fontFamilies.regular,
    fontSize: 11.5,
    lineHeight: 16,
    color: colors.inkLight,
    textAlign: 'center',
    marginTop: 12,
  },
  // ── « Ton diagnostic » (hard paywall) ──
  sectionTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12.5,
    letterSpacing: 1.8,
    color: colors.rose,
    marginTop: 24,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    ...shadows.light,
  },
  cardDivider: { height: 1, backgroundColor: colors.border, marginVertical: 14 },
  diagProduct: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  ringSvg: { position: 'absolute', transform: [{ rotate: '-90deg' }] },
  ringNum: {
    fontFamily: fontFamilies.bold,
    fontSize: 20,
    color: colors.ink,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  ringPct: { fontFamily: fontFamilies.semiBold, fontSize: 11, color: colors.inkMuted, letterSpacing: 0 },
  diagIcon: {
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    backgroundColor: colors.roseSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  diagKicker: { fontFamily: fontFamilies.semiBold, fontSize: 11, letterSpacing: 1.2, color: colors.inkLight },
  diagBrand: { fontFamily: fontFamilies.regular, fontSize: 13, color: colors.inkMuted, marginTop: 3 },
  diagName: { fontFamily: fontFamilies.semiBold, fontSize: 16, lineHeight: 21, color: colors.ink, marginTop: 1 },
  diagChip: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginTop: 8 },
  diagChipText: { fontFamily: fontFamilies.semiBold, fontSize: 13 },
  diagWatch: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 7 },
  diagWatchText: {
    flexShrink: 1,
    fontFamily: fontFamilies.semiBold,
    fontSize: 13.5,
    color: colors.rating.orange.DEFAULT,
  },
  money: { flexDirection: 'row', gap: 10 },
  moneyTile: { flex: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12 },
  moneyLost: { backgroundColor: colors.roseSoft },
  moneyLostAmount: { fontFamily: fontFamilies.bold, fontSize: 26, letterSpacing: -0.5, color: colors.roseDeep },
  moneyLostCaption: { fontFamily: fontFamilies.medium, fontSize: 13, lineHeight: 17, color: colors.ink, marginTop: 2 },
  // Même nuit que l'en-tête et le pied : la solution parle la langue de l'offre.
  moneyPremium: { backgroundColor: PAYWALL_NIGHT },
  moneyPremiumAmount: { fontFamily: fontFamilies.bold, fontSize: 26, letterSpacing: -0.5, color: colors.surface },
  moneyPremiumCaption: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 17,
    color: 'rgba(255,255,255,0.7)',
    marginTop: 2,
  },
  changes: { gap: 12, paddingHorizontal: 4 },
  changeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  changeDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.rose,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  changeHead: { fontFamily: fontFamilies.semiBold, fontSize: 15.5, lineHeight: 21, color: colors.ink },
  changeTail: { fontFamily: fontFamilies.regular, fontSize: 14, lineHeight: 19, color: colors.inkMuted, marginTop: 1 },
  unlockCard: { paddingVertical: 6 },
  unlockRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  unlockDivider: { borderTopWidth: 1, borderTopColor: colors.gray100 },
  unlockIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.roseSoft,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  unlockAvatar: { width: 40, height: 40 },
  unlockTitle: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.ink },
  unlockSub: { fontFamily: fontFamilies.regular, fontSize: 13, lineHeight: 18, color: colors.inkMuted, marginTop: 1 },
  unlockNote: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: colors.inkMuted,
    marginTop: 4,
    marginBottom: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.gray100,
  },

  links: { textAlign: 'center', marginTop: 8, fontFamily: fontFamilies.regular, fontSize: 12.5, lineHeight: 18 },
  link: { fontFamily: fontFamilies.regular, fontSize: 12.5, color: 'rgba(255,255,255,0.6)', textDecorationLine: 'underline' },
  dot: { fontSize: 12.5, color: 'rgba(255,255,255,0.35)', textDecorationLine: 'none' },
})
