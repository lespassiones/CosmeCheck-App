/**
 * Ce qu'on sait du produit scanné avant de lire ses ingrédients : sa famille, et
 * la partie du corps qu'il touche. Pur, testé dans `lib/__tests__/promise.test.ts`.
 *
 * Sert à poser les bonnes questions (`lib/onboarding/steps.ts`) et à dire « tes
 * cheveux » plutôt que « ta peau » pour un shampooing.
 */
import { saysReactive } from '@/lib/analysis/refusedWords'
import { readInciList } from '@/lib/inci/list'
import type { SkinTestAnswer } from '@/lib/onboarding/content'
import type { OnboardingDraft, ScannedProduct } from '@/lib/onboarding/draft'
import { familyOf, type Family } from '@/lib/onboarding/promise'

export type SkinPart = 'visage' | 'corps' | 'cheveux'

const fold = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

const BODY_AISLE = /^hygiene-du-corps|\/soin-des-(mains|pieds)|\/regime-et-minceur|^bien-etre|corps(-|$)/
const FACE_AISLE = /visage|levres|yeux/
const BODY_NAME = /\b(corps|body|mains?|hands?|pieds?|jambes?|douche|shower|bain|bath)\b/

type Described = Pick<ScannedProduct, 'name' | 'category'>

export const productFamily = (p: Described): Family => familyOf(p.category ?? null, p.name)

export function productPart(p: Described): SkinPart {
  const category = p.category ?? ''
  if (/^coiffure/.test(category) || productFamily(p) === 'cheveux') return 'cheveux'
  // Le premier mot du rayon (« soin-du-corps-et-visage ») ne dit pas lequel des deux.
  const aisle = category.replace(/^soin-du-corps-et-visage/, '')
  if (FACE_AISLE.test(aisle)) return 'visage'
  if (BODY_AISLE.test(aisle)) return 'corps'
  return aisle === '' && BODY_NAME.test(fold(p.name)) ? 'corps' : 'visage'
}

/**
 * La question « Qu'est-ce qu'il te promet ? » a-t-elle un sens ? Pas pour un
 * parfum, un rouge à lèvres ou un dentifrice, ni pour une liste trop courte.
 */
export function asksPromise(p: Pick<ScannedProduct, 'name' | 'category' | 'ingredientsText'>): boolean {
  return productFamily(p) !== 'autre' && readInciList(p.ingredientsText).length >= 3
}

/**
 * La peau que ce produit touche : celle du corps pour un gel douche, celle du
 * visage pour une crème de jour, aucune pour un shampooing.
 */
export function skinFor(
  draft: Pick<OnboardingDraft, 'skinTest' | 'skinSensitive' | 'skinOther' | 'bodySkin'>,
  part: SkinPart,
): { skin: SkinTestAnswer | null; sensitive: boolean } {
  if (part === 'cheveux') return { skin: null, sensitive: false }
  if (part === 'visage' || !draft.bodySkin) {
    return { skin: draft.skinTest ?? null, sensitive: Boolean(draft.skinSensitive) || saysReactive(draft.skinOther) }
  }
  return { skin: draft.bodySkin === 'tres_seche' ? 'seche' : draft.bodySkin, sensitive: false }
}

/** « ta peau » ou « tes cheveux », selon le produit. */
export const yours = (part: SkinPart): string => (part === 'cheveux' ? 'tes cheveux' : 'ta peau')
