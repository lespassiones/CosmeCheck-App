/**
 * Le score « pour toi », calculé dans l'appli par la fonction même du serveur
 * (`personal-insights/score.ts`). Ce qu'on annonce d'un produit est donc ce que sa
 * vérification donnera : mêmes ingrédients, même note, mêmes réponses, même calcul.
 *
 * Avant (01/01/2027) : 90 % parmi les alternatives, 89 % une fois vérifié.
 *
 * Pur, essayé dans `lib/__tests__/scoreUnique.test.ts`.
 */
import { buildOnboardingPreferences } from '@/lib/onboarding/buildPreferences'
import type { OnboardingDraft, ScannedProduct } from '@/lib/onboarding/draft'
import type { IngredientRead } from '@/lib/onboarding/productLookup'
import { readSkinProfile } from '@/lib/skin/profile'
import { readRestrictions } from '@/lib/supabase/types'

import { motsDuProfil, profilPourIA } from '../../supabase/functions/_shared/accordSante'
import { noteDe, scorePour, type Personne, type Score } from '../../supabase/functions/personal-insights/score'

/** Personne : le produit parle seul. */
const NOBODY: Personne = { skin: {}, rempli: {}, restrictions: { families: [], ingredients: [] }, mots: [], deduites: [] }

/** Ses réponses, lues comme le serveur les lit. Sans accord santé, aucune. */
function personOf(draft: OnboardingDraft): Personne {
  if (draft.consent?.granted !== true) return NOBODY
  const prefs = draft.account?.preferences ?? buildOnboardingPreferences({}, draft, '')
  return {
    skin: readSkinProfile(profilPourIA(prefs)),
    rempli: readSkinProfile(prefs),
    restrictions: readRestrictions(prefs),
    mots: motsDuProfil(prefs),
    deduites: draft.account?.inferred ?? [],
  }
}

export interface ExactScore extends Score {
  /** La note sur 20 que sa fiche affichera. */
  note: number
  /**
   * La vérification donnera ce score-là. Faux quand l'analyse peut encore changer
   * quelque chose : un nom mal écrit dont la correction compte, un produit dont on ne sait
   * pas encore où il se met.
   */
  sure: boolean
}

/** Au-delà, trop de lectures possibles : on ne promet rien. */
const MAX_DOUBTS = 4

/** Toutes les listes que l'analyse peut en faire : chaque nom douteux, corrigé ou non. */
function readings(read: IngredientRead): IngredientRead['items'][] {
  return read.doubts.reduce<IngredientRead['items'][]>(
    (all, d) => all.flatMap((items) => [items, items.map((i) => (i.position === d.position ? d : i))]),
    [read.items],
  )
}

export function exactScore(
  draft: OnboardingDraft,
  product: Pick<ScannedProduct, 'name' | 'score' | 'category' | 'sheet'>,
  read: IngredientRead,
): ExactScore | null {
  const sheet = read.sheet ?? product.sheet
  const where = sheet ?? { catalogCategory: product.category, categories: [product.category] }
  const personne = read.ok ? personOf(draft) : NOBODY
  const of = (items: IngredientRead['items']) => {
    const note = sheet?.note ?? (read.ok ? noteDe(items, product.score) : product.score)
    if (note === null || !Number.isFinite(note)) return null
    return { ...scorePour({ produit: { ...where, productName: product.name, note }, items, personne }), note }
  }
  const r = of(read.ok ? read.items : [])
  if (!r) return null
  const placed = r.contexte.zoneCertain && (r.contexte.source === 'catalog' || r.contexte.source === 'name')
  const sure =
    read.ok &&
    (sheet !== undefined ||
      (read.firm && placed && read.doubts.length <= MAX_DOUBTS && readings(read).every((items) => of(items)?.score === r.score)))
  return { ...r, sure }
}
