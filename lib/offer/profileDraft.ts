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
import type { AnalyseItem } from '@/lib/analysis/types'
import { RESTRICTION_OPTIONS, type RestrictionKey } from '@/lib/onboarding/content'
import { emptyDraft, type OnboardingDraft, type ScannedProduct } from '@/lib/onboarding/draft'
import type { OnboardingCompat } from '@/lib/onboarding/compat'
import { toIngredientList, type IngredientRead } from '@/lib/onboarding/productLookup'
import type { MatchedIngredient } from '@/lib/onboarding/verdict'
import { readSkinProfile } from '@/lib/skin/profile'
import { readRestrictions } from '@/lib/supabase/types'

/** « chauffe ou rougit pour un rien » : écrit par le parcours à côté de son type de peau. */
const REACTS = /sensible|r[ée]acti|rougi|chauffe/i

/**
 * Ses familles à éviter, côté parcours : une case quand TOUTE la case est évitée, le
 * reste tel quel. Éviter seulement les allergènes de parfum n'est pas éviter le parfum.
 */
function splitFamilies(avoided: readonly string[]): { restrictions: RestrictionKey[]; families: string[] } {
  const whole = RESTRICTION_OPTIONS.filter((o) => o.families.every((f) => avoided.includes(f)))
  const said = new Set(whole.flatMap((o) => o.families))
  return { restrictions: whole.map((o) => o.key), families: avoided.filter((f) => !said.has(f)) }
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
    skinSensitive: skin.concerns?.includes('sensibilite') || REACTS.test(skin.otherSkinTypeFace ?? ''),
    bodySkin: skin.skinTypeBody,
    concerns: skin.concerns ?? [],
    restrictionIngredients: avoided.ingredients,
    allergiesFreeform: skin.allergiesFreeform,
  }
}

const toMatch = (item: AnalyseItem, index: number): MatchedIngredient => ({
  input_token: item.input,
  position_idx: index,
  slug: item.slug,
  name: item.slug ? item.name : null,
  translation_fr: item.translationFr,
  color_rating: item.colorRating,
  tags: item.tags ?? [],
  all_functions: item.allFunctions ?? (item.primaryFunction ? [item.primaryFunction] : []),
  match_kind: item.matchKind ?? (item.slug ? 'exact' : 'none'),
})

/** La composition d'une analyse, comme si on venait de la lire dans le catalogue. */
export function readFromItems(items: readonly AnalyseItem[]): IngredientRead {
  const ordered = [...items].sort((a, b) => a.position - b.position)
  const rows = ordered.map(toMatch)
  return {
    matches: rows.filter((r) => r.name !== null && r.match_kind !== 'none' && r.match_kind !== 'suggestion'),
    count: ordered.length,
    ok: ordered.length > 0,
    list: toIngredientList(ordered.map((i) => ({ raw: i.input })), rows),
  }
}

/** « 2 points à regarder pour ta peau » : ceux du calcul, et ses familles à éviter qu'il ne connaît pas. */
export function pointsToWatch(draft: OnboardingDraft, compat: OnboardingCompat | null, read: IngredientRead): number {
  const more = (draft.families ?? []).filter((f) => read.matches.some((m) => (m.tags ?? []).includes(f)))
  return (compat?.badPoints.length ?? 0) + more.length
}
