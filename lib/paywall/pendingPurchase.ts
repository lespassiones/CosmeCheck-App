/**
 * Note « achat à rattacher à un compte » : mémoire observable + AsyncStorage.
 * Règles dans `purchaseLink.ts`. Clé HORS préfixe `cosmecheck:`, que la
 * déconnexion purge : la note d'un achat payé ne doit pas disparaître avec.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'

import { parsePending, type PendingPurchase } from '@/lib/paywall/purchaseLink'

export const PENDING_PURCHASE_KEY = 'cc-app:purchase-to-link'

let pending: PendingPurchase | null = null
let loading: Promise<void> | null = null
let ready = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

export function subscribePendingPurchase(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getPendingPurchase(): PendingPurchase | null {
  return pending
}

/** La lecture du disque est finie : avant, « pas d'achat » ne veut rien dire. */
export function isPendingPurchaseReady(): boolean {
  return ready
}

export function loadPendingPurchase(): Promise<void> {
  loading ??= (async () => {
    try {
      // Un achat noté pendant la lecture gagne sur ce que dit le disque.
      const stored = parsePending(await AsyncStorage.getItem(PENDING_PURCHASE_KEY))
      pending ??= stored
    } catch {
      // disque muet : le droit vu par le magasin reste l'autre preuve
    }
    ready = true
    notify()
  })()
  return loading
}

/** À appeler dès que l'achat aboutit, AVANT de changer d'écran. */
export async function markPurchaseToLink(now = Date.now()): Promise<void> {
  pending = { at: now }
  notify()
  await AsyncStorage.setItem(PENDING_PURCHASE_KEY, JSON.stringify(pending)).catch(() => {})
}

export async function clearPendingPurchase(): Promise<void> {
  if (!pending) return
  pending = null
  notify()
  await AsyncStorage.removeItem(PENDING_PURCHASE_KEY).catch(() => {})
}
