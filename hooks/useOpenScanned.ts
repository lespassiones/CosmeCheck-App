/**
 * Ouvre la fiche d'un produit seulement scanné (historique, accueil) : sa composition
 * est lue ici, pas dans la liste, puis la fiche s'ouvre comme depuis un remplaçant,
 * chemin rapide compris (`useLaunchAlternative`). Rien ici ne dépense une réponse de Perle :
 * avec « Voir mon score » (`at`), c'est la fiche ouverte qui la demande.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigation } from 'expo-router'
import { useQueryClient } from '@tanstack/react-query'

import { showToast } from '@/components/shared/Toast'
import { useLaunchAlternative } from '@/hooks/useLaunchAlternative'
import { prefetchEanAnalysis } from '@/lib/analysis/eanAnalysisPrefetch'
import { phCapture } from '@/lib/analytics/posthog'
import { fetchProductByEan } from '@/lib/catalog/productByEan'
import type { ScannedProductInfo } from '@/lib/history/scanPages'

/** Composition trop courte pour être analysée (même seuil que `useLaunchAlternative`). */
const MIN_INCI_LENGTH = 10

export function useOpenScanned(): {
  /** `at` : « Voir mon score ». */
  openScanned: (product: ScannedProductInfo, at?: 'score') => Promise<void>
  /** Le produit dont la fiche est en train de s'ouvrir. */
  openingEan: string | null
  /** L'analyse complète est en cours : l'écran montre son attente. */
  isAnalyzing: boolean
} {
  const navigation = useNavigation()
  const queryClient = useQueryClient()
  const { analyze, isAnalyzing } = useLaunchAlternative()
  const analyzeRef = useRef(analyze)
  useEffect(() => {
    analyzeRef.current = analyze
  }, [analyze])

  const [openingEan, setOpeningEan] = useState<string | null>(null)
  const openingRef = useRef(false)
  const openScanned = useCallback(
    async (product: ScannedProductInfo, at?: 'score') => {
      if (openingRef.current) return
      openingRef.current = true
      setOpeningEan(product.ean)
      try {
        const [row] = await Promise.all([
          fetchProductByEan(product.ean),
          prefetchEanAnalysis(queryClient, product.ean),
        ])
        // Partie ailleurs pendant la lecture : on n'ouvre rien par-dessus.
        if (!navigation.isFocused()) return
        const ingredientsText = row?.ingredients_text?.trim() ?? ''
        if (ingredientsText.length < MIN_INCI_LENGTH) {
          showToast("On n'a pas encore la composition de ce produit.")
          return
        }
        phCapture('history_scan_opened')
        const sheet = {
          ean: product.ean,
          brand: product.brand,
          name: product.name,
          imageUrl: product.imageUrl,
          score: row?.score ?? null,
          scoreLabel: null,
          scoreTone: null,
          countTotal: null,
          ingredientsText,
          countOrange: row?.count_orange ?? 0,
          countRouge: row?.count_rouge ?? 0,
        }
        await analyzeRef.current(sheet, at)
      } catch {
        showToast("Impossible d'ouvrir ce produit. Vérifie ta connexion.", 'error')
      } finally {
        openingRef.current = false
        setOpeningEan(null)
      }
    },
    [navigation, queryClient],
  )

  return { openScanned, openingEan, isAnalyzing }
}
