/**
 * Le calcul du parcours, pour un compte : ses réponses viennent de son profil, la
 * liste d'une analyse déjà faite. Aucune IA, aucune réponse de Perle dépensée.
 *
 * Il sert à trois choses sur une fiche : chercher de vrais remplaçants
 * (`findBetter`), compter les points à regarder quand la vérification est fermée, et
 * ne rien proposer à la place d'un produit qui lui va déjà.
 *
 * Pur, essayé dans `lib/__tests__/profileDraft.test.ts`.
 */
import { avoidFor, saysReactive } from '@/lib/analysis/refusedWords'
import { RESTRICTION_OPTIONS, SKIN_TYPE_SHORT, type RestrictionKey } from '@/lib/onboarding/content'
import { emptyDraft, type AccountAnswers, type OnboardingDraft, type ScannedProduct } from '@/lib/onboarding/draft'
import { saysAvoided, type OnboardingCompat } from '@/lib/onboarding/compat'
import { isOtherSkin, productPart, skinFor, skinNamed } from '@/lib/onboarding/product'
import { readSkinProfile } from '@/lib/skin/profile'
import { readRestrictions } from '@/lib/supabase/types'

import { motsDits } from '../../supabase/functions/_shared/motsEvites'

/**
 * Ses familles à éviter, côté parcours : une case quand TOUTE la case est évitée, le
 * reste tel quel. Éviter seulement les allergènes de parfum n'est pas éviter le parfum.
 */
function splitFamilies(avoided: readonly string[]): { restrictions: RestrictionKey[]; families: string[] } {
  const whole = RESTRICTION_OPTIONS.filter((o) => o.families.every((f) => avoided.includes(f)))
  const said = new Set(whole.flatMap((o) => o.families))
  return { restrictions: whole.map((o) => o.key), families: avoided.filter((f) => !said.has(f)) }
}

/** Où `useAnswers` range, à côté de ses réponses, ce que le serveur en a déduit. Jamais écrit dans le profil. */
export const INFERRED = '__inferred'

/** Les seules réponses que le score lit : écrire autre chose dans le profil ne relance rien. */
function answersOf(prefs: Record<string, unknown>): AccountAnswers {
  const inferred = prefs[INFERRED]
  return {
    preferences: { skin: prefs.skin, restrictions: prefs.restrictions, data_consent: prefs.data_consent },
    inferred: Array.isArray(inferred) ? (inferred as AccountAnswers['inferred']) : [],
  }
}

/** Sans accord santé, seul le produit compte : aucune réponse n'est lue. */
export function draftFromProfile(preferences: unknown, product: ScannedProduct): OnboardingDraft {
  const prefs = (preferences && typeof preferences === 'object' ? preferences : {}) as Record<string, unknown>
  const draft: OnboardingDraft = { ...emptyDraft(new Date(0)), scanned: product }
  const consent = prefs.data_consent as { granted?: unknown } | null | undefined
  if (consent?.granted !== true) return draft

  const skin = readSkinProfile(prefs)
  const avoided = readRestrictions(prefs)
  return {
    ...draft,
    ...splitFamilies(avoided.families),
    consent: { granted: true, at: '', version: 0 },
    skinTest: skin.skinTypeFace,
    skinSensitive: skin.concerns?.includes('sensibilite') || saysReactive(skin.otherSkinTypeFace),
    bodySkin: skin.skinTypeBody,
    concerns: skin.concerns ?? [],
    restrictionIngredients: avoided.ingredients,
    allergiesFreeform: avoidFor(prefs) || undefined,
    account: answersOf(prefs),
  }
}

/**
 * « ta peau mixte et sensible », « la peau sèche de ton corps » : la peau que le calcul a
 * vraiment lue pour ce produit.
 * `null` : pas dite, ou un produit pour les cheveux (le calcul n'en lit rien).
 */
export function skinRead(draft: OnboardingDraft, product: Pick<ScannedProduct, 'name' | 'category'>): string | null {
  const part = productPart(product)
  const { skin, sensitive } = skinFor(draft, part)
  const type = !skin || skin === 'normale' || skin === 'inconnu' ? '' : SKIN_TYPE_SHORT[skin]
  const words = [type, sensitive && type !== 'sensible' ? 'sensible' : ''].filter(Boolean).join(' et ')
  if (words) return skinNamed(words, isOtherSkin(draft, part))
  return skin === 'normale' ? 'ta peau' : null
}

/** Au-delà, la phrase devient une liste : « ce que tu évites » suffit. */
const NAMES_MAX = 2

/** « LINALOOL » se lit « linalool » dans une phrase ; « CI 77891 » reste tel quel. */
const inSentence = (name: string): string => (/\d/.test(name) ? name : name.toLowerCase())

/** Ce qu'elle évite, à citer : « parfum », « alcool ». Vide : trop long, ou sans nom court. `null` : rien. */
export function avoidedNames(
  draft: Pick<OnboardingDraft, 'restrictions' | 'families' | 'restrictionIngredients' | 'allergiesFreeform'>,
): string[] | null {
  const families = draft.families?.length ?? 0
  const all = [
    ...draft.restrictions.flatMap((key) => RESTRICTION_OPTIONS.find((o) => o.key === key)?.short ?? []),
    ...draft.restrictionIngredients.map((i) => inSentence(i.name)),
    // « je déteste l'odeur de coco » : coco.
    ...motsDits(draft.allergiesFreeform ?? '').map((w) => w.nom.charAt(0).toLowerCase() + w.nom.slice(1)),
  ]
  const names = [...new Set(all)]
  if (families + names.length === 0) return null
  return families > 0 || names.length > NAMES_MAX ? [] : names
}

/**
 * « 2 points à regarder pour ta peau » : ceux du calcul, SANS ce qu'elle évite. La fiche
 * l'écrit déjà en rouge, avec son nom et gratuitement : on ne vend pas ce qui est montré.
 */
export const pointsToWatch = (compat: OnboardingCompat | null): number =>
  (compat?.badPoints ?? []).filter((line) => !saysAvoided(line)).length
