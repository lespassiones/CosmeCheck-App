/**
 * D'où viennent les données de « Tes remplacements ».
 *
 * `findSwaps` est LA source des remplaçants de cet écran : pour en changer (plus de rayons,
 * une autre recherche), c'est elle qu'on remplace, et rien d'autre. Aujourd'hui, la même
 * recherche que la fiche d'un produit (`findBetter`) : aucune IA, aucune réponse dépensée.
 */
import { bandOf, type BandTone } from '@/lib/analysis/band'
import { applyColorCap } from '@/lib/analysis/scoreCap'
import { parseAnalyseResponse } from '@/lib/analysis/types'
import { readCatalogRows } from '@/lib/history/catalogRows'
import { canonicalCode } from '@/lib/history/codes'
import type { CheckedProduct } from '@/lib/offer/bilan'
import { draftFromProfile } from '@/lib/offer/profileDraft'
import { accessCode } from '@/lib/offer/replacementAccess'
import { routineProduct, type RoutineAnalysis } from '@/lib/offer/routineSwaps'
import type { SwapSearch } from '@/lib/offer/swapList'
import { findBetter } from '@/lib/onboarding/alternative'
import type { ScannedProduct } from '@/lib/onboarding/draft'
import { lookupProductByEan, matchIngredients } from '@/lib/onboarding/productLookup'
import { db } from '@/lib/supabase/client'

/** Un de ses produits à remplacer, avec ce que montre sa fiche. */
export interface SwapMine {
  /** La clé de `CheckedProduct`. */
  key: string
  code: string
  createdAt: string | null
  /** Sa note sur 20, celle de ses étoiles. `null` : sans note. */
  note: number | null
  band: BandTone[] | null
  /** Ce qu'on cherche à remplacer. `null` : sa liste est illisible. */
  product: ScannedProduct | null
  /** Sa photo au catalogue. */
  imageUrl: string | null
}

/** Deux recherches à la fois : chacune lit une dizaine de listes. */
const AT_ONCE = 2
let running = 0
const queue: (() => void)[] = []
async function inTurn<T>(job: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) await new Promise<void>((go) => queue.push(go))
  else running++
  try {
    return await job()
  } finally {
    // La place passe au suivant, ou se libère.
    const next = queue.shift()
    if (next) next()
    else running--
  }
}

export async function findSwaps(
  preferences: unknown,
  product: ScannedProduct,
  score: number,
): Promise<Extract<SwapSearch, { kind: 'read' }>> {
  const found = await inTurn(() => findBetter(draftFromProfile(preferences, product), score))
  // Réseau coupé : ce n'est pas « rien trouvé », on redemandera.
  if (found.why === 'network') throw new Error('swaps_not_read')
  return { kind: 'read', list: found.list, noShelf: found.why === 'shelf', shelf: found.shelf ?? null }
}

const FIELDS = 'id,name,product_label,brand,score,result_json,category_precise,ean,created_at'

/** Ses produits à remplacer, lus d'un coup. */
export async function readSwapMine(low: readonly CheckedProduct[]): Promise<SwapMine[]> {
  const ids = low.flatMap((c) => (c.analysisId ? [c.analysisId] : []))
  const { data, error } = ids.length > 0 ? await db().from('analyses').select(FIELDS).in('id', ids) : { data: [], error: null }
  if (error) throw error
  const analyses = new Map((data as unknown as RoutineAnalysis[]).map((a) => [a.id, a]))
  const codes = [...analyses.values()].flatMap((a) => (a.ean ? [a.ean] : []))
  // La fiche montre la note du catalogue. Illisible : celle de l'analyse.
  const catalog = codes.length > 0 ? await readCatalogRows(codes).catch(() => []) : []
  const notes = new Map(
    catalog.flatMap((r) => (typeof r.score === 'number' ? [[canonicalCode(r.ean) ?? r.ean, applyColorCap(r.score, r.count_orange ?? 0, r.count_rouge ?? 0)] as const] : [])),
  )
  const photos = new Map(catalog.flatMap((r) => (r.image_url ? [[canonicalCode(r.ean) ?? r.ean, r.image_url] as const] : [])))
  return Promise.all(
    low.map(async (c): Promise<SwapMine> => {
      const a = c.analysisId ? analyses.get(c.analysisId) : undefined
      if (!a) return fromCatalog(c)
      const product = routineProduct(null, a)?.product ?? null
      return {
        key: c.key,
        code: accessCode(a.ean, a.id),
        createdAt: a.created_at ?? null,
        note: notes.get(canonicalCode(a.ean) ?? '') ?? product?.score ?? null,
        band: bandOf(parseAnalyseResponse(a.result_json)?.items),
        product,
        imageUrl: photos.get(canonicalCode(a.ean) ?? '') ?? null,
      }
    }),
  )
}

/** Vérifié pendant le parcours seulement : il n'a pas encore d'analyse, son code-barres suffit. */
async function fromCatalog(c: CheckedProduct): Promise<SwapMine> {
  const found = await lookupProductByEan(c.key)
  if (found.kind === 'failed') throw new Error('swap_product_not_read')
  const product = found.kind === 'found' ? found.product : null
  const read = product ? await matchIngredients(product.ingredientsText) : null
  return {
    key: c.key,
    code: accessCode(c.key, c.analysisId ?? c.key),
    createdAt: null,
    note: product?.score ?? null,
    band: read?.ok ? bandOf(read.list.map((i) => ({ position: i.position, colorRating: i.rating }))) : null,
    product,
    imageUrl: product?.imageUrl ?? null,
  }
}
