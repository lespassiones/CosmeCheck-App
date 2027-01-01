/**
 * Ce que Perle dit de deux produits : lequel choisir d'abord ; derrière « Voir l'analyse
 * complète », le portrait de chacun et ce qu'ils ont en commun.
 *
 * Appelle l'Edge Function `compare-insights` via supabase.functions.invoke.
 * DÉGRADE EN DOUCEUR : tant que la fonction n'est pas déployée / renvoie une
 * erreur, on affiche un skeleton court puis on masque tout le bloc (le reste
 * de la page reste utile). Jamais de crash.
 *
 * Les noms des produits y sont en gras, jamais d'une autre couleur : une couleur dit une note.
 *
 * Depuis le 01/01/2027, une comparaison prend une réponse de Perle : en gratuit,
 * elle ne part jamais toute seule, un bouton la demande (`OFFRE.md`, partie 2). En
 * Premium, elle arrive à l'ouverture, comme avant.
 */

import { Fragment, useEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { useQueryClient } from '@tanstack/react-query'

import { WhiteCard } from '@/components/design/WhiteCard'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { useCredits } from '@/hooks/useCredits'
import { useIsPremium } from '@/hooks/useIsPremium'
import { useNoAnswerLine } from '@/hooks/useNoAnswerLine'
import { phCapture } from '@/lib/analytics/posthog'
import { COMPARE } from '@/lib/offer/words'
import { openOffer } from '@/lib/offer/openOffer'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { supabase } from '@/lib/supabase/client'
import { isNoCreditsResponse } from '@/lib/credits/exhaustedStore'
import {
  compareInsightsKey,
  readAiCache,
  writeAiCache,
  TTL_COMPARE_INSIGHTS_MS,
} from '@/lib/storage/aiCache'

type Insights = {
  portraitA: string
  portraitB: string
  common: string
  howToChoose: string
  /** Produit conseillé (badge vert). Absent des caches < v8 → fallback score. */
  winner?: 'A' | 'B'
}

/** Les 4 textes sont requis : un cache local ancien ou incomplet faisait planter
 *  le post-traitement (`split` sur undefined). */
function isValidInsights(x: unknown): x is Insights {
  if (!x || typeof x !== 'object') return false
  const i = x as Record<string, unknown>
  return (
    typeof i.portraitA === 'string' &&
    typeof i.portraitB === 'string' &&
    typeof i.common === 'string' &&
    typeof i.howToChoose === 'string'
  )
}

/** Statut remonté au parent : pilote le badge (winner) + l'affichage du bouton
 *  « Voir l'analyse complète » et des blocs déterministes. `error` : rien à lire ici
 *  (pas demandé, refusé, indisponible), la page montre ce qu'elle a calculé. */
export type CompareInsightsStatus = 'loading' | 'ready' | 'error'

interface Props {
  aId: string
  bId: string
  nameA: string
  nameB: string
  shortNameA: string
  shortNameB: string
  /** Quand false, seul « Comment choisir ? » est affiché (portraits + commun
   *  masqués, révélés par le bouton « Voir l'analyse complète » du parent). */
  showFull?: boolean
  /** Remonte statut + produit conseillé au parent (badge + bouton). */
  onResult?: (r: { status: CompareInsightsStatus; winner?: 'A' | 'B' }) => void
}

export const CompareInsights: FC<Props> = ({
  aId,
  bId,
  nameA,
  nameB,
  shortNameA,
  shortNameB,
  showFull = false,
  onResult,
}) => {
  const [data, setData] = useState<Insights | null>(null)
  const [error, setError] = useState(false)
  const [noCredits, setNoCredits] = useState(false)
  /** Elle doit le demander : sa réponse gratuite ne se dépense jamais toute seule. */
  const [toAsk, setToAsk] = useState(false)
  const [asked, setAsked] = useState(false)
  const mounted = useRef(true)
  const queryClient = useQueryClient()
  const premium = useIsPremium()
  const noAnswer = useNoAnswerLine()
  const { credits, remaining } = useCredits()
  const mayAsk = premium || asked

  useEffect(() => setAsked(false), [aId, bId])

  // Remonte le statut au parent (badge winner + visibilité bouton/blocs).
  useEffect(() => {
    const status: CompareInsightsStatus = error || toAsk ? 'error' : data ? 'ready' : 'loading'
    onResult?.({ status, winner: data?.winner })
    // onResult est stable (setState du parent) ; on ne le met pas en dépendance
    // pour éviter une boucle si l'appelant recrée la fonction à chaque render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, error, toAsk])

  const closed = !premium && (noCredits || (toAsk && credits?.ok === true && remaining <= 0))
  useEffect(() => {
    if (closed) phCapture('lock_viewed', { source: 'compare' })
  }, [closed])

  useEffect(() => {
    mounted.current = true
    setData(null)
    setError(false)
    setNoCredits(false)
    setToAsk(false)
    const cacheKey = compareInsightsKey(aId, bId)
    void (async () => {
      try {
        // 1. Cache local (couple A→B, 30j).
        const cached = await readAiCache<Insights>(
          'compare-insights',
          cacheKey,
          TTL_COMPARE_INSIGHTS_MS,
        )
        if (isValidInsights(cached)) {
          if (mounted.current) setData(cached)
          return
        }

        if (!mayAsk) {
          if (mounted.current) setToAsk(true)
          return
        }

        // 2. Miss → invoke.
        const { data: res, error: invokeError, response } = await supabase.functions.invoke<Insights>(
          'compare-insights',
          { body: { aId, bId } },
        )
        if (!mounted.current) return
        if (invokeError || !isValidInsights(res)) {
          // Refus faute de réponse : dit ici, pas dans la feuille du bilan.
          const refused = await isNoCreditsResponse(invokeError, response)
          if (!mounted.current) return
          setNoCredits(refused)
          setError(true)
          return
        }
        setData(res)
        void writeAiCache('compare-insights', cacheKey, res)
        void queryClient.invalidateQueries({ queryKey: ['credits'] })
      } catch {
        if (mounted.current) setError(true)
      }
    })()
    return () => {
      mounted.current = false
    }
  }, [aId, bId, mayAsk, queryClient])

  // Post-traitement défensif : réécrit « produit A » résiduel, et remplace le
  // nom long par le nom court pour que les surlignages tombent juste.
  const cleaned = useMemo<Insights | null>(() => {
    if (!data) return null
    const fix = (s: string) => {
      let t = rewriteAB(s, shortNameA, shortNameB)
      if (nameA && nameA !== shortNameA) t = t.split(nameA).join(shortNameA)
      if (nameB && nameB !== shortNameB) t = t.split(nameB).join(shortNameB)
      return t
    }
    return {
      portraitA: fix(data.portraitA),
      portraitB: fix(data.portraitB),
      common: fix(data.common),
      howToChoose: fix(data.howToChoose),
    }
  }, [data, nameA, nameB, shortNameA, shortNameB])

  // Pas encore demandé, ou plus de réponse : le reste de la page s'affiche.
  if (toAsk || noCredits) {
    return (
      <WhiteCard style={styles.block}>
        <Text style={styles.title} accessibilityRole="header">
          {COMPARE.title}
        </Text>
        <Text style={styles.askText}>{closed || noCredits ? noAnswer : COMPARE.text}</Text>
        {closed ? (
          <PrimaryButton
            label="Voir Premium"
            onPress={() => {
              phCapture('lock_tapped', { source: 'compare' })
              openOffer('compare')
            }}
          />
        ) : noCredits ? null : (
          <PrimaryButton label={COMPARE.button} onPress={() => setAsked(true)} />
        )}
      </WhiteCard>
    )
  }

  // Soft-fail : fonction indisponible → on masque le bloc.
  if (error) return null

  if (!cleaned) {
    return (
      <WhiteCard style={[styles.block, styles.waiting]}>
        <ActivityIndicator color={colors.rose} />
        <Text style={styles.waitingText}>Perle compare les deux listes…</Text>
      </WhiteCard>
    )
  }

  const said = (text: string) => withNames(text, [shortNameA, shortNameB])
  return (
    <View>
      {/* Le verdict d'abord, toujours visible. */}
      <WhiteCard style={styles.block}>
        <Text style={styles.title} accessibilityRole="header">
          Comment choisir ?
        </Text>
        <Text style={styles.body}>{said(cleaned.howToChoose)}</Text>
      </WhiteCard>

      {showFull ? (
        <WhiteCard style={styles.block}>
          {[
            { title: shortNameA, text: cleaned.portraitA },
            { title: shortNameB, text: cleaned.portraitB },
            { title: "Ce qu'ils ont en commun", text: cleaned.common },
          ].map((part, i) => (
            <View key={`${i}-${part.title}`} style={i > 0 && styles.divided}>
              <Text style={styles.partTitle} accessibilityRole="header">
                {part.title}
              </Text>
              <Text style={styles.body}>{said(part.text)}</Text>
            </View>
          ))}
        </WhiteCard>
      ) : null}
    </View>
  )
}

// ─── Rendu : « **gras** », et les noms des deux produits en gras ─────────────

/** Les noms, le plus long d'abord : « Gel douche » ne coupe pas « Gel douche citron ». */
function withNames(text: string, names: string[]): ReactNode {
  const words = names
    .filter(Boolean)
    .sort((x, y) => y.length - x.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const cut = new RegExp(`(\\*\\*[^*]+\\*\\*${words.length > 0 ? `|${words.join('|')}` : ''})`, 'gi')
  // Un texte coupé par une parenthèse qui capture : les morceaux trouvés sont aux rangs impairs.
  return text.split(cut).map((part, i) =>
    i % 2 === 1 ? (
      <Text key={i} style={styles.bold}>
        {part.replace(/^\*\*|\*\*$/g, '')}
      </Text>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  )
}

// ─── Réécriture défensive A/B ────────────────────────────────────────────────

function rewriteAB(text: string, nameA: string, nameB: string): string {
  if (!text) return text
  let out = text
  out = out.replace(/\b(?:le |la )?produit\s+a\b/gi, nameA)
  out = out.replace(/\b(?:le |la )?produit\s+b\b/gi, nameB)
  out = out.replace(/["«]\s*A\s*["»]/g, nameA)
  out = out.replace(/["«]\s*B\s*["»]/g, nameB)
  const verbTail =
    "(?=\\s+(?:pourrait|peut|est|convient|correspond|conviendra|s'adresse|reste|sera|propose|offre|conviendrait|cible|vise))"
  out = out.replace(new RegExp(`\\bA\\b${verbTail}`, 'g'), nameA)
  out = out.replace(new RegExp(`\\bB\\b${verbTail}`, 'g'), nameB)
  return out
}

const styles = StyleSheet.create({
  block: { marginBottom: spacing.base },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  waitingText: { ...typography.bodyMedium, flex: 1, color: colors.inkMuted },
  title: { ...typography.cardTitle, color: colors.ink },
  askText: { ...typography.body, color: colors.inkMuted, marginTop: spacing.xs, marginBottom: spacing.base },
  body: { ...typography.body, color: colors.ink, marginTop: spacing.xs },
  bold: { fontFamily: fontFamilies.semiBold },
  divided: { borderTopWidth: 1, borderTopColor: colors.borderMuted, marginTop: spacing.base, paddingTop: spacing.base },
  partTitle: { ...typography.bodySemiBold, color: colors.ink },
})
