/**
 * PromesseFlowModal — flux automatisé "Analyser la promesse" depuis une analyse
 * INCI existante. Port mobile du web `PromesseFlowModal.tsx`.
 *
 * Pipeline :
 *   1. **identifying**       — invoke `promesse-identify` avec l'INCI + nom
 *                              produit. L'Edge Function utilise un LLM pour
 *                              trouver des candidats produits sur internet.
 *   2. **pickCandidate**     — montre la liste des candidats trouvés
 *                              (nom, marque, source URL, confidence). User
 *                              choisit lequel correspond à son produit.
 *   3. **fetchingDescription**— invoke `promesse-fetch-description` qui scrape
 *                              la page e-commerce et extrait la description
 *                              marketing (claims).
 *   4. **runningCoherence**  — invoke `coherence-analyze` avec analysisId +
 *                              description → génère le verdict de cohérence.
 *   5. **redirecting**       — navigue vers /promesses/[id].
 *
 * Fallbacks :
 *   - Si identify renvoie `notFound` → bascule sur **manualPromise** (textarea
 *     pour saisir la promesse soi-même).
 *   - Si fetch-description renvoie `notFound` → bascule sur manualPromise.
 *   - Erreurs réseau / 5xx → écran **error** avec bouton "Réessayer" + fallback
 *     vers le wizard manuel `/promesses/nouvelle`.
 */

import { type FC, useCallback, useEffect, useRef, useState } from 'react'
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useRouter } from 'expo-router'

import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { ROUTES } from '@/constants/routes'
import { openOffer } from '@/lib/offer/openOffer'
import { phCapture } from '@/lib/analytics/posthog'
import { supabase } from '@/lib/supabase/client'
import { isNoCreditsResponse } from '@/lib/credits/exhaustedStore'
import { PaperGrain } from '@/components/design/PaperGrain'
import { StepChecklist } from '@/components/shared/StepChecklist'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { runAfterModalClose } from '@/lib/navigation/afterModalClose'
import { LONG_AI_TIMEOUT_MS } from '@/lib/supabase/fetchTimeout'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useNoAnswerLine } from '@/hooks/useNoAnswerLine'

/** Une feuille pageSheet iOS met un peu plus longtemps à se retirer. */
const PAGE_SHEET_DISMISS_MS = 550

const MIN_MANUAL_DESC = 30
const MAX_MANUAL_DESC = 4000

/**
 * Détecte un 429 « plus de réponse » sur une réponse d'Edge Function. Le serveur
 * ne prend qu'une réponse pour tout le parcours, au verdict (`coherence-analyze`).
 *
 * N'ouvre PAS la feuille globale du bilan : cette feuille-ci est
 * une pageSheet, iOS refuse d'en présenter une autre par-dessus (et sur Android
 * son « Voir Premium » poussait /offre SOUS cette feuille). Le refus s'affiche
 * donc ici, avec son propre bouton « Voir Premium ».
 */
const isCreditsRefusal = (error: unknown, response: Response | undefined): Promise<boolean> =>
  // Un 429 de rate-limit (sans `code`/`credits`) n'est PAS un épuisement.
  isNoCreditsResponse(error, response)

/**
 * Étapes cochées pendant chaque attente (28/09/2026, à la place du spinner et
 * des phrases tournantes). Les premières se cochent au temps, la dernière à la
 * vraie réponse du serveur (voir StepChecklist).
 */
const IDENTIFY_STEPS = [
  'Lecture de la composition',
  'Recherche du produit sur le web',
  'Comparaison des fiches trouvées',
] as const

const FETCH_STEPS = [
  'Ouverture de la fiche produit',
  'Extraction des promesses marketing',
  'Nettoyage du texte de la marque',
] as const

const COHERENCE_STEPS = [
  'Lecture des promesses',
  'Confrontation à la composition',
  'Calcul de la cohérence',
] as const

type Step =
  | 'identifying'
  | 'pickCandidate'
  | 'fetchingDescription'
  | 'manualPromise'
  | 'runningCoherence'
  | 'redirecting'
  | 'error'

interface Candidate {
  name: string
  brand: string | null
  productType: string | null
  sourceUrl: string
  confidence?: number
}

interface Props {
  visible: boolean
  onClose: () => void
  inci: string
  productLabel: string | null
  brand: string | null
  productType: string | null
  analysisId: string | null
}

export const PromesseFlowModal: FC<Props> = ({
  visible,
  onClose,
  inci,
  productLabel,
  brand,
  productType,
  analysisId,
}) => {
  const router = useRouter()
  const [step, setStep] = useState<Step>('identifying')
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [manualDescription, setManualDescription] = useState('')
  const [notFoundReason, setNotFoundReason] = useState<string | null>(null)
  // Refus faute de crédits : « Voir Premium » au lieu de « Réessayer » (qui
  // reboucherait sur le même refus).
  const [noCredits, setNoCredits] = useState(false)
  const premium = useIsPremium()
  const noAnswer = useNoAnswerLine()
  useEffect(() => {
    if (noCredits && !premium) phCapture('lock_viewed', { source: 'promise' })
  }, [noCredits, premium])
  // Une session par ouverture : une réponse arrivée après la fermeture (ou
  // pendant une session suivante) est ignorée, sinon elle pouvait cocher la
  // liste suivante et pousser la promesse d'un autre produit.
  const sessionRef = useRef(0)
  // « Réessayer » relance l'étape qui a échoué, pas toujours l'identification.
  const retryRef = useRef<(() => void) | null>(null)
  // La réponse du serveur est arrivée : la checklist coche le reste, PUIS on
  // passe à la suite (`nextRef`), pour qu'on la voie entièrement cochée.
  const [phaseDone, setPhaseDone] = useState(false)
  const nextRef = useRef<(() => void) | null>(null)
  const finishPhase = useCallback((next: () => void) => {
    nextRef.current = next
    setPhaseDone(true)
  }, [])
  const onPhaseCompleted = useCallback(() => {
    const next = nextRef.current
    nextRef.current = null
    next?.()
  }, [])

  // ── 3. Lancement coherence-analyze ────────────────────────────────────
  const runCoherence = useCallback(
    // `cacheable` = false pour une promesse COLLÉE manuellement → pas de cache
    // cross-user (texte perso). True pour une promesse récupérée automatiquement.
    async (description: string, cacheable = true) => {
      const desc = description.slice(0, MAX_MANUAL_DESC).trim()
      // Sans analysisId on ne peut pas lier la cohérence → bascule wizard
      if (!analysisId) {
        onClose()
        runAfterModalClose(() =>
          router.push({
            pathname: ROUTES.PROMESSES.NOUVELLE,
            params: { description: desc },
          }),
        PAGE_SHEET_DISMISS_MS)
        return
      }
      const sid = sessionRef.current
      retryRef.current = () => void runCoherence(description, cacheable)
      setPhaseDone(false)
      setStep('runningCoherence')
      setErrorMsg(null)
      setNoCredits(false)
      try {
        const { data, error, response } = await supabase.functions.invoke('coherence-analyze', {
          body: { analysis_id: analysisId, description: desc, cacheable },
          timeout: LONG_AI_TIMEOUT_MS,
        })
        if (sid !== sessionRef.current) return
        if (error) {
          const refused = await isCreditsRefusal(error, response)
          if (sid !== sessionRef.current) return
          setNoCredits(refused)
          setErrorMsg(refused ? null : "Échec de l'analyse de cohérence.")
          setStep('error')
          return
        }
        const res = data as { id?: string } | null
        if (!res?.id) {
          setErrorMsg('Réponse serveur invalide.')
          setStep('error')
          return
        }
        const id = res.id
        finishPhase(() => {
          setStep('redirecting')
          onClose()
          runAfterModalClose(() => router.push(ROUTES.PROMESSES.DETAIL(id)), PAGE_SHEET_DISMISS_MS)
        })
      } catch {
        if (sid !== sessionRef.current) return
        setErrorMsg('Connexion impossible.')
        setStep('error')
      }
    },
    [analysisId, onClose, router, finishPhase],
  )

  // ── 1. Identification automatique au montage ─────────────────────────
  const identify = useCallback(async () => {
    const sid = sessionRef.current
    retryRef.current = null // défaut de « Réessayer » : l'identification
    setPhaseDone(false)
    setStep('identifying')
    setErrorMsg(null)
    setNoCredits(false)
    try {
      const { data, error, response } = await supabase.functions.invoke('promesse-identify', {
        body: { inci, productLabel, brand, productType },
        timeout: LONG_AI_TIMEOUT_MS,
      })
      if (sid !== sessionRef.current) return
      if (error) {
        const refused = await isCreditsRefusal(error, response)
        if (sid !== sessionRef.current) return
        setNoCredits(refused)
        setErrorMsg(
          refused ? null : 'Identification impossible. Réessaie ou saisis la promesse manuellement.',
        )
        setStep('error')
        return
      }
      const res = data as
        | { notFound?: boolean; candidates?: Candidate[]; reason?: string }
        | null
      if (res?.notFound) {
        setNotFoundReason(res.reason ?? null)
        setStep('manualPromise')
        return
      }
      const list = res?.candidates ?? []
      if (list.length === 0) {
        setStep('manualPromise')
        return
      }
      finishPhase(() => {
        setCandidates(list)
        setStep('pickCandidate')
      })
    } catch {
      if (sid !== sessionRef.current) return
      setErrorMsg('Connexion impossible.')
      setStep('error')
    }
  }, [inci, productLabel, brand, productType, finishPhase])

  // Réinitialise et identifie à chaque OUVERTURE seulement. Dépendre de
  // `identify` relançait l'identification (et un débit) dès que la fiche
  // analyse se revalidait pendant que la feuille était ouverte.
  const identifyRef = useRef(identify)
  identifyRef.current = identify
  useEffect(() => {
    sessionRef.current += 1
    nextRef.current = null
    if (!visible) return
    setCandidates([])
    setErrorMsg(null)
    setNoCredits(false)
    setManualDescription('')
    setNotFoundReason(null)
    void identifyRef.current()
  }, [visible])

  // ── 2. Choix d'un candidat → fetch description → coherence ────────────
  const pickCandidate = useCallback(
    async (c: Candidate) => {
      const sid = sessionRef.current
      retryRef.current = () => void pickCandidate(c)
      setPhaseDone(false)
      setStep('fetchingDescription')
      setErrorMsg(null)
      setNoCredits(false)
      try {
        const { data, error, response } = await supabase.functions.invoke(
          'promesse-fetch-description',
          {
            body: {
              sourceUrl: c.sourceUrl,
              candidateName: c.name,
              brand: c.brand,
              productType: c.productType,
              analysisId,
            },
            timeout: LONG_AI_TIMEOUT_MS,
          },
        )
        if (sid !== sessionRef.current) return
        if (error) {
          const refused = await isCreditsRefusal(error, response)
          if (sid !== sessionRef.current) return
          setNoCredits(refused)
          setErrorMsg(
            refused
              ? null
              : 'Impossible de récupérer la description du produit. Tu peux la saisir manuellement.',
          )
          setStep('error')
          return
        }
        const res = data as
          | { notFound?: boolean; description?: string; reason?: string }
          | null
        if (res?.notFound || !res?.description) {
          setNotFoundReason(res?.reason ?? null)
          setStep('manualPromise')
          return
        }
        const description = res.description
        finishPhase(() => void runCoherence(description))
      } catch {
        if (sid !== sessionRef.current) return
        setErrorMsg('Connexion impossible pendant la récupération.')
        setStep('error')
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [analysisId, runCoherence, finishPhase],
  )

  const submitManual = useCallback(() => {
    const desc = manualDescription.trim()
    if (desc.length < MIN_MANUAL_DESC) {
      setErrorMsg(
        `Décris la promesse en au moins ${MIN_MANUAL_DESC} caractères.`,
      )
      return
    }
    setErrorMsg(null)
    // Promesse COLLÉE → pas de cache cross-user.
    void runCoherence(desc, false)
  }, [manualDescription, runCoherence])

  // ── Rendus par étape ──────────────────────────────────────────────────

  // Une clé par phase : chaque attente repart d'une liste vierge.
  const renderChecklist = (key: string, title: string, steps: readonly string[]) => (
    <View style={styles.centered}>
      <Text style={styles.loadingTitle}>{title}</Text>
      <View style={styles.checklist}>
        <StepChecklist key={key} steps={steps} complete={phaseDone} onCompleted={onPhaseCompleted} />
      </View>
    </View>
  )

  const renderIdentifying = () => renderChecklist('identify', 'Recherche du produit', IDENTIFY_STEPS)

  const renderPickCandidate = () => (
    <ScrollView
      contentContainerStyle={styles.scroll}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.h2}>On a trouvé ces produits</Text>
      <Text style={styles.subtitle}>
        Sélectionne celui qui correspond à ton produit. On va ensuite récupérer
        sa promesse marketing pour la comparer à la composition.
      </Text>
      <View style={styles.candidates}>
        {candidates.map((c, i) => {
          const conf = c.confidence != null ? Math.round(c.confidence * 100) : null
          return (
            <Pressable
              key={`${c.sourceUrl}-${i}`}
              style={styles.candidateRow}
              onPress={() => void pickCandidate(c)}
              haptic="primary"
            >
              <View style={styles.candidateMain}>
                {c.brand ? (
                  <Text style={styles.candidateBrand}>{c.brand}</Text>
                ) : null}
                <Text style={styles.candidateName} numberOfLines={2}>
                  {c.name}
                </Text>
                <View style={styles.candidateMeta}>
                  <Ionicons name="globe-outline" size={11} color={colors.inkLight} />
                  <Text style={styles.candidateUrl} numberOfLines={1}>
                    {hostnameOf(c.sourceUrl)}
                  </Text>
                  {conf !== null ? (
                    <Text style={styles.candidateConf}>· {conf}% confiance</Text>
                  ) : null}
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.inkLight} />
            </Pressable>
          )
        })}
      </View>
      <Pressable
        style={styles.linkBtn}
        onPress={() => setStep('manualPromise')}
      >
        <Text style={styles.linkText}>Aucun ne correspond : saisir la promesse</Text>
      </Pressable>
    </ScrollView>
  )

  const renderFetching = () => renderChecklist('fetch', 'Récupération de la promesse', FETCH_STEPS)

  const renderRunning = () => renderChecklist('coherence', 'Analyse de cohérence', COHERENCE_STEPS)

  const renderManual = () => {
    const len = manualDescription.length
    return (
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.h2}>Saisis la promesse marketing</Text>
        {notFoundReason ? (
          <View style={styles.warnBox}>
            <Ionicons name="information-circle-outline" size={14} color={colors.warning} />
            <Text style={styles.warnText}>
              {notFoundReason}. Tu peux coller toi-même la description du produit.
            </Text>
          </View>
        ) : (
          <Text style={styles.subtitle}>
            Colle le texte marketing qui apparaît sur l’emballage ou la fiche
            produit en ligne (min. {MIN_MANUAL_DESC} caractères).
          </Text>
        )}
        <View style={styles.textareaWrap}>
          <TextInput
            style={styles.textarea}
            value={manualDescription}
            onChangeText={(t) => setManualDescription(t.slice(0, MAX_MANUAL_DESC))}
            placeholder={
              'Ex : Cette crème densifiante anti-chute booste la pousse, renforce l’ancrage du cheveu et hydrate intensément. Composition à base d’huile d’argan, panthénol et caféine.'
            }
            placeholderTextColor={colors.inkLight}
            selectionColor={colors.textSelection}
            multiline
            textAlignVertical="top"
            autoCapitalize="sentences"
          />
        </View>
        <View style={styles.counterRow}>
          <Text style={[styles.counter, len < MIN_MANUAL_DESC && styles.counterWarn]}>
            {len} caractères
          </Text>
          <Text style={styles.counter}>
            min {MIN_MANUAL_DESC} · max {MAX_MANUAL_DESC}
          </Text>
        </View>
        {errorMsg ? <Text style={styles.errorInline}>{errorMsg}</Text> : null}
        <Pressable
          style={[
            styles.cta,
            (len < MIN_MANUAL_DESC || step === 'runningCoherence') && styles.ctaDisabled,
          ]}
          disabled={len < MIN_MANUAL_DESC || step === 'runningCoherence'}
          onPress={submitManual}
          haptic="primary"
        >
          <Ionicons name="sparkles" size={16} color="#FFFFFF" />
          <Text style={styles.ctaText}>Analyser la promesse</Text>
        </Pressable>
      </ScrollView>
    )
  }

  const renderError = () => (
    <View style={styles.centered}>
      <Ionicons name="alert-circle-outline" size={44} color={colors.warning} />
      <Text style={styles.loadingTitle}>{noCredits ? "Est-ce qu'il tient sa promesse ?" : 'Oups'}</Text>
      <Text style={styles.loadingHint}>{noCredits ? noAnswer : (errorMsg ?? 'Une erreur est survenue.')}</Text>
      {noCredits ? (
        <>
          {premium ? null : (
            <Pressable
              style={styles.cta}
              onPress={() => {
                phCapture('lock_tapped', { source: 'promise' })
                onClose()
                runAfterModalClose(() => openOffer('promise'), PAGE_SHEET_DISMISS_MS)
              }}
              haptic="primary"
            >
              <Text style={styles.ctaText}>Voir Premium</Text>
            </Pressable>
          )}
          <Pressable style={styles.linkBtn} onPress={onClose}>
            <Text style={styles.linkText}>Plus tard</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Pressable
            style={styles.cta}
            onPress={() => (retryRef.current ? retryRef.current() : void identify())}
            haptic="primary"
          >
            <Text style={styles.ctaText}>Réessayer</Text>
          </Pressable>
          <Pressable
            style={styles.linkBtn}
            onPress={() => {
              onClose()
              runAfterModalClose(() => router.push(ROUTES.PROMESSES.NOUVELLE), PAGE_SHEET_DISMISS_MS)
            }}
          >
            <Text style={styles.linkText}>Saisir la promesse manuellement</Text>
          </Pressable>
        </>
      )}
    </View>
  )

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safe} edges={['top']}>
        <PaperGrain />
        <View style={styles.header}>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            style={styles.closeBtn}
            accessibilityRole="button"
            accessibilityLabel="Fermer"
          >
            <Ionicons name="close" size={20} color={colors.ink} />
          </Pressable>
          <Text style={styles.title} numberOfLines={1}>
            Analyser la promesse
          </Text>
          <View style={styles.closeSpace} />
        </View>
        <View style={styles.body}>
          {step === 'identifying' && renderIdentifying()}
          {step === 'pickCandidate' && renderPickCandidate()}
          {step === 'fetchingDescription' && renderFetching()}
          {step === 'manualPromise' && renderManual()}
          {step === 'runningCoherence' && renderRunning()}
          {step === 'redirecting' && renderRunning()}
          {step === 'error' && renderError()}
        </View>
      </SafeAreaView>
    </Modal>
  )
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderMuted,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.gray100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** La place de la croix, à droite, pour garder le titre au milieu. */
  closeSpace: { width: 36 },
  title: { fontFamily: fontFamilies.semiBold, fontSize: 16, color: colors.ink },
  body: { flex: 1, paddingHorizontal: spacing.lg },
  scroll: { paddingVertical: spacing.lg, paddingBottom: spacing.xl },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  loadingTitle: {
    fontFamily: fontFamilies.bold,
    fontSize: 20,
    color: colors.ink,
    textAlign: 'center',
  },
  checklist: { width: '100%', maxWidth: 340, marginTop: spacing.xl },
  loadingHint: {
    ...typography.small,
    color: colors.inkMuted,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  h2: { ...typography.h4, color: colors.ink, marginBottom: spacing.sm },
  subtitle: {
    ...typography.small,
    color: colors.inkMuted,
    marginBottom: spacing.lg,
    lineHeight: 21,
  },
  candidates: { gap: spacing.sm, marginBottom: spacing.lg },
  candidateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.base,
  },
  candidateMain: { flex: 1, minWidth: 0 },
  candidateBrand: {
    ...typography.caption,
    color: colors.inkMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  candidateName: { ...typography.smallSemiBold, color: colors.ink },
  candidateMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  candidateUrl: { ...typography.caption, color: colors.inkLight, flexShrink: 1 },
  candidateConf: { ...typography.caption, color: colors.inkLight },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.rose,
    borderRadius: radius.full,
    paddingVertical: 14,
    paddingHorizontal: spacing.xl,
    marginTop: spacing.md,
  },
  ctaDisabled: { opacity: 0.5 },
  ctaText: { ...typography.button, color: '#FFFFFF' },
  linkBtn: { paddingVertical: spacing.md, alignItems: 'center' },
  linkText: { ...typography.smallSemiBold, color: colors.roseDeep },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: colors.warningSoft,
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  warnText: { ...typography.xs, color: colors.ink, flex: 1, lineHeight: 18 },
  textareaWrap: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  textarea: {
    ...typography.small,
    color: colors.ink,
    minHeight: 160,
    maxHeight: 280,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    lineHeight: 22,
  },
  counterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  counter: { ...typography.caption, color: colors.inkLight },
  counterWarn: { color: colors.warning },
  errorInline: {
    ...typography.xs,
    color: colors.roseDeep,
    marginBottom: spacing.sm,
  },
})
