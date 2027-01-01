/**
 * Ce que la personne refuse, écrit avec SES mots, traduit en noms de la liste INCI.
 *
 * Une liste écrit « Cocos Nucifera Oil », jamais « coco » : sans ce lexique, « je déteste
 * l'odeur de coco » n'écartait aucun remplaçant et ne changeait pas son score. Pur, sans
 * IA. Un mot absent du lexique n'écarte rien, et Perle le dit : on n'invente pas de lien.
 * Le lexique est le même que côté serveur (`supabase/functions/_shared/motsEvites.ts`).
 */
import { readSkinProfile, type SkinProfile } from '@/lib/skin/profile'
import { readRestrictions, type UserRestrictions } from '@/lib/supabase/types'

import { motsDits, plat, refus, type MotEvite } from '../../supabase/functions/_shared/motsEvites'

export type AvoidedWord = MotEvite

/** Les noms INCI d'un texte où tout est refusé (« Ce que tu préfères éviter »). */
export function refusedNames(text: string): { has: string[]; exact: string[] } {
  const found = motsDits(text)
  return { has: found.flatMap((w) => w.has ?? []), exact: found.flatMap((w) => w.exact ?? []) }
}

/** Les bouts de phrase qui refusent quelque chose : « je déteste l'odeur de coco ». */
export const refusals = (texts: readonly (string | null | undefined)[]): string[] => texts.flatMap((t) => refus(t ?? ''))

/**
 * Tout ce qu'elle évite, en un texte, pour `buildExclusionSet` : sa case « à éviter », et
 * ses refus écrits dans les autres « Autre ». Ceux-là ne se lisent qu'avec l'accord santé.
 */
export function avoidText(skin: SkinProfile, granted: boolean, more: readonly (string | null | undefined)[] = []): string {
  const own = skin.allergiesFreeform?.trim() ?? ''
  if (!granted) return own
  const texts = [
    skin.otherSkinTypeFace,
    skin.otherSkinTypeBody,
    skin.otherConcerns,
    skin.otherHair,
    skin.otherHairConcerns,
    skin.otherNotes,
    skin.otherGoals,
    skin.otherGoalsFace,
    skin.otherGoalsBody,
    skin.otherGoalsHair,
    skin.otherGoalsRoutine,
    ...more,
  ]
  // Seulement ce que le lexique relie à un ingrédient : une phrase entière ne sert à rien ici.
  const linked = refusals(texts).filter((t) => motsDits(t).length > 0)
  return [own, ...linked].filter(Boolean).join(', ')
}

/** Le même texte, depuis un compte : profil, accord, ce qui lui est déjà arrivé et ce qu'elle a essayé. */
export function avoidFor(preferences: unknown): string {
  const prefs = (preferences && typeof preferences === 'object' ? preferences : {}) as Record<string, unknown>
  const consent = prefs.data_consent as { granted?: unknown } | null | undefined
  const onboarding = prefs.onboarding as { otherPains?: unknown; otherTried?: unknown } | null | undefined
  const told = [onboarding?.otherPains, onboarding?.otherTried].map((t) => (typeof t === 'string' ? t : null))
  return avoidText(readSkinProfile(prefs), consent?.granted === true, told)
}

/**
 * Les mêmes refus, un par un. Trouvés dans une vraie liste, ils comptent comme une chose à
 * éviter cochée : même baisse du score, même phrase (`lib/restrictions/check.ts`).
 */
export const avoidedWords = (preferences: unknown): AvoidedWord[] => motsDits(avoidFor(preferences))

/** Tout ce qu'elle évite : ses cases, ses ingrédients, et ce qu'elle a écrit. À lire, pas à ranger. */
export const readAvoided = (preferences: Record<string, unknown>): UserRestrictions => ({
  ...readRestrictions(preferences),
  words: avoidedWords(preferences),
})

/** Elle évite au moins une chose. */
export const avoidsSomething = (r: UserRestrictions): boolean =>
  r.families.length + r.ingredients.length + (r.words?.length ?? 0) > 0

/** « rougit au froid », « réagit à tout » : une peau qui réagit, sauf si elle dit le contraire. */
export function saysReactive(text: string | null | undefined): boolean {
  const said = plat(text ?? '')
    .replace(/\b(pas|peu|jamais|non|ni) (du tout |tres |trop |vraiment )?(sensible|reacti\w*)/g, '')
    .replace(/\b(rougi\w*|reagi\w*|chauffe\w*) (pas|jamais|peu|rarement)\b/g, '')
  return /sensible|reacti|reagi|rougi|chauffe/.test(said)
}
