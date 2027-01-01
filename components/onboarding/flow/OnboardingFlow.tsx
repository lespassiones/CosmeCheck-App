/**
 * OnboardingFlow : le parcours « Le diagnostic de Perle », écran par écran.
 *
 * Remplace le carrousel de présentation (invité) et l'ancien questionnaire en
 * douze micro-étapes (connecté). Une seule route, un état local, des écrans qui
 * se succèdent avec une transition glissée :
 *
 *   - chaque réponse est écrite dans le brouillon (`lib/onboarding/draft.ts`),
 *     en mémoire et sur disque : l'app peut être tuée à tout moment, on reprend
 *     au même écran ;
 *   - la liste des écrans visibles est recalculée à chaque pas
 *     (`visibleSteps`), car elle dépend des réponses (consentement refusé,
 *     produit scanné ou non) ;
 *   - un invité voit l'offre AVANT le compte (étape `paywall`) : il s'abonne ou
 *     choisit « Plus tard », et arrive au compte dans les deux cas ;
 *   - en fin de parcours invité, on marque le parcours comme terminé et on
 *     ouvre l'écran de compte ; l'écriture dans le profil se fera à
 *     l'inscription (`OnboardingDraftFlusher`) ;
 *   - en fin de parcours connecté, on écrit directement, et l'AuthGuard
 *     enchaîne vers le paywall.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react'
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import { router } from 'expo-router'
import { useQueryClient } from '@tanstack/react-query'
import Animated, { FadeInLeft, FadeInRight, ReduceMotion } from 'react-native-reanimated'

import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { ROUTES } from '@/constants/routes'
import { useAndroidBack } from '@/hooks/useAndroidBack'
import { useAuth } from '@/hooks/useAuth'
import { useProfile } from '@/hooks/useProfile'
import { trackOnboardingStep, trackPaywall } from '@/lib/analytics/funnel'
import { askAdsConsentOnce } from '@/lib/ads/metaAds'
import { getPendingPurchase, loadPendingPurchase } from '@/lib/paywall/pendingPurchase'
import { hasSeenPreOnboardingThisLaunch, markPreOnboardingDone } from '@/lib/storage/preOnboarding'
import { applyOnboardingDraft } from '@/lib/onboarding/applyDraft'
import {
  emptyDraft,
  getDraft,
  loadDraft,
  saveDraft,
  withProduct,
  type OnboardingDraft,
} from '@/lib/onboarding/draft'
import { GOOD_FOR_YOU } from '@/lib/onboarding/alternative'
import { asksPromise, productPart } from '@/lib/onboarding/product'
import { guestResume } from '@/lib/onboarding/resume'
import {
  NO_CHROME,
  NO_WAY_BACK,
  STEP_ORDER,
  nextStep,
  previousStep,
  progressPercent,
  resumeStep,
  visibleSteps,
  type FlowMode,
  type StepContext,
  type StepId,
} from '@/lib/onboarding/steps'
import { PaperGrain } from '@/components/design/PaperGrain'
import { FlowHeader, PrimaryButton } from '@/components/onboarding/flow/ui'
import { HookFront, HookTranslator } from '@/components/onboarding/flow/steps/Hooks'
import { ConsentStep } from '@/components/onboarding/flow/steps/Consent'
import {
  AbandonedStep,
  BodySkinStep,
  ConcernsStep,
  GoalsStep,
  HairStep,
  MotivationStep,
  NameStep,
  PainStep,
  PriceStep,
  TriedStep,
  RestrictionsStep,
  SkinTestStep,
  VolumeStep,
} from '@/components/onboarding/flow/steps/Questions'
import { PlanStep, ProjectionStep, SkinRevealStep, TruthStep } from '@/components/onboarding/flow/steps/Reveals'
import { ScanStep } from '@/components/onboarding/flow/steps/Scan'
import { PromiseStep } from '@/components/onboarding/flow/steps/Promise'
import { VerdictStep } from '@/components/onboarding/flow/steps/Verdict'
import { MontageStep, NotificationsStep } from '@/components/onboarding/flow/steps/Final'
import { CompatStep } from '@/components/onboarding/flow/steps/Compat'
import { AlternativeStep } from '@/components/onboarding/flow/steps/Alternative'
import { GoalsCoverageStep } from '@/components/onboarding/flow/steps/GoalsCoverage'
import { PaywallStep } from '@/components/onboarding/flow/steps/Paywall'
import { CommitStep } from '@/components/onboarding/flow/steps/Commit'
import type { StepProps } from '@/components/onboarding/flow/types'

type Direction = 'forward' | 'back'

/** Délai minimal entre deux avances (anti double appui sur « Continuer »). */
const ADVANCE_LOCK_MS = 400

function readConsent(prefs: unknown): OnboardingDraft['consent'] | undefined {
  if (!prefs || typeof prefs !== 'object') return undefined
  const raw = (prefs as Record<string, unknown>).data_consent
  if (!raw || typeof raw !== 'object') return undefined
  const c = raw as { granted?: unknown; at?: unknown; version?: unknown }
  if (c.granted !== true) return undefined
  return {
    granted: true,
    at: typeof c.at === 'string' ? c.at : new Date().toISOString(),
    version: typeof c.version === 'number' ? c.version : 1,
  }
}

export const OnboardingFlow: FC<{ mode: FlowMode }> = ({ mode }) => {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const { profile, firstName: profileName, dataConsentGiven } = useProfile()

  const [ready, setReady] = useState(false)
  const [draft, setDraft] = useState<OnboardingDraft>(() => getDraft() ?? emptyDraft())
  const [step, setStep] = useState<StepId | null>(null)
  const [direction, setDirection] = useState<Direction>('forward')
  const [finishing, setFinishing] = useState(false)
  const [finishError, setFinishError] = useState(false)

  const draftRef = useRef(draft)
  const stepRef = useRef<StepId | null>(null)

  const consentAlreadyGiven = mode === 'member' && dataConsentGiven
  const knownName = mode === 'member' ? profileName ?? '' : ''

  const contextFor = useCallback(
    (d: OnboardingDraft): StepContext => ({
      mode,
      consentGranted: d.consent ? d.consent.granted : consentAlreadyGiven ? true : null,
      consentAlreadyGiven,
      hasKnownName: Boolean(knownName),
      hasScannedProduct: Boolean(d.scanned),
      productPart: d.scanned ? productPart(d.scanned) : null,
      asksPromise: d.scanned ? asksPromise(d.scanned) : false,
      hasProductScore: typeof d.scanned?.score === 'number',
      hasAlternative: Boolean(d.compatSummary && (d.compatSummary.score >= GOOD_FOR_YOU || d.better?.length)),
      hasPaid: Boolean(d.purchased || getPendingPurchase()),
      hasConcerns: d.concerns.length > 0 || Boolean(d.otherConcerns?.trim()),
      hasAbandoned: Boolean(d.abandoned && d.abandoned !== 'aucun'),
    }),
    [mode, consentAlreadyGiven, knownName],
  )

  const update = useCallback((patch: Partial<OnboardingDraft>) => {
    const nextDraft = { ...draftRef.current, ...patch }
    draftRef.current = nextDraft
    setDraft(nextDraft)
    saveDraft(nextDraft)
  }, [])

  const goTo = useCallback(
    (target: StepId, dir: Direction) => {
      setDirection(dir)
      stepRef.current = target
      setStep(target)
      update({ step: target })
    },
    [update],
  )

  // ── Démarrage : brouillon, reprise, parcours déjà terminé ──────────────
  useEffect(() => {
    let alive = true
    void (async () => {
      await loadPendingPurchase()
      let loaded = (await loadDraft()) ?? emptyDraft()
      if (!alive) return
      if (mode === 'guest') {
        const paid = Boolean(loaded.purchased || getPendingPurchase())
        const where = guestResume(loaded, { paid, seenThisLaunch: hasSeenPreOnboardingThisLaunch() })
        if (where === 'account') {
          saveDraft({ ...loaded, completed: true, purchased: paid })
          markPreOnboardingDone()
          router.replace(ROUTES.AUTH.WELCOME)
          return
        }
        if (where === 'paywall') loaded = { ...loaded, step: 'paywall' }
      }
      let d = { ...loaded, completed: false }
      if (mode === 'member' && !d.consent) {
        const existing = readConsent(profile?.preferences)
        if (existing) d = { ...d, consent: existing }
      }
      draftRef.current = d
      setDraft(d)
      const steps = visibleSteps(contextFor(d))
      const resume = resumeStep(d.step, steps, { scanAnswered: d.scanned !== undefined })
      stepRef.current = resume
      setStep(resume)
      setReady(true)
    })()
    return () => {
      alive = false
    }
    // Démarrage unique : le profil connu à cet instant suffit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const finish = useCallback(async () => {
    const done: OnboardingDraft = { ...draftRef.current, completed: true }
    if (!done.firstName && knownName) done.firstName = knownName
    draftRef.current = done
    saveDraft(done)
    if (mode === 'guest') {
      markPreOnboardingDone()
      router.replace(ROUTES.AUTH.WELCOME)
      return
    }
    if (!user?.id) return
    setFinishing(true)
    setFinishError(false)
    try {
      // Écriture optimiste : le layout (onboarding) voit `onboardingShown` et
      // redirige vers le paywall de lui-même.
      await applyOnboardingDraft({ userId: user.id, draft: done, queryClient })
    } catch {
      setFinishError(true)
      setFinishing(false)
    }
  }, [mode, knownName, user?.id, queryClient])

  // Sortie du paywall, une seule fois : payé, « Plus tard » ou retour Android.
  // Même suite pour tous, l'écran de compte.
  const paywallLeft = useRef(false)
  const leavePaywall = useCallback(
    (patch: Partial<OnboardingDraft>) => {
      if (paywallLeft.current) return
      paywallLeft.current = true
      update({ ...patch, paywallSeen: true })
      void finish()
    },
    [update, finish],
  )

  // Deux appuis rapprochés sur « Continuer » avançaient de DEUX étapes (prénom
  // ou question obligatoire sautés) : une avance au plus par 400 ms.
  const lastAdvanceAt = useRef(0)
  const next = useCallback(() => {
    const current = stepRef.current
    if (!current) return
    const now = Date.now()
    if (now - lastAdvanceAt.current < ADVANCE_LOCK_MS) return
    lastAdvanceAt.current = now
    const steps = visibleSteps(contextFor(draftRef.current))
    const target = nextStep(current, steps)
    // Mesure publicitaire Meta : demandée après le premier scan réel (la
    // personne a vu ce que fait l'app), une seule fois, jamais bloquante. Bien
    // après l'accord santé : deux demandes d'autorisation ne se suivent pas.
    if (current === 'volume') void askAdsConsentOnce()
    if (target) goTo(target, 'forward')
    else void finish()
  }, [contextFor, goTo, finish])

  const back = useCallback((): boolean => {
    const current = stepRef.current
    if (!current) return false
    // Le calcul, son résultat et le remplaçant ne se rejouent pas en arrière.
    if (NO_WAY_BACK.has(current)) return true
    // Paywall : le retour Android vaut « Plus tard », comme sur /offre.
    if (current === 'paywall') {
      if (!paywallLeft.current) trackPaywall('paywall_dismissed', { source: 'onboarding' })
      leavePaywall({})
      return true
    }
    const steps = visibleSteps(contextFor(draftRef.current))
    const target = previousStep(current, steps)
    if (!target) return false
    goTo(target, 'back')
    return true
  }, [contextFor, goTo, leavePaywall])

  // Geste / bouton retour Android : écran précédent, sinon comportement normal.
  // Seulement quand le parcours est affiché (useAndroidBack suit le focus) :
  // un écouteur global avalait le retour des écrans ouverts par-dessus.
  useAndroidBack(back)

  const steps = useMemo(() => visibleSteps(contextFor(draft)), [contextFor, draft])
  const firstName = draft.firstName?.trim() || knownName

  useEffect(() => {
    if (ready && step) trackOnboardingStep(step, STEP_ORDER.indexOf(step), mode)
  }, [ready, step, mode])

  if (!ready || !step) {
    return (
      <View style={styles.center}>
        <PaperGrain />
        <ActivityIndicator color={colors.rose} />
      </View>
    )
  }

  // Produit à écarter (ingrédient interdit) : on repart du scan, sans lui.
  const scanAnother = () => {
    update(withProduct(undefined))
    goTo('scan', 'back')
  }

  const props: StepProps = { draft, update, next, mode, firstName }
  const canGoBack = previousStep(step, steps) !== null
  const chrome = !NO_CHROME.has(step)
  const signIn = () => {
    markPreOnboardingDone()
    // replace, pas push : poussée par-dessus, cette page restait montée SOUS les
    // onglets toute la session après la connexion (dismissTo garde ce qui est
    // dessous) : retour Android avalé, geste retour iPhone qui ramenait ici,
    // animations qui tournaient dessous. Le retour de la connexion y revient.
    router.replace(ROUTES.AUTH.SIGN_IN)
  }

  // Plein écran : le paywall gère lui-même la barre d'état (en-tête sombre).
  if (step === 'paywall') {
    return (
      <PaywallStep
        {...props}
        onPaid={() => leavePaywall({ purchased: true })}
        onLater={() => leavePaywall({})}
        onSignIn={() => {
          const done = { ...draftRef.current, completed: true }
          draftRef.current = done
          saveDraft(done)
          signIn()
        }}
      />
    )
  }

  const renderStep = () => {
    switch (step) {
      case 'hook1':
        return <HookFront onStart={next} onSignIn={signIn} />
      case 'hook2':
        return <HookTranslator onStart={next} onSignIn={signIn} />
      case 'consent':
        return <ConsentStep {...props} asSheet={false} />
      case 'name':
        return <NameStep {...props} />
      case 'pain':
        return <PainStep {...props} />
      case 'motivation':
        return <MotivationStep {...props} />
      case 'skinTest':
        return <SkinTestStep {...props} />
      case 'skinReveal':
        return <SkinRevealStep {...props} />
      case 'bodySkin':
        return <BodySkinStep {...props} />
      case 'concerns':
        return <ConcernsStep {...props} />
      case 'tried':
        return <TriedStep {...props} />
      case 'truth':
        return <TruthStep {...props} />
      case 'goals':
        return <GoalsStep {...props} />
      case 'restrictions':
        return <RestrictionsStep {...props} />
      case 'volume':
        return <VolumeStep {...props} />
      case 'projection':
        return <ProjectionStep {...props} />
      case 'abandoned':
        return <AbandonedStep {...props} />
      case 'price':
        return <PriceStep {...props} />
      case 'plan':
        return <PlanStep {...props} />
      case 'scan':
        return <ScanStep {...props} />
      case 'promise':
        return <PromiseStep {...props} />
      case 'verdict':
        return <VerdictStep {...props} onOther={scanAnother} />
      case 'hair':
        return <HairStep {...props} />
      case 'notifications':
        return <NotificationsStep {...props} />
      case 'montage':
        return <MontageStep {...props} />
      case 'compat':
        return <CompatStep {...props} />
      case 'alternative':
        return <AlternativeStep {...props} />
      case 'goalsCoverage':
        return <GoalsCoverageStep {...props} />
      case 'commit':
        return <CommitStep {...props} />
      default:
        return null
    }
  }

  const entering = (direction === 'forward' ? FadeInRight : FadeInLeft)
    .duration(260)
    .reduceMotion(ReduceMotion.System)

  return (
    <View style={styles.root}>
      <PaperGrain />
      <StatusBar style="dark" />
      {/* Le clavier est géré par chaque écran (StepLayout) : il remonte la barre
          du bas et fait défiler vers le champ actif. */}
      <SafeAreaView style={styles.flex} edges={['top']}>
        <View style={styles.flex}>
          {chrome ? (
            <FlowHeader
              progress={progressPercent(step, steps)}
              onBack={canGoBack ? () => void back() : undefined}
              animateKey={step}
            />
          ) : null}
          <Animated.View key={step} entering={entering} style={styles.flex}>
            {renderStep()}
          </Animated.View>
        </View>
      </SafeAreaView>

      {finishing || finishError ? (
        <View style={styles.overlay}>
          {finishError ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorTitle}>Tes réponses n'ont pas pu être enregistrées</Text>
              <Text style={styles.errorText}>Vérifie ta connexion, puis réessaie. Rien n'est perdu.</Text>
              <PrimaryButton label="Réessayer" onPress={() => void finish()} />
            </View>
          ) : (
            <ActivityIndicator color={colors.rose} size="large" />
          )}
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(250,250,250,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  errorCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: 22,
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  errorTitle: { fontFamily: fontFamilies.bold, fontSize: 19, color: colors.ink, textAlign: 'center' },
  errorText: { fontFamily: fontFamilies.regular, fontSize: 15, lineHeight: 21, color: colors.inkMuted, textAlign: 'center' },
})
