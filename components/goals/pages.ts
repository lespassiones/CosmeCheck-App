/**
 * Ce qui se décide dans l'écran « Pour toi », sans rien compter ni écrire : quelles colonnes
 * de la comparaison on voit, et si le choix des objectifs suffit pour chercher. Pur, essayé
 * dans `lib/__tests__/goalScreen.test.ts`.
 */
import { writesWish } from '@/lib/goals/needs'
import { OTHER_GOALS } from '@/lib/onboarding/other'
import type { ProfileGoal, SkinProfile } from '@/lib/skin/profile'

/** Trois colonnes, « Le tien » compris. */
const COLUMNS = 3
const perPage = (withMine: boolean): number => (withMine ? COLUMNS - 1 : COLUMNS)

/** Les produits d'une page, et combien la suivante en montre (0 : c'est la dernière). */
export function comparePage<T>(picks: readonly T[], withMine: boolean, page: number): { shown: T[]; next: number } {
  const per = perPage(withMine)
  // La liste a raccourci depuis : on revient au début plutôt que de montrer une page vide.
  const start = page * per < picks.length ? page * per : 0
  return {
    shown: picks.slice(start, start + per),
    next: Math.min(per, Math.max(0, picks.length - start - per)),
  }
}

/** Les places gardées sur toutes les pages : la dernière ne s'élargit pas. */
export const placesFor = (count: number, withMine: boolean): number => Math.min(perPage(withMine), count)

/** Ceux-là disent comment choisir, pas quoi chercher. */
const ROUTINE_ONLY: ReadonlySet<ProfileGoal> = new Set<ProfileGoal>(['simplifier_routine', 'decouvrir_clean'])

/** `ready` : on peut chercher. `hint` : il manque quelque chose pour sa peau ou ses cheveux. */
export function choiceOf(draft: SkinProfile): { ready: boolean; hint: boolean } {
  const goals = draft.goals ?? []
  const written = [draft.otherGoals, ...OTHER_GOALS.map(({ key }) => draft[key])].some((t) => t?.trim())
  const ready = writesWish(draft) || goals.some((g) => !ROUTINE_ONLY.has(g))
  // « Moins de produits » seul : rien à chercher avec ça, on le lui dit au lieu de revenir ici sans un mot.
  return { ready, hint: !ready && (written || goals.length > 0) }
}
