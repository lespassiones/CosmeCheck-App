/**
 * La suite, une seule chose à la fois (`OFFRE.md`, partie 5 : « on enchaîne jusqu'à 5
 * sur 5, puis le plan »). Sert à la carte du haut de l'accueil, sous la fiche d'un
 * produit vérifié, et juste après l'achat.
 *
 *   - il en reste à vérifier : le suivant ;
 *   - tout est vérifié : remplacer le moins bon qui peut l'être (`hooks/useFirstSwap.ts`) ;
 *   - tout lui va : scanner avant le prochain achat.
 *
 * Pur, essayé dans `lib/__tests__/offerPlan.test.ts`.
 */
import type { Bilan } from '@/lib/offer/bilan'
import { PLAN, bilanShort, bilanTitle, nextAnswerLine, type Said } from '@/lib/offer/words'

/** Ce que fait le bouton : `offer` ouvre Premium, `sheet` rouvre la fiche du moins bon. */
export type PlanDo = 'scan' | 'offer' | 'sheet'

export interface Plan {
  /** Le nom envoyé à la mesure (`home_plan_tapped`). */
  action: 'verify' | 'replace' | 'scan'
  does: PlanDo
  title: Said
  /** Le même en plus court, quand il ne tient pas sur une ligne. */
  short?: Said
  /** Sous les produits. `null` : rien à ajouter. */
  line: string | null
  button: string
  /** La fiche à rouvrir, pour `sheet`. */
  analysisId: string | null
}

/**
 * Sous le titre de l'accueil : ce qu'elle va savoir tant que rien n'est vérifié, puis son
 * souci dans ses mots. `null` sans l'accord santé : Perle ne juge alors rien « pour elle ».
 */
export const underTitle = (p: {
  bilan: Bilan
  personal: boolean
  mine: string | null
  concerns: string | null
}): string | null => (!p.personal ? null : p.bilan.checked.length === 0 ? PLAN.scanThem(p.bilan) : PLAN.mind(p))

export function planFor(p: {
  bilan: Bilan
  /** Accord santé donné. */
  personal: boolean
  premium: boolean
  /** Réponses qu'il lui reste. `null` : pas lu, on ne parle pas d'argent. */
  answers: number | null
  /** Quand revient une réponse gratuite : « lundi ». */
  when: string | null
  /** Faux : ceux qui ne lui vont pas ont été cherchés, aucun n'a mieux (`firstSwap.ts`). */
  swappable?: boolean
}): Plan {
  const { bilan, premium } = p
  const left = bilan.left ?? 0
  if (bilan.checked.length === 0) {
    return {
      action: 'scan',
      does: 'scan',
      title: PLAN.start(bilan, p.personal),
      short: PLAN.startShort(bilan, p.personal),
      line: null,
      button: PLAN.first,
      analysisId: null,
    }
  }
  if (left > 0) {
    const out = !premium && p.answers !== null && p.answers <= 0
    return {
      action: 'verify',
      does: out ? 'offer' : 'scan',
      title: PLAN.progress(bilan),
      line: out ? nextAnswerLine(p.when) : null,
      button: out ? PLAN.finish : PLAN.next(bilan),
      analysisId: null,
    }
  }
  const title = bilanTitle(bilan) ?? PLAN.start(bilan, p.personal)
  const short = bilanShort(bilan) ?? undefined
  const worst = bilan.checked
    .filter((c) => c.analysisId)
    .reduce<Bilan['checked'][number] | null>((low, c) => (low && low.score <= c.score ? low : c), null)
  if (bilan.replace > 0 && worst?.analysisId && p.swappable !== false) {
    return { action: 'replace', does: 'sheet', title, short, line: null, button: PLAN.replace(bilan), analysisId: worst.analysisId }
  }
  return { action: 'scan', does: 'scan', title, short, line: null, button: PLAN.another, analysisId: null }
}
