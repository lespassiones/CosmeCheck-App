/**
 * OnboardingPaywall : LE paywall de l'app, en fin de parcours comme sur /offre.
 *
 * Refait le 01/01/2027 sur l'offre « gratuit serré » (chantier du 31/12/2026). Il
 * répond à ce qu'elle voulait faire (`checkout.source`), avec SES réponses et SES
 * produits. Ce fichier est la coque : la barre, le pied et l'achat. Le reste vit
 * dans `components/offer/`, et ce qui s'écrit dans `lib/offer/` :
 *   - `view.ts` : quoi montrer, dans quel ordre ;
 *   - `words.ts` : chaque phrase, à un seul endroit ;
 *   - `rules.ts` : ce que donne le gratuit, lu au serveur.
 *
 * Règles tenues :
 *   - « Plus tard » est TOUJOURS là, lisible dès l'arrivée, pour tout le monde
 *     (le mur sans sortie du 12/12/2026 a été retiré le 31/12/2026) : il mène au
 *     compte dans le parcours invité, à l'appli gratuite ailleurs ;
 *   - chaque nombre vient de ses réponses, de ses produits, du magasin ou du
 *     serveur. Une donnée manque : le morceau n'est pas dessiné ;
 *   - prix, durée, renouvellement et liens légaux lisibles avant l'achat (Apple
 *     3.1.2). Formules, bouton et liens sont FIXÉS en bas ; le texte complet de
 *     renouvellement clôt la zone qui défile ;
 *   - aucun prix barré, aucun compte à rebours, jamais « illimité » ;
 *   - essai gratuit de l'annuel : affiché SEULEMENT si le magasin l'accorde à
 *     cette personne (`labels.trial`, `labels.yearlyTrial`). Alors, dessous,
 *     « puis 59,99 € par an » avec le jour du premier paiement ;
 *   - fenêtre du magasin refermée : on répond (`PaymentClosed`), sans alerte.
 */
import { useEffect, useRef, useState, type FC } from 'react'
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { StatusBar } from 'expo-status-bar'

import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { CatalogProof, OfferBody } from '@/components/offer/OfferBody'
import { OfferHero } from '@/components/offer/OfferHero'
import { OfferPlans } from '@/components/offer/OfferPlans'
import { PaymentClosed } from '@/components/offer/PaymentClosed'
import { NIGHT_GRADIENT, PAYWALL_NIGHT, PREMIUM_CREAM } from '@/components/offer/theme'
import { TrialTimeline } from '@/components/offer/TrialTimeline'
import { LegalModal, type LegalDoc } from '@/components/legal/LegalModal'
import { FLOW_MAX_WIDTH, PrimaryButton } from '@/components/onboarding/flow/ui'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { useOfferRules } from '@/hooks/useOfferRules'
import { STORE_NAME, type usePaywallCheckout } from '@/hooks/usePaywallCheckout'
import { useScreenFocused } from '@/hooks/useScreenActive'
import { trackPaywall, type PaywallSource } from '@/lib/analytics/funnel'
import { getPermissionStatus } from '@/lib/notifications/scheduler'
import { offerMoney } from '@/lib/offer/money'
import type { OfferNumbers } from '@/lib/offer/openOffer'
import type { OfferPerson } from '@/lib/offer/person'
import { offerView } from '@/lib/offer/view'
import { BUY_LABEL } from '@/lib/offer/words'

/**
 * En dessous (en dp), les formules du pied se resserrent : le haut se lit sans défiler,
 * et la carte suivante dépasse, ce qui invite à descendre. Tous les téléphones.
 */
const COMPACT_HEIGHT = 960
/** En dessous, les textes du haut aussi (iPhone SE, petits Android). */
const TIGHT_HEIGHT = 740

interface Props {
  checkout: ReturnType<typeof usePaywallCheckout>
  /** Ce que l'offre sait d'elle : le parcours pour un invité, son profil sinon. */
  person: OfferPerson
  /** « Plus tard ». OBLIGATOIRE : aucun paywall de l'app n'est sans sortie. */
  onLater: () => void
  /** Les vrais nombres de l'écran d'où l'on vient. */
  numbers?: OfferNumbers
  /** Paywall du parcours, avant le compte : « J'ai déjà un compte ». */
  onSignIn?: () => void
  /** Réponses gratuites qu'il lui reste. `null` : pas encore de compte, ou pas lu. */
  answersLeft?: number | null
}

export const OnboardingPaywall: FC<Props> = ({ checkout, person, onLater, numbers, onSignIn, answersLeft = null }) => {
  const { height } = useWindowDimensions()
  const compact = height < COMPACT_HEIGHT
  const tight = height < TIGHT_HEIGHT
  const insets = useSafeAreaInsets()
  const rules = useOfferRules()
  const [legalDoc, setLegalDoc] = useState<LegalDoc | null>(null)
  const { source, labels, selected, setSelected, isFallbackPrice, isLoadingPrices, paymentClosed } = checkout
  // Essai seulement si le magasin l'accorde à cette personne, pour cette formule.
  const { trial, yearlyTrial } = labels

  // L'heure de l'arrivée : la date annoncée ne bouge pas pendant la lecture.
  const [openedAt] = useState(() => new Date())
  const view = offerView({ source, person, rules, numbers, newcomer: !!onSignIn, answersLeft, now: openedAt })
  const yearly = checkout.yearly?.product
  const money = offerMoney({
    stopped: person.stopped,
    yearly:
      isFallbackPrice || !yearly || !labels.yearlyPrice
        ? null
        : { label: labels.yearlyPrice, price: yearly.price, currency: yearly.currencyCode },
    yearlyPerDay: isFallbackPrice ? null : labels.yearlyPerDay,
    trial: yearlyTrial !== null,
  })

  // « Vu » = resté affiché une seconde : sur /offre, l'offre peut apparaître un
  // instant avant que le profil d'un abonné soit lu.
  const seen = useRef<{ source: PaywallSource; trial: boolean | null }>({ source, trial: null })
  seen.current = { source, trial: isLoadingPrices ? null : yearlyTrial !== null }
  useEffect(() => {
    const t = setTimeout(() => trackPaywall('paywall_viewed', seen.current), 1000)
    return () => clearTimeout(t)
  }, [])

  // « On te rappelle » n'est promis que si on peut vraiment notifier.
  const [canNotify, setCanNotify] = useState(false)
  useEffect(() => {
    void getPermissionStatus().then((status) => setCanNotify(status === 'granted'))
  }, [])

  // Fenêtre du magasin refermée : on répond à la place des formules.
  const [closed, setClosed] = useState(false)
  useEffect(() => {
    if (paymentClosed) setClosed(true)
  }, [paymentClosed])
  const backToPlans = () => {
    setSelected('monthly')
    setClosed(false)
  }

  // Deux appuis rapprochés refermeraient aussi l'écran du dessous.
  const leftAt = useRef(0)
  const later = () => {
    const now = Date.now()
    if (now - leftAt.current < 800) return
    leftAt.current = now
    trackPaywall('paywall_dismissed', { source })
    onLater()
  }

  const focused = useScreenFocused()
  const cta = isFallbackPrice ? 'Recharger les tarifs' : trial ? trial.cta : BUY_LABEL

  return (
    <SafeAreaView style={styles.safe} edges={[]}>
      {/* Une page claire ouverte par-dessus garde sa barre d'état foncée. */}
      {focused ? <StatusBar style="light" /> : null}
      {/* « Plus tard » reste fixe (Apple 3.1.1) ; l'en-tête sombre défile dessous. */}
      <View style={[styles.topBar, { paddingTop: insets.top + (tight ? 2 : 6) }]}>
        {onSignIn ? (
          <Pressable onPress={onSignIn} haptic="secondary" hitSlop={10} accessibilityRole="link">
            <Text style={styles.signIn}>J'ai déjà un compte</Text>
          </Pressable>
        ) : (
          <View />
        )}
        <Pressable onPress={later} haptic="secondary" hitSlop={12} accessibilityRole="button" accessibilityLabel="Plus tard">
          <Text style={styles.later}>Plus tard</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Nuit prolongée au-dessus : le rebond iOS ne découvre jamais de crème. */}
        <View style={styles.overscroll} pointerEvents="none" />
        <OfferHero view={view} tight={tight} />

        <View style={[styles.column, styles.body]}>
          <OfferBody view={view} personal={person.personal} fixes={person.fixes} money={money} />
          {trial ? <TrialTimeline trial={trial} canNotify={canNotify} /> : null}
          <CatalogProof />
          <View style={styles.reassure}>
            <Ionicons name="lock-closed" size={14} color={colors.inkMuted} />
            <Text style={styles.reassureText}>
              {trial ? "Rien à payer aujourd'hui · Annulable à tout moment" : 'Sans engagement · Annulable à tout moment'}
            </Text>
          </View>
          <Text style={styles.legal}>{labels.legal}</Text>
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
                {checkout.diagnostic ? (
                  <Text style={styles.diagnostic} selectable>
                    {checkout.diagnostic}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View style={[styles.footer, compact && styles.footerCompact, { paddingBottom: insets.bottom + 6 }]}>
        <View style={styles.column}>
          {closed ? (
            <PaymentClosed monthlyLeft={selected === 'yearly'} onPlans={backToPlans} onFree={later} />
          ) : (
            <>
              <OfferPlans checkout={checkout} compact={compact} />
              <View style={styles.ctaWrap}>
                <PrimaryButton
                  compact
                  label={cta}
                  onPress={() => void checkout.handlePurchase()}
                  loading={checkout.isPurchasing || checkout.retrying}
                />
              </View>
              {/* Ce qui sera prélevé, et quand, collé au bouton. Au mensuel, on dit qu'il
                  n'y a pas d'essai : la carte du dessus vient d'en promettre un. */}
              {yearlyTrial ? (
                <View style={styles.terms} accessible accessibilityLiveRegion="polite">
                  <Text style={styles.termsStrong} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                    {trial ? `${trial.then}.` : `${labels.monthlyPrice ?? '…'} aujourd'hui, puis chaque mois.`}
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
            </>
          )}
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
            <Text style={styles.link} onPress={() => void checkout.handleRestore()} accessibilityRole="link">
              Restaurer mes achats
            </Text>
          </Text>
        </View>
      </View>
      <LegalModal doc={legalDoc} onClose={() => setLegalDoc(null)} />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: PREMIUM_CREAM },
  column: { width: '100%', maxWidth: FLOW_MAX_WIDTH, alignSelf: 'center' },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 22,
    backgroundColor: NIGHT_GRADIENT[0],
  },
  signIn: { fontFamily: fontFamilies.regular, fontSize: 14, color: 'rgba(255,255,255,0.7)', paddingVertical: 6 },
  // Lisible (31/12/2026) : contraste 12:1 sur la nuit. Il était à 0,25, presque
  // invisible ; Apple 3.1.1 veut une vraie sortie, et on ne cache rien.
  later: { fontFamily: fontFamilies.semiBold, fontSize: 16, color: 'rgba(255,255,255,0.85)', paddingVertical: 6 },
  scroll: { paddingBottom: 28 },
  overscroll: {
    position: 'absolute',
    top: -1000,
    left: 0,
    right: 0,
    height: 1000,
    backgroundColor: NIGHT_GRADIENT[0],
  },
  // La première carte remonte : on en voit le haut sans défiler.
  body: { paddingHorizontal: 20, marginTop: -8 },
  reassure: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 22 },
  reassureText: { fontFamily: fontFamilies.regular, fontSize: 13.5, color: colors.inkMuted },
  legal: {
    fontFamily: fontFamilies.regular,
    fontSize: 11.5,
    lineHeight: 16,
    color: colors.inkMuted,
    textAlign: 'center',
    marginTop: 12,
  },
  fallback: { flexDirection: 'row', gap: 8, marginTop: 16, alignItems: 'flex-start' },
  fallbackText: { fontFamily: fontFamilies.regular, fontSize: 12.5, lineHeight: 17, color: colors.inkMuted },
  diagnostic: { fontFamily: fontFamilies.regular, fontSize: 11, lineHeight: 15, color: colors.inkLight, marginTop: 4 },
  footer: {
    backgroundColor: PAYWALL_NIGHT,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  footerCompact: { paddingTop: 12 },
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
  links: { textAlign: 'center', marginTop: 8, fontFamily: fontFamilies.regular, fontSize: 12.5, lineHeight: 18 },
  link: { fontFamily: fontFamilies.regular, fontSize: 12.5, color: 'rgba(255,255,255,0.7)', textDecorationLine: 'underline' },
  dot: { fontSize: 12.5, color: 'rgba(255,255,255,0.35)', textDecorationLine: 'none' },
})
