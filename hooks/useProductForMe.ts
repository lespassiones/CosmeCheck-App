/**
 * Ce que l'appli sait dire d'un produit déjà analysé, POUR elle, sans IA : le même
 * calcul que le parcours, avec les réponses de son profil. Rien n'est dépensé.
 */
import { useMemo } from 'react'

import { useAnswers } from '@/hooks/useAnswers'
import type { AnalyseItem } from '@/lib/analysis/types'
import { knowsHer } from '@/lib/offer/person'
import { avoidedNames, draftFromProfile, pointsToWatch, skinRead } from '@/lib/offer/profileDraft'
import { compatFor } from '@/lib/onboarding/alternative'
import { SKIN_TYPE_SHORT } from '@/lib/onboarding/content'
import type { OnboardingDraft, ScannedProduct } from '@/lib/onboarding/draft'
import { isOtherSkin, productPart, skinNamed } from '@/lib/onboarding/product'
import { readFromItems } from '@/lib/onboarding/productLookup'
import { concernsBeside } from '@/lib/onboarding/promiseVerdict'

export interface ProductForMe {
  draft: OnboardingDraft
  /** Accord santé donné, et au moins une réponse. Sinon, tout ce qui suit ne parle que du produit. */
  personal: boolean
  hair: boolean
  /** Produit pour le corps, et sa peau n'y est pas celle de son visage : on dit laquelle. */
  otherSkin: boolean
  /** « ta peau sèche », « la peau sèche de ton corps ». `null` : peau normale, pas dite, ou produit pour les cheveux. */
  mine: string | null
  concerns: string | null
  /** « ta peau mixte et sensible » : ce que le calcul a lu d'elle, pour dire des remplaçants « notés pour ». */
  skin: string | null
  avoids: boolean
  /** Ce qu'elle évite, à citer (`avoidedNames`). */
  avoided: string[] | null
  /** Score calculé ici, 0 à 100. `null` : produit sans note. */
  score: number | null
  /** Points à regarder, comptés, sans ce qu'elle évite (déjà écrit en rouge). */
  points: number
}

const BODY_SKIN: Record<string, string> = { ...SKIN_TYPE_SHORT, tres_seche: 'très sèche' }

/** La peau que ce produit touche, si elle a quelque chose de particulier. */
function mySkin(draft: OnboardingDraft, part: 'visage' | 'corps' | 'cheveux'): string | null {
  const type = part === 'cheveux' ? null : part === 'corps' ? (draft.bodySkin ?? draft.skinTest) : draft.skinTest
  return type && type !== 'normale' && type !== 'inconnu' ? skinNamed(BODY_SKIN[type], isOtherSkin(draft, part)) : null
}

export function useProductForMe(product: ScannedProduct, items: readonly AnalyseItem[]): ProductForMe {
  const { answers } = useAnswers()
  const read = useMemo(() => readFromItems(items), [items])
  return useMemo(() => {
    const draft = draftFromProfile(answers, product)
    const compat = compatFor(draft, product, read)
    const part = productPart(product)
    const mine = mySkin(draft, part)
    const avoided = avoidedNames(draft)
    return {
      draft,
      personal: knowsHer(answers),
      hair: part === 'cheveux',
      otherSkin: isOtherSkin(draft, part),
      mine,
      // Un souci de peau n'a rien à faire à côté d'un shampooing.
      concerns: part === 'cheveux' ? null : concernsBeside(mine, draft.concerns),
      skin: skinRead(draft, product),
      avoids: avoided !== null,
      avoided,
      score: compat?.score ?? null,
      points: pointsToWatch(compat),
    }
  }, [answers, product, read])
}
