/**
 * La liste d'ingrédients du produit scanné, lue une fois et gardée (cache de
 * `readProduct`) : la promesse la prépare, le verdict et le score la relisent
 * sans attendre. `null` tant que la réponse n'est pas là.
 */
import { useCallback, useEffect, useState } from 'react'

import type { ScannedProduct } from '@/lib/onboarding/draft'
import { peekProduct, readProduct, type IngredientRead } from '@/lib/onboarding/productLookup'

/** Une seconde tentative : sur base froide, le premier appel peut expirer. */
export async function readIngredients(product: Pick<ScannedProduct, 'ean' | 'ingredientsText'>): Promise<IngredientRead> {
  const first = await readProduct(product)
  return first.ok ? first : readProduct(product)
}

export function useIngredientRead(product: ScannedProduct | null | undefined): {
  read: IngredientRead | null
  retry: () => void
} {
  const [read, setRead] = useState<IngredientRead | null>(() => (product ? peekProduct(product) : null))
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!product) return
    let alive = true
    void readIngredients(product).then((r) => {
      if (alive) setRead(r)
    })
    return () => {
      alive = false
    }
  }, [product, attempt])
  const retry = useCallback(() => {
    setRead(null)
    setAttempt((n) => n + 1)
  }, [])
  return { read, retry }
}
