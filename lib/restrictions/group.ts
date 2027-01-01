/**
 * groupRestrictionMatches : regroupe les correspondances de checkRestrictions
 * par restriction de l'utilisateur, pour la feuille « N de tes restrictions ».
 *
 * Une ligne par famille restreinte présente (ex. « Allergènes parfumants » avec
 * Linalool et Limonene) puis une ligne par ingrédient restreint présent.
 * Le nombre de groupes est EXACTEMENT le compteur « Contient N de tes
 * restrictions » (familles uniques + ingrédients uniques, même formule que le web).
 */
import { RESTRICTION_OPTIONS } from '@/lib/onboarding/content'
import { AVOIDS } from '@/lib/offer/words'
import type { CheckableItem, RestrictionMatch } from './check'

import { LEXIQUE } from '../../supabase/functions/_shared/motsEvites'

export interface RestrictionGroupIngredient {
  position: number
  /** Nom INCI tel qu'il apparaît dans le produit. */
  name: string
  /** Slug de la fiche ingrédient, null si l'ingrédient n'est pas reconnu. */
  slug: string | null
}

export interface RestrictionGroup {
  key: string
  kind: 'family' | 'ingredient'
  /** Nom de la famille (référentiel) ou de l'ingrédient restreint. */
  label: string
  /** Ingrédients du produit concernés, dans l'ordre de la formule, sans doublon. */
  ingredients: RestrictionGroupIngredient[]
}

const boxOf = (g: RestrictionGroup, avoided: readonly string[]) =>
  RESTRICTION_OPTIONS.find((o) => o.families.every((f) => avoided.includes(f)) && o.families.some((f) => g.key === `f:${f}`))

/** Ce qu'elle a écrit avec ses mots : « coco ». */
const wordOf = (g: Pick<RestrictionGroup, 'key' | 'label'>) =>
  g.key.startsWith('i:mot:') ? LEXIQUE.find((m) => m.nom === g.label) : undefined

/** La phrase de la fiche, en trois morceaux : le milieu est en gras. */
export interface AvoidedSentence {
  before: string
  strong: string
  after: string
}

/**
 * « Contient de la coco, que tu évites. » Un nom d'emballage ne se dit pas avec un article :
 * « Contient ce que tu évites : Phenoxyethanol ». `null` : il n'y a rien.
 */
export function avoidedSentence(groups: readonly RestrictionGroup[], avoided: readonly string[] = []): AvoidedSentence | null {
  if (groups.length === 0) return null
  const said = groups.map((g) => {
    const box = boxOf(g, avoided)
    // Linalool seul n'est pas « du parfum ».
    if (box?.key === 'parfum' && !groups.some((o) => o.key === 'f:parfum-synthese')) return null
    return box?.alert ?? wordOf(g)?.phrase ?? null
  })
  const names = [...new Set(said)]
  if (names.length > 2 || names.includes(null)) return { before: AVOIDS.found, strong: restrictionNames(groups, avoided), after: '' }
  return { before: 'Contient ', strong: names.join(' et '), after: ', que tu évites' }
}

/**
 * « parfum, alcool et 2 autres » : leurs noms, jamais seulement leur nombre. Quand elle
 * évite toute une case du parcours (`avoided`), c'est le mot de la case : « parfum », pas
 * « allergènes parfumants et parfum (synthèse) ». Le détail est dans la feuille.
 */
export function restrictionNames(groups: readonly RestrictionGroup[], avoided: readonly string[] = [], max = 2): string {
  const nameOf = (g: RestrictionGroup): string => {
    if (g.kind !== 'family' && !wordOf(g)) return g.label
    return boxOf(g, avoided)?.short ?? g.label.charAt(0).toLowerCase() + g.label.slice(1)
  }
  const names = [...new Set(groups.map(nameOf))]
  if (names.length <= max) return names.join(' et ')
  const more = names.length - max
  return `${names.slice(0, max).join(', ')} et ${more} autre${more > 1 ? 's' : ''}`
}

export function groupRestrictionMatches(
  matches: RestrictionMatch[],
  items: CheckableItem[],
): RestrictionGroup[] {
  const slugByPosition = new Map<number, string | null>()
  for (const it of items) slugByPosition.set(it.position, it.slug ?? null)

  const groups = new Map<string, RestrictionGroup>()
  const seenNames = new Map<string, Set<string>>()

  for (const m of [...matches].sort((a, b) => a.position - b.position)) {
    const key = `${m.kind === 'family' ? 'f' : 'i'}:${m.slug}`
    let group = groups.get(key)
    if (!group) {
      group = { key, kind: m.kind, label: m.label, ingredients: [] }
      groups.set(key, group)
      seenNames.set(key, new Set())
    }
    const name = m.inciName.trim()
    const dedupe = name.toLowerCase()
    const seen = seenNames.get(key)!
    if (!name || seen.has(dedupe)) continue
    seen.add(dedupe)
    group.ingredients.push({
      position: m.position,
      name,
      slug: slugByPosition.get(m.position) ?? null,
    })
  }

  const byLabel = (a: RestrictionGroup, b: RestrictionGroup) =>
    a.label.localeCompare(b.label, 'fr', { sensitivity: 'base' })
  const all = [...groups.values()]
  return [
    ...all.filter((g) => g.kind === 'family').sort(byLabel),
    ...all.filter((g) => g.kind === 'ingredient').sort(byLabel),
  ]
}
