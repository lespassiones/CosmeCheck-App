/**
 * Un remplaçant qu'elle a déjà vérifié porte le score de sa fiche, pas un calcul refait :
 * elle l'a vu, et une fiche vérifiée ne change pas. Sous le score demandé, il sort de la
 * liste. Pur, essayé dans `lib/__tests__/scoreUnique.test.ts`.
 */
import { accessCode } from '@/lib/offer/replacementAccess'
import type { BetterProduct } from '@/lib/onboarding/alternative'

import { labelForScore, toneForScore } from '../../supabase/functions/personal-insights/compat'

export function withChecked(
  list: readonly BetterProduct[],
  /** Ses vérifications, par code-barres (`useMyScores`). */
  checked: ReadonlyMap<string, number>,
  /** Le moins que doit faire un remplaçant ici (`wantedScore`). */
  least: number,
): BetterProduct[] {
  return list.flatMap((b) => {
    const score = checked.get(accessCode(b.ean, ''))
    if (score === undefined || score === b.score) return [b]
    return score < least ? [] : [{ ...b, score, label: labelForScore(score), tone: toneForScore(score) }]
  })
}
