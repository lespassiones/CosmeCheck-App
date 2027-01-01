/**
 * Le produit du parcours devient sa première analyse, dès l'inscription.
 *
 * Pourquoi (01/01/2027) : on lui disait « On garde tout ça ? », et son historique
 * était vide une minute après. Et le parcours comptait ce produit comme la première de
 * ses trois réponses, le compte non : deux dates différentes pour la même offre. Il
 * prend donc vraiment sa réponse, et sa fiche s'ouvre déjà vérifiée.
 *
 * Dans l'ordre : l'analyse (gratuite, l'historique n'est plus vide), le remplaçant
 * montré en entier (c'est celui qui lui était offert), puis la vérification pour elle
 * (sa première réponse, seulement avec l'accord santé).
 *
 * En arrière-plan et au mieux : rien ici ne retient l'inscription. Ce qui reste à
 * faire est gardé sur l'appareil et repris à l'ouverture suivante (appli fermée trop
 * vite, réseau coupé), trois fois au plus. Après, la fiche propose la vérification
 * comme pour n'importe quel produit.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { QueryClient } from '@tanstack/react-query'

import { runAnalysis } from '@/lib/analysis/analyser'
import { invalidateAfterCheck, invalidateAnalysisLists } from '@/lib/analysis/invalidateLists'
import { checkForMe } from '@/lib/analysis/personalCheck'
import { catalogForms } from '@/lib/history/codes'
import { askAccess } from '@/lib/offer/askAccess'
import type { OnboardingDraft, ScannedProduct } from '@/lib/onboarding/draft'
import { cacheProductImage } from '@/lib/storage/productImageCache'
import { db } from '@/lib/supabase/client'
import { withRetries } from '@/lib/utils/withRetries'

export const FIRST_PRODUCT_KEY = 'cosmecheck:first_product:v1'
const RETRY_MS = [800, 2500]
const MAX_LAUNCHES = 3

interface FirstProduct {
  userId: string
  product: ScannedProduct
  /** Accord santé donné : Perle le vérifie pour elle. */
  personal: boolean
  /** Un remplaçant a été montré en entier dans le parcours. */
  replaced: boolean
  /** Analyse déjà enregistrée : on ne la crée pas deux fois. */
  analysisId?: string
  launches: number
}

// ── La réponse promise à ce produit n'est pas encore prise ───────────────

let pending = false
const listeners = new Set<() => void>()
function setPending(next: boolean): void {
  if (pending === next) return
  pending = next
  listeners.forEach((l) => l())
}

/** Vrai tant que sa première réponse est promise à ce produit, mais pas encore comptée par le serveur. */
export const isFirstAnswerPending = (): boolean => pending
export function subscribeFirstAnswer(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// ── La file, d'un seul produit ───────────────────────────────────────────

async function read(): Promise<FirstProduct | null> {
  try {
    const item = JSON.parse((await AsyncStorage.getItem(FIRST_PRODUCT_KEY)) ?? 'null') as FirstProduct | null
    return item?.userId && item.product?.ingredientsText ? item : null
  } catch {
    return null
  }
}

const write = (item: FirstProduct): Promise<void> =>
  AsyncStorage.setItem(FIRST_PRODUCT_KEY, JSON.stringify(item)).catch(() => {})

const clear = (): Promise<void> => AsyncStorage.removeItem(FIRST_PRODUCT_KEY).catch(() => {})

/** À appeler quand le profil vient d'être écrit, avant d'effacer le brouillon. */
export async function queueFirstProduct(userId: string, draft: OnboardingDraft): Promise<void> {
  const product = draft.scanned
  if (!product?.ingredientsText?.trim()) return
  const personal = draft.consent?.granted === true
  await write({ userId, product, personal, replaced: Boolean(draft.better?.length), launches: 0 })
  setPending(personal)
}

/** La même analyse, déjà dans ce compte (elle avait un compte avant de refaire le parcours). */
async function findSaved(userId: string, ean: string): Promise<string | null> {
  const { data, error } = await db()
    .from('analyses')
    .select('id')
    .eq('user_id', userId)
    .in('ean', catalogForms(ean))
    .order('created_at', { ascending: false })
    .limit(1)
  if (error) throw error
  return (data as { id: string }[] | null)?.[0]?.id ?? null
}

async function save(item: FirstProduct, queryClient: QueryClient): Promise<string> {
  const { userId, product } = item
  const known = item.analysisId ?? (product.ean ? await findSaved(userId, product.ean) : null)
  if (known) return known
  const { analysisId } = await runAnalysis({
    inciInput: product.ingredientsText,
    productName: product.name,
    brand: product.brand ?? undefined,
    barcode: product.ean ?? undefined,
    source: 'search',
    userId,
    quiet: true,
  })
  await write({ ...item, analysisId })
  if (product.imageUrl) void cacheProductImage(analysisId, product.imageUrl).catch(() => {})
  invalidateAnalysisLists(queryClient)
  return analysisId
}

let running = false
let firstId: string | null = null

/** L'analyse du produit du parcours, tant que sa réponse promise n'est pas arrivée : sa fiche la prend toute seule. */
export const isFirstAnalysis = (analysisId: string | null | undefined): boolean =>
  firstId !== null && firstId === analysisId

/** Fait ce qui reste à faire pour cette personne. Ne lève jamais. */
export async function flushFirstProduct(userId: string, queryClient: QueryClient): Promise<void> {
  if (running) return
  running = true
  try {
    const item = await read()
    if (!item || item.userId !== userId) return
    if (item.launches >= MAX_LAUNCHES) return void (await clear())
    setPending(item.personal)
    await write({ ...item, launches: item.launches + 1 })

    const analysisId = await withRetries(() => save(item, queryClient), RETRY_MS)
    if (item.personal) firstId = analysisId
    if (item.replaced && item.product.ean) await askAccess(item.product.ean, true)
    if (item.personal) {
      // `ready`, ou un refus qui ne changera pas : dans les deux cas c'est fini.
      const check = await checkForMe(analysisId)
      if (check.status === 'error') throw new Error('first_product_check')
      invalidateAfterCheck(queryClient)
    }
    await clear()
  } catch {
    // Gardé sur l'appareil : repris à la prochaine ouverture.
  } finally {
    running = false
    firstId = null
    setPending(false)
  }
}
