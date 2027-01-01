/**
 * Le choix « Autre » de chaque question : son exemple en texte gris, et la case où il se
 * range. Pur. Ces textes peuvent parler de santé : ils ne vont ni dans la mesure, ni dans
 * un journal, ni dans une notification, et ne partent chez une IA qu'avec l'accord santé
 * (`supabase/functions/_shared/textesLibres.ts`, qui tient la même liste côté serveur).
 */
import type { SkinProfile } from '@/lib/skin/profile'

/** Une phrase courte suffit : au-delà, le texte ne se relit plus. */
export const OTHER_MAX = 120

export const OTHER_LABEL = 'Autre'

/** Un exemple par question, pour montrer ce qu'on peut y écrire. */
export const OTHER_EXAMPLE = {
  face: 'Ex. peau mature, rougit au froid',
  body: 'Ex. genoux rugueux, dos qui gratte',
  hair: 'Ex. locks, cuir chevelu qui gratte',
  concerns: 'Ex. poils incarnés, lèvres gercées',
  avoid: 'Ex. huile de coco, lanoline',
  goals: 'Ex. moins de produits, mais les bons',
  goalsFace: 'Ex. un teint moins terne',
  goalsBody: 'Ex. des coudes plus doux',
  goalsHair: 'Ex. des longueurs qui cassent moins',
  goalsRoutine: 'Ex. deux minutes le soir, pas plus',
  motivation: 'Ex. choisir pour mon ado',
  pain: 'Ex. un produit qui a tourné trop vite',
  tried: 'Ex. des recettes maison',
  promise: 'Ex. faire pousser les cheveux',
} as const

export type OtherQuestion = keyof typeof OTHER_EXAMPLE

/** Le texte rangé : sans blancs autour, une seule ligne, `undefined` s'il n'y a rien. */
export function otherText(raw: string | null | undefined): string | undefined {
  return raw?.replace(/\s+/g, ' ').trim() || undefined
}

/** Cheveux : l'ancienne deuxième case rejoint la seule qui reste à l'écran. */
export const otherHair = (skin: Pick<SkinProfile, 'otherHair' | 'otherHairConcerns'>): string =>
  [skin.otherHair, skin.otherHairConcerns].filter(Boolean).join(', ')

/** Objectifs : une case par groupe du profil (`PROFILE_GOAL_GROUPS`), dans le même ordre. */
export const OTHER_GOALS = [
  { key: 'otherGoalsFace', question: 'goalsFace' },
  { key: 'otherGoalsBody', question: 'goalsBody' },
  { key: 'otherGoalsHair', question: 'goalsHair' },
  { key: 'otherGoalsRoutine', question: 'goalsRoutine' },
] as const satisfies readonly { key: keyof SkinProfile; question: OtherQuestion }[]
