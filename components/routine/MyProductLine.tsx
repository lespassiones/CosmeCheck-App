/**
 * Un produit à elle (routine, favoris) : la ligne de partout (`ProductLine`), et sa photo
 * retrouvée par le code-barres. Un produit hors catalogue garde celle de son analyse.
 */
import { memo, useMemo, type ReactNode } from 'react'

import { ProductLine } from '@/components/design/ProductLine'
import { useProductImage } from '@/hooks/useProductImage'
import { buildAnalysisItem, type HistoryItem } from '@/lib/history/analysisItem'
import type { CatalogLightRow } from '@/lib/history/scanPages'

export interface MyProduct {
  id: string
  name: string | null
  product_label: string | null
  brand: string | null
  ean: string | null
  score: number | null
  result_json: unknown
}

const NO_SHEETS: ReadonlyMap<string, CatalogLightRow> = new Map()

/** Son nom, sa marque, sa note et sa bande, lus dans l'analyse : les règles de l'historique. */
export const readMyProduct = (a: MyProduct): HistoryItem =>
  buildAnalysisItem({ ...a, product_type: null, category: null, favori: null, created_at: '' }, null, NO_SHEETS)

const photoInside = (json: unknown): string | null =>
  (json && typeof json === 'object' ? (json as { imageUrl?: string | null }).imageUrl : null) ?? null

interface Props {
  product: MyProduct
  scores: ReadonlyMap<string, number>
  detail?: string | null
  /** À la place de la flèche. */
  end?: ReactNode
  divided: boolean
  onPress: () => void
}

export const MyProductLine = memo(function MyProductLine({ product, scores, detail, end, divided, onPress }: Props) {
  const item = useMemo(() => readMyProduct(product), [product])
  const photo = useProductImage(product.id, product.ean, photoInside(product.result_json))
  return (
    <ProductLine
      brand={item.brand}
      name={item.title}
      imageUrl={photo}
      rating={item.score}
      score={scores.get(item.code ?? item.id) ?? null}
      band={item.band}
      detail={detail}
      end={end}
      divided={divided}
      onPress={onPress}
    />
  )
})
