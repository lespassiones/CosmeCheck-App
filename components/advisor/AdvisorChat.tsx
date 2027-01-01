/**
 * La discussion avec Perle.
 *
 * - Rien d'écrit encore : son visage, une question, quatre exemples à toucher.
 * - Ensuite, ce que la personne demande à droite, ce que Perle répond à gauche. Son
 *   visage n'est qu'à côté de sa dernière réponse.
 * - La vue suit la réponse qui s'écrit, puis s'arrête quand la question arrive en haut :
 *   une longue réponse se lit depuis son début.
 * - Envoi en STREAMING (`lib/advisor/agentClient`), repli sur l'appel bloquant.
 * - Fonction coupée, réseau, pas de session : une bulle le dit, jamais de plantage.
 */

import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FC,
  type ReactNode,
} from 'react'
import {
  AccessibilityInfo,
  ActivityIndicator,
  DeviceEventEmitter,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { CREDITS_EXHAUSTED_EVENT } from '@/lib/credits/exhaustedStore'
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { Image } from 'expo-image'
import { useRouter } from 'expo-router'
import { useQueryClient } from '@tanstack/react-query'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { supabase } from '@/lib/supabase/client'
import { useLaunchAlternative } from '@/hooks/useLaunchAlternative'
import { AlternativesCarousel } from '@/components/analysis/AlternativesCarousel'
import { ProcessingOverlay } from '@/components/shared/ProcessingOverlay'
import { QuietButton } from '@/components/design/QuietButton'
import { listEntering } from '@/components/design/motion'
import { PERLE_AVATAR } from '@/components/onboarding/flow/ui'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { VoiceMicButton } from '@/components/advisor/VoiceMicButton'
import { keyboardPadding, useKeyboardAwareScroll } from '@/hooks/useKeyboardHeight'
import { useNoAnswerLine } from '@/hooks/useNoAnswerLine'
import { useVoiceDictation } from '@/hooks/useVoiceDictation'
import {
  askAdvisorAgent,
  askAdvisorAgentStreaming,
  AdvisorNoCreditsError,
  AdvisorRateLimitError,
  AdvisorUnavailableError,
  AdvisorStreamUnsupportedError,
  type AdvisorAgentResult,
} from '@/lib/advisor/agentClient'
import { prefetchProductsAnalyses } from '@/lib/analysis/eanAnalysisPrefetch'
import {
  createConversation,
  saveAdvisorMessage,
  type StoredMessage,
} from '@/lib/advisor/conversations'
import type { AlternativeProduct } from '@/lib/analysis/alternativesFilter'

type ChatMsg = {
  role: 'user' | 'assistant'
  content: string
  /** Bulle d'erreur locale (auth/réseau/crédits) : pas de bouton reco dessus. */
  errorMsg?: boolean
  /** Intention produit décidée par l'agent : 'offer' → bouton « Montre-moi
   *  des produits » proposé quand aucun produit n'est affiché ; 'none' → aucun bouton. */
  productOffer?: 'none' | 'offer'
  /** Une recommandation produit a été demandée pour ce message. */
  recoTried?: boolean
  /** Recherche des produits en cours. */
  recoLoading?: boolean
  /** Produits recommandés à afficher en carrousel sous la bulle. */
  products?: AlternativeProduct[]
  /** Critères de la reco (pour le « Voir plus » qui ouvre la page paginée). */
  recoCriteria?: { ingredients: string[]; form: string | null; exclude?: string[] }
  /** Raison d'un carrousel vide : 'restrictions' (tout filtré) ou 'none' (rien trouvé). */
  recoEmptyReason?: 'restrictions' | 'none' | null
  /** Compromis proposé quand aucune reco ne coche TOUTES les contraintes ad-hoc. */
  recoRelaxation?: {
    keptLabels: string[]
    droppedLabels: string[]
    products: AlternativeProduct[]
  } | null
}

/** La saison du moment : en juillet, « pour l'hiver » n'aide personne. */
const SEASON = ["l'hiver", 'le printemps', "l'été", "l'automne"][Math.floor(((new Date().getMonth() + 1) % 12) / 3)]

const SUGGESTED_PROMPTS = [
  'Que penses-tu de ma routine ?',
  'Conseille-moi une crème pour ma peau',
  'Quels ingrédients éviter selon mon profil ?',
  `Comment ajuster ma routine pour ${SEASON} ?`,
]

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? ''

/**
 * Message envoyé à l'agent quand l'utilisateur tape le bouton « Montre-moi des
 * produits » (affiché sous une réponse SANS produits). Il n'apparaît pas
 * comme bulle : seul le carrousel du message concerné se remplit.
 */
const RECO_REQUEST_PROMPT = 'Montre-moi des produits recommandés adaptés à ma demande.'

interface AdvisorChatProps {
  firstName: string | null
  /** Ce que Perle sait d'elle, en deux mots : « Peau mixte · 2 préoccupations ». */
  profile: string
  onProfile: () => void
  /** Conversation existante à reprendre (sinon nouvelle conversation). */
  conversationId?: string | null
  /** Messages d'une conversation chargée depuis l'historique. */
  initialMessages?: StoredMessage[] | null
  /** Notifie le parent quand une nouvelle conversation est créée (1er message). */
  onConversationCreated?: (id: string) => void
  /** Une réponse est en cours : le parent bloque « Nouvelle conversation » et « Historique ». */
  onBusyChange?: (busy: boolean) => void
  /**
   * Rang du chat dans l'entrée échelonnée de la page : la conversation, puis la
   * saisie (rangs n et n+1).
   */
  entranceIndex?: number
}

/** Pas de l'entrée échelonnée de la page Advisor (ms entre deux éléments). */
export const ADVISOR_ENTER_STEP = 80

export const AdvisorChat: FC<AdvisorChatProps> = ({
  firstName,
  profile,
  onProfile,
  conversationId = null,
  initialMessages = null,
  onConversationCreated,
  onBusyChange,
  entranceIndex = 0,
}) => {
  const [messages, setMessages] = useState<ChatMsg[]>(() =>
    (initialMessages ?? []).map((m) => ({
      role: m.role,
      content: m.content,
      products: m.products ?? undefined,
      recoCriteria: m.recoCriteria ?? undefined,
      recoTried: !!(m.products && m.products.length > 0) || !!m.recoCriteria,
    })),
  )
  const [input, setInput] = useState('')
  // Dictée vocale : le texte s'écrit dans la saisie pendant qu'on parle.
  const inputRef = useRef(input)
  inputRef.current = input
  const dictation = useVoiceDictation({
    getText: () => inputRef.current,
    setText: (t) => {
      inputRef.current = t
      setInput(t)
    },
  })
  const [streaming, setStreaming] = useState(false)
  // Ce que Perle est vraiment en train de faire, dit par le serveur (« J'analyse
  // 12 produits… »).
  const [liveStatus, setLiveStatus] = useState<string | null>(null)
  const scrollRef = useRef<ScrollView>(null)
  // Où la vue s'arrête quand la conversation s'allonge : la dernière question en haut,
  // ou tout en bas quand la personne vient de demander des produits.
  const stop = useRef<number | 'end' | null>(null)
  // Une conversation reprise s'ouvre directement sur sa dernière question.
  const opened = useRef(false)
  const still = useReducedMotion()
  const insets = useSafeAreaInsets()
  const { keyboardHeight, prepareTouch } = useKeyboardAwareScroll()
  const { analyze, isAnalyzing } = useLaunchAlternative()
  const router = useRouter()
  const qc = useQueryClient()
  const noAnswer = useNoAnswerLine()
  // Id de la conversation courante (créée à la volée au 1er message).
  const convIdRef = useRef<string | null>(conversationId)

  const follow = useCallback(() => {
    const scroll = scrollRef.current
    if (!scroll || stop.current === null) return
    const animated = opened.current
    if (stop.current === 'end') scroll.scrollToEnd({ animated })
    else scroll.scrollTo({ y: stop.current, animated })
  }, [])

  useEffect(() => {
    const id = setTimeout(() => {
      opened.current = true
    }, 400)
    return () => clearTimeout(id)
  }, [])

  // Le clavier s'ouvre : la fin de la conversation reste en vue.
  const talking = messages.length > 0
  useEffect(() => {
    if (keyboardHeight === 0 || !talking) return
    const id = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80)
    return () => clearTimeout(id)
  }, [keyboardHeight, talking])

  const send = useCallback(
    async (rawText: string) => {
      const text = rawText.trim()
      if (!text || streaming) return
      setLiveStatus(null)
      setStreaming(true)

      // Historique envoyé à l'agent : plain {role, content}. L'agent ne parse pas de
      // bloc technique : le contenu visible suffit (le serveur tronque aux 12 derniers
      // tours).
      const apiMessages = [
        ...messages.map((m) => ({ role: m.role, content: m.content })),
        { role: 'user' as const, content: text },
      ]
      setMessages((prev) => [...prev, { role: 'user', content: text }, { role: 'assistant', content: '' }])
      setInput('')

      // Persistance historique (best-effort) : conversation créée au 1er message.
      let convId = convIdRef.current
      if (!convId) {
        // Hors du try plus bas : une erreur ici laissait `streaming` à vrai et la
        // saisie grisée pour de bon. Historique = best-effort.
        convId = await createConversation(text).catch(() => null)
        if (convId) {
          convIdRef.current = convId
          onConversationCreated?.(convId)
        }
      }
      if (convId) void saveAdvisorMessage(convId, { role: 'user', content: text })

      // Pour sauvegarder la réponse de l'assistant en fin de tour.
      let finalAssistant = ''
      let finalProducts: AlternativeProduct[] = []

      const updateLastAssistant = (patch: Partial<ChatMsg>) =>
        setMessages((prev) => {
          const copy = [...prev]
          copy[copy.length - 1] = { ...copy[copy.length - 1], ...patch, role: 'assistant' }
          return copy
        })

      const failWith = (msg: string) => updateLastAssistant({ content: msg, errorMsg: true })

      try {
        const { data: sessionData } = await supabase.auth.getSession()
        const token = sessionData.session?.access_token
        if (!token || !SUPABASE_URL) {
          failWith("Je ne parviens pas à m'authentifier. Reconnecte-toi puis réessaie.")
          return
        }

        // EAN déjà affichés dans la conversation → l'agent les exclut pour que
        // « montre-m'en d'autres » renvoie de NOUVEAUX produits.
        const seenEans = Array.from(
          new Set(
            messages.flatMap((m) => (m.products ?? []).map((p) => p.ean)).filter(Boolean),
          ),
        )
        // Agent : on tente le STREAMING (événements de progression réels pendant
        // la phase outils → on affiche « Je cherche… », « J'analyse N produits… »).
        // Le `result` final (texte + produits DÉJÀ vérifiés côté serveur) est
        // identique au mode bloquant. Si le runtime ne sait pas lire le flux, on
        // retombe proprement sur l'appel bloquant (mêmes données).
        let result: AdvisorAgentResult
        try {
          result = await askAdvisorAgentStreaming(apiMessages, token, seenEans, (s) =>
            setLiveStatus(s.label),
          )
        } catch (streamErr) {
          if (streamErr instanceof AdvisorStreamUnsupportedError) {
            result = await askAdvisorAgent(apiMessages, token, seenEans)
          } else {
            throw streamErr
          }
        }
        finalAssistant = result.reply
        finalProducts = result.products

        // Une fois la réponse reçue, on rend la main à l'animation typewriter :
        // le statut live n'a plus lieu d'être.
        setLiveStatus(null)
        // Mémorise l'intention produit décidée par l'agent (pilote le bouton).
        // Posée avant le typewriter : les updates de contenu la préservent (spread).
        updateLastAssistant({ productOffer: result.productOffer })

        // 1) Dévoilement progressif du texte (~1,2 s max quelle que soit la longueur),
        // d'un coup quand la personne a coupé les animations.
        const full = finalAssistant
        const steps = still ? 1 : Math.min(full.length, 46)
        const chunk = Math.max(1, Math.ceil(full.length / steps))
        for (let i = chunk; i < full.length; i += chunk) {
          updateLastAssistant({ content: full.slice(0, i) })
          await new Promise((r) => setTimeout(r, 26))
        }
        updateLastAssistant({ content: full })
        AccessibilityInfo.announceForAccessibility(full.replace(/[*_`]/g, ''))

        // 2) Puis les cartes produit (vérifiées) apparaissent, juste après le texte.
        if (result.products.length > 0) {
          await new Promise((r) => setTimeout(r, 180))
          updateLastAssistant({
            products: result.products,
            recoTried: true,
            recoLoading: false,
            recoEmptyReason: null,
            recoRelaxation: null,
            recoCriteria: undefined,
          })
          // Préchargement LECTURE SEULE des analyses → clic instantané ensuite.
          prefetchProductsAnalyses(qc, result.products.map((p) => p.ean))
        }

        // Sauvegarde la réponse (avec ses produits vérifiés) dans l'historique.
        if (convId) {
          void saveAdvisorMessage(convId, {
            role: 'assistant',
            content: finalAssistant,
            products: finalProducts,
            recoCriteria: null,
          })
        }
      } catch (err) {
        if (err instanceof AdvisorNoCreditsError) {
          failWith(noAnswer)
          // Ouvre la feuille « Ton bilan ».
          DeviceEventEmitter.emit(CREDITS_EXHAUSTED_EVENT, { used: err.used, limit: err.limit })
        } else if (err instanceof AdvisorRateLimitError) {
          failWith('Tu vas un peu vite. Attends une minute, puis réessaie.')
        } else if (err instanceof AdvisorUnavailableError) {
          failWith('Je ne peux pas te répondre pour le moment. Réessaie dans un instant.')
        } else {
          failWith('Connexion interrompue. Vérifie ta connexion et réessaie.')
        }
      } finally {
        setStreaming(false)
        setLiveStatus(null)
        // L'agent débite le(s) crédit(s) côté serveur → on rafraîchit la pastille.
        void qc.invalidateQueries({ queryKey: ['credits'] })
      }
    },
    [messages, streaming, qc, noAnswer, still],
  )

  // L'utilisateur accepte le compromis : on charge le set relâché dans le carrousel.
  const acceptRelaxation = useCallback((index: number) => {
    setMessages((prev) =>
      prev.map((mm, idx) =>
        idx === index && mm.recoRelaxation
          ? { ...mm, products: mm.recoRelaxation.products, recoEmptyReason: null, recoRelaxation: null }
          : mm,
      ),
    )
  }, [])

  // Bouton « Montre-moi des produits » (sous la dernière réponse sans
  // produits) : relance l'agent avec l'historique + une demande de reco explicite.
  // Le texte de la bulle ne change pas ; seul le carrousel du message se remplit.
  const [recoRequesting, setRecoRequesting] = useState(false)

  // Changer de conversation pendant une réponse (ou une demande de
  // recommandations) remontait le chat en pleine animation et faisait
  // disparaître un résultat déjà payé.
  useEffect(() => {
    onBusyChange?.(streaming || recoRequesting)
  }, [streaming, recoRequesting, onBusyChange])

  const requestReco = useCallback(
    async (index: number) => {
      if (streaming || recoRequesting) return
      stop.current = 'end'
      setRecoRequesting(true)
      setMessages((prev) =>
        prev.map((m, i) => (i === index ? { ...m, recoTried: true, recoLoading: true } : m)),
      )
      try {
        const { data: sessionData } = await supabase.auth.getSession()
        const token = sessionData.session?.access_token
        if (!token || !SUPABASE_URL) throw new AdvisorUnavailableError()

        const apiMessages = [
          ...messages
            .slice(0, index + 1)
            .filter((m) => !m.errorMsg)
            .map((m) => ({ role: m.role, content: m.content })),
          { role: 'user' as const, content: RECO_REQUEST_PROMPT },
        ]
        const seenEans = Array.from(
          new Set(
            messages.flatMap((m) => (m.products ?? []).map((p) => p.ean)).filter(Boolean),
          ),
        )
        const result = await askAdvisorAgent(apiMessages, token, seenEans)
        setMessages((prev) =>
          prev.map((m, i) =>
            i === index
              ? {
                  ...m,
                  recoLoading: false,
                  products: result.products,
                  recoEmptyReason: result.products.length === 0 ? 'none' : null,
                }
              : m,
          ),
        )
        if (result.products.length > 0) {
          prefetchProductsAnalyses(qc, result.products.map((p) => p.ean))
        }
      } catch (err) {
        // Échec : on retire l'état de chargement et on remet le bouton.
        setMessages((prev) =>
          prev.map((m, i) =>
            i === index ? { ...m, recoTried: false, recoLoading: false } : m,
          ),
        )
        if (err instanceof AdvisorNoCreditsError) {
          DeviceEventEmitter.emit(CREDITS_EXHAUSTED_EVENT, { used: err.used, limit: err.limit })
        }
      } finally {
        setRecoRequesting(false)
        void qc.invalidateQueries({ queryKey: ['credits'] })
      }
    },
    [messages, streaming, recoRequesting, qc],
  )

  // Envoi depuis la saisie : si la dictée tourne encore, on l'arrête et on
  // envoie tout ce qui a été dit (corrigé localement), sans attendre le moteur.
  const submitInput = useCallback(() => {
    const dictated = dictation.finishNow()
    void send(dictated ?? input)
  }, [dictation, send, input])

  const lastAsked = messages.map((m) => m.role).lastIndexOf('user')
  const lastIndex = messages.length - 1

  return (
    <View style={[styles.flex, { paddingBottom: keyboardPadding(keyboardHeight, insets.bottom, true) }]}>
      {/* La conversation arrive d'un bloc (premier écran ou conversation reprise) ;
          les messages envoyés ensuite ne rejouent pas cette entrée. */}
      <Animated.View entering={listEntering(entranceIndex, ADVISOR_ENTER_STEP)} style={styles.flex}>
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={talking ? styles.conversation : styles.welcome}
          onContentSizeChange={follow}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {talking ? null : (
            <>
              <Image source={PERLE_AVATAR} style={styles.face} contentFit="contain" />
              <Text style={styles.hello} accessibilityRole="header">
                {firstName ? `Salut ${firstName}.` : 'Salut.'}
                {'\n'}Que souhaites-tu savoir ?
              </Text>
              <View style={styles.asks}>
                {SUGGESTED_PROMPTS.map((p) => (
                  <Pressable
                    key={p}
                    onPress={() => {
                      dictation.finishNow()
                      void send(p)
                    }}
                    style={styles.ask}
                    accessibilityRole="button"
                    accessibilityLabel={`Demander : ${p}`}
                  >
                    <Text style={styles.askText}>{p}</Text>
                    <Ionicons name="arrow-forward" size={18} color={colors.inkLight} />
                  </Pressable>
                ))}
              </View>
              <Pressable
                onPress={onProfile}
                style={styles.profile}
                accessibilityRole="button"
                accessibilityLabel={`Ton profil beauté : ${profile}. Modifier`}
              >
                <Text style={styles.profileText} numberOfLines={1}>
                  {profile}
                </Text>
                <Text style={styles.profileEdit}>Modifier</Text>
              </Pressable>
            </>
          )}
          {messages.map((m, i) => (
            <Fragment key={i}>
              {m.role === 'user' ? (
                <View
                  style={styles.asked}
                  onLayout={
                    i === lastAsked
                      ? (e) => {
                          stop.current = Math.max(0, e.nativeEvent.layout.y - spacing.base)
                          follow()
                        }
                      : undefined
                  }
                >
                  <Text style={styles.askedText}>{m.content}</Text>
                </View>
              ) : (
                <Answer
                  content={m.content}
                  face={i === lastIndex}
                  doing={streaming && i === lastIndex ? (liveStatus ?? 'Je lis ta demande…') : null}
                />
              )}
              {/* « Montre-moi des produits » : uniquement sous la DERNIÈRE réponse, et
                  quand aucun produit n'a encore été demandé. */}
              {m.role === 'assistant' &&
              m.productOffer === 'offer' &&
              !m.recoTried &&
              !m.errorMsg &&
              m.content.length > 0 &&
              i === lastIndex &&
              !streaming ? (
                <QuietButton
                  label="Montre-moi des produits"
                  onPress={() => void requestReco(i)}
                  disabled={recoRequesting}
                  style={styles.showMe}
                />
              ) : null}
              {m.role === 'assistant' && m.recoTried ? (
                m.recoRelaxation && !m.recoLoading && (m.products?.length ?? 0) === 0 ? (
                  <View style={styles.relaxBox}>
                    <Text style={styles.answerText}>
                      {m.recoRelaxation.keptLabels.length > 0
                        ? `Aucun produit ne coche tout. J'en ai ${m.recoRelaxation.products.length} ${m.recoRelaxation.keptLabels.join(' et ')}, mais je ne peux pas garantir : ${m.recoRelaxation.droppedLabels.join(', ')}.`
                        : `Aucun produit ne respecte toutes ces contraintes dans notre base. J'ai ${m.recoRelaxation.products.length} produits du bon type (compatibles avec ton profil), mais je ne peux pas garantir : ${m.recoRelaxation.droppedLabels.join(', ')}.`}
                    </Text>
                    <QuietButton
                      label={`Voir ces ${m.recoRelaxation.products.length} produits`}
                      onPress={() => acceptRelaxation(i)}
                    />
                  </View>
                ) : (
                  <AlternativesCarousel
                    products={m.products ?? []}
                    isInitialLoading={!!m.recoLoading}
                    isEmpty={!m.recoLoading && (m.products?.length ?? 0) === 0}
                    analyzing={isAnalyzing}
                    showSeeAll={(m.products?.length ?? 0) >= 10 && !!m.recoCriteria}
                    onSelect={(p) => void analyze(p)}
                    onSeeAll={() => {
                      if (!m.recoCriteria) return
                      router.push({
                        pathname: '/advisor/recommendations',
                        params: {
                          ingredients: m.recoCriteria.ingredients.join(','),
                          form: m.recoCriteria.form ?? '',
                          exclude: m.recoCriteria.exclude?.join(',') ?? '',
                        },
                      })
                    }}
                    emptyText={
                      m.recoEmptyReason === 'restrictions'
                        ? 'Des produits vont avec ta demande, mais chacun contient un ingrédient que tu évites.'
                        : "Je n'ai pas trouvé de produit qui colle vraiment à ce besoin. Précise un peu et je recherche autrement."
                    }
                  />
                )
              ) : null}
            </Fragment>
          ))}
        </ScrollView>
      </Animated.View>

      {dictation.listening || dictation.status === 'correcting' || dictation.notice ? (
        <Animated.View
          entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)}
          exiting={FadeOut.duration(140).reduceMotion(ReduceMotion.System)}
          style={styles.dictationRow}
          accessibilityLiveRegion="polite"
        >
          {dictation.notice ? (
            <Text style={[styles.dictationText, styles.dictationNotice]}>{dictation.notice}</Text>
          ) : dictation.listening ? (
            <>
              <View style={styles.dictationDot} />
              <Text style={styles.dictationText}>Je t'écoute… touche le carré pour terminer</Text>
            </>
          ) : (
            <>
              <ActivityIndicator size="small" color={colors.inkMuted} />
              <Text style={styles.dictationText}>Je corrige les fautes…</Text>
            </>
          )}
        </Animated.View>
      ) : null}

      <Animated.View entering={listEntering(entranceIndex + 1, ADVISOR_ENTER_STEP)} style={styles.inputBar}>
        <TextInput
          value={input}
          onChangeText={setInput}
          onPressIn={streaming || dictation.listening ? undefined : prepareTouch}
          placeholder={
            streaming ? 'Perle te répond…' : dictation.listening ? 'Parle, je t’écris…' : 'Pose ta question…'
          }
          placeholderTextColor={colors.inkMuted}
          // Pendant la dictée, le moteur écrit dans la saisie : pas de frappe
          // en même temps (les deux se marcheraient dessus).
          editable={!streaming && !dictation.listening}
          maxLength={500}
          selectionColor={colors.textSelection}
          style={[styles.input, dictation.listening && styles.inputListening]}
          multiline
          onSubmitEditing={submitInput}
          blurOnSubmit
          returnKeyType="send"
          accessibilityLabel="Ta question à Perle"
          testID="advisor-input"
        />
        {dictation.available ? (
          <VoiceMicButton
            listening={dictation.listening}
            disabled={streaming}
            level={dictation.level}
            onPress={() => (dictation.listening ? dictation.stop() : void dictation.start())}
          />
        ) : null}
        <Pressable
          onPress={submitInput}
          disabled={streaming || input.trim().length === 0}
          haptic="primary"
          style={[styles.sendBtn, (streaming || input.trim().length === 0) && styles.sendBtnDisabled]}
          accessibilityRole="button"
          accessibilityLabel="Envoyer"
          accessibilityState={{ disabled: streaming || input.trim().length === 0, busy: streaming }}
        >
          {streaming ? (
            <ActivityIndicator color={colors.surface} size="small" />
          ) : (
            <Ionicons name="arrow-up" size={22} color={colors.surface} />
          )}
        </Pressable>
      </Animated.View>

      <ProcessingOverlay visible={isAnalyzing} />
    </View>
  )
}

// ─── Une réponse de Perle ────────────────────────────────────────────────────

const Answer = memo(function Answer({
  content,
  face,
  doing,
}: {
  content: string
  /** Sa dernière réponse : son visage est à côté. */
  face: boolean
  /** Elle cherche encore : ce qu'elle fait. */
  doing: string | null
}) {
  return (
    <View style={styles.answer}>
      <View style={styles.gutter}>
        {face ? <Image source={PERLE_AVATAR} style={styles.smallFace} contentFit="contain" /> : null}
      </View>
      <View style={styles.answerBubble}>
        {content.length === 0 && doing ? (
          <View style={styles.doing} accessibilityLiveRegion="polite">
            <TypingDots />
            <Text style={styles.doingText}>{doing}</Text>
          </View>
        ) : (
          <MarkdownMessage content={content} />
        )}
      </View>
    </View>
  )
})

// ─── Markdown léger ──────────────────────────────────────────────────────────

const INLINE_RE = /\*\*([^*]+?)\*\*|__([^_]+?)__|_([^_]+?)_|\*([^*]+?)\*|`([^`]+?)`/g

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = []
  let lastIdx = 0
  let m: RegExpExecArray | null
  let i = 0
  INLINE_RE.lastIndex = 0
  while ((m = INLINE_RE.exec(text)) !== null) {
    if (m.index > lastIdx) nodes.push(text.slice(lastIdx, m.index))
    if (m[1] !== undefined) {
      nodes.push(
        <Text key={`${keyPrefix}-b-${i}`} style={styles.mdBold}>
          {m[1]}
        </Text>,
      )
    } else if (m[2] !== undefined) {
      nodes.push(
        <Text key={`${keyPrefix}-u-${i}`} style={styles.mdUnderline}>
          {m[2]}
        </Text>,
      )
    } else if (m[3] !== undefined || m[4] !== undefined) {
      nodes.push(
        <Text key={`${keyPrefix}-i-${i}`} style={styles.mdItalic}>
          {m[3] ?? m[4]}
        </Text>,
      )
    } else if (m[5] !== undefined) {
      nodes.push(
        <Text key={`${keyPrefix}-c-${i}`} style={styles.mdCode}>
          {m[5]}
        </Text>,
      )
    }
    lastIdx = m.index + m[0].length
    i++
  }
  if (lastIdx < text.length) nodes.push(text.slice(lastIdx))
  return nodes
}

const MarkdownMessage: FC<{ content: string }> = ({ content }) => {
  const lines = content.split('\n')
  const blocks: ReactNode[] = []
  let listBuf: string[] = []
  let key = 0

  const flushList = () => {
    if (listBuf.length === 0) return
    const items = listBuf
    blocks.push(
      <View key={`ul-${key++}`} style={styles.mdList}>
        {items.map((it, idx) => (
          <View key={idx} style={styles.mdListItem}>
            <Text style={styles.answerText}>{'•  '}</Text>
            <Text style={[styles.answerText, styles.mdItem]}>{renderInline(it, `li-${idx}`)}</Text>
          </View>
        ))}
      </View>,
    )
    listBuf = []
  }

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx].replace(/\s+$/, '')
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/)
    if (bullet) {
      listBuf.push(bullet[1])
      continue
    }
    flushList()
    if (line.trim() === '') {
      blocks.push(<View key={`sp-${key++}`} style={styles.mdSpacer} />)
    } else {
      blocks.push(
        <Text key={`p-${key++}`} style={styles.answerText}>
          {renderInline(line, `p-${idx}`)}
        </Text>,
      )
    }
  }
  flushList()

  return (
    <View style={styles.mdRoot}>
      {blocks.map((b, i) => (
        <Fragment key={i}>{b}</Fragment>
      ))}
    </View>
  )
}

// ─── Points de saisie animés ─────────────────────────────────────────────────

const TypingDots: FC = () => (
  <View style={styles.dotsRow}>
    <Dot delay={0} />
    <Dot delay={150} />
    <Dot delay={300} />
  </View>
)

const Dot: FC<{ delay: number }> = ({ delay }) => {
  const v = useSharedValue(0)
  useEffect(() => {
    v.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration: 600, easing: Easing.inOut(Easing.ease) }), -1, true),
    )
  }, [v, delay])
  const style = useAnimatedStyle(() => ({
    opacity: 0.35 + v.value * 0.65,
    transform: [{ translateY: -v.value * 2 }],
  }))
  return <Animated.View style={[styles.dot, style, delay > 0 && { marginLeft: 4 }]} />
}

const FACE = 32

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // D'un bord à l'autre de l'écran : les produits glissent sans être coupés net.
  scroll: { flex: 1, marginHorizontal: -spacing.base },

  // Premier écran : au milieu de la place libre, et il défile sur un petit téléphone.
  welcome: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.base },
  face: { width: 96, height: 96 },
  hello: { ...typography.h3, color: colors.ink, textAlign: 'center', marginTop: spacing.md },
  asks: { alignSelf: 'stretch', gap: spacing.sm, marginTop: spacing.xl },
  ask: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  askText: { ...typography.smallMedium, flex: 1, color: colors.ink },
  profile: {
    minHeight: 48,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  profileText: { ...typography.xs, flexShrink: 1, color: colors.inkMuted },
  profileEdit: { ...typography.xsSemiBold, color: colors.roseDeep },

  // Conversation
  conversation: { padding: spacing.base, gap: spacing.base },
  asked: {
    alignSelf: 'flex-end',
    maxWidth: '84%',
    borderRadius: radius.xl,
    borderBottomRightRadius: radius.sm,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    backgroundColor: colors.ink,
  },
  askedText: { ...typography.small, color: colors.surface },
  answer: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  gutter: { width: FACE, height: FACE },
  smallFace: { width: FACE, height: FACE },
  answerBubble: {
    flexShrink: 1,
    borderRadius: radius.xl,
    borderBottomLeftRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
  },
  answerText: { ...typography.small, lineHeight: 23, color: colors.ink },
  doing: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  doingText: { ...typography.small, flexShrink: 1, color: colors.inkMuted },
  showMe: { alignSelf: 'flex-start', marginLeft: FACE + spacing.sm, paddingHorizontal: spacing.base },
  relaxBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.base,
    gap: spacing.md,
  },

  // Markdown
  mdRoot: { gap: 2 },
  mdBold: { fontFamily: fontFamilies.semiBold, color: colors.ink },
  mdItalic: { fontStyle: 'italic' },
  mdUnderline: { textDecorationLine: 'underline' },
  mdCode: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 13,
    backgroundColor: colors.bg,
  },
  mdList: { gap: 2, marginVertical: 2 },
  mdListItem: { flexDirection: 'row' },
  mdItem: { flexShrink: 1 },
  mdSpacer: { height: 8 },

  // Elle réfléchit
  dotsRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 2 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.rose },

  // Saisie
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, paddingVertical: spacing.sm },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 120,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.gray200,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.base,
    paddingVertical: 12,
    fontFamily: fontFamilies.regular,
    fontSize: 16,
    color: colors.ink,
  },
  inputListening: { borderColor: colors.rose },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.rose,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: { opacity: 0.4 },
  dictationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  dictationDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.rose },
  dictationText: { ...typography.xsMedium, flex: 1, color: colors.inkMuted },
  dictationNotice: { color: colors.roseDeep },
})
