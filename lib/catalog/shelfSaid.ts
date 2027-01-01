/**
 * Le rayon d'un produit déjà analysé, lu à UN seul endroit : la fiche, « Tes remplacements »,
 * le premier remplaçant et les objectifs (`ALTERNATIVES-PARTOUT.md`, partie 6).
 *
 * Avant (01/01/2027), la liste croyait le rayon écrit par l'IA dans l'analyse. Il était inventé
 * 108 fois sur 109 : il avait l'air vrai, et la recherche se faisait dans un rayon vide.
 *
 * De la source la plus sûre à la moins sûre :
 *   0. sa réponse à « C'est quoi ? » : on ne la demande que quand tout le reste a échoué ;
 *   1. le catalogue, par le code-barres ;
 *   2. ce que l'analyse a gardé, s'il existe vraiment (`shelves.json`, 347 rayons) ;
 *   3. un rayon inventé, traduit avec ses propres mots ;
 *   4. le type écrit dans l'analyse (« Crème corps ») ;
 *   5. son nom : la recherche s'en charge déjà (`aisleSaid` pour les autres).
 *
 * Le score ne lit jamais ce rayon : il a sa propre case (`lib/onboarding/sheet.ts`).
 * Pur, essayé dans `lib/__tests__/shelfSaid.test.ts`.
 */
import type { ProductCategory } from '@/lib/ai/categorize'
import { KINDS, type Kind } from '@/lib/catalog/kinds'
import { CANONICAL_LEAF, isSpecificCategorySlug, productNameToCategoryPrefix, productTypeToCategoryPrefix, refineLeaf } from '@/lib/catalog/productTypeCategory'
import SHELVES from '@/lib/catalog/shelves.json'
import { categoryLabel } from '@/lib/categoryLabel'

const REAL: ReadonlySet<string> = new Set(SHELVES)
/** 3 678 solaires et quelques dentifrices sont rangés un cran plus bas que leur rayon : il existe aussi. */
const DEEPER = /^(produit-solaire\/(creme-solaire|apres-soleil|autobronzant)|hygiene-dentaire\/(dentifrice-adulte|bain-de-bouche))\/[a-z-]+$/

/** Ce rayon existe au catalogue : on peut y chercher. */
export const isShelf = (shelf: string | null | undefined): shelf is string => Boolean(shelf) && (REAL.has(shelf as string) || DEEPER.test(shelf as string))

/** Où sa réponse à « C'est quoi ? » est gardée, dans `result_json`. Le score ne la lit pas. */
export const SAID_SHELF = 'saidShelf'

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const fields = (json: unknown): Record<string, unknown> => (json && typeof json === 'object' ? json : {}) as Record<string, unknown>

const MOISTURISER = 'soin-du-corps-et-visage/creme-hydratante'

/** Des mots à un vrai rayon : la famille qu'ils disent, puis le nom du produit pour le rayon exact. */
function translated(words: string | null, name: string): string | null {
  const family = productTypeToCategoryPrefix(words)?.replace(/\/%$/, '')
  if (!family) return null
  const usual = CANONICAL_LEAF[family] ?? null
  const byName = refineLeaf(family, name)
  // Son nom ne précise rien : « crème visage » dit quand même le visage.
  const leaf = byName !== usual ? byName : refineLeaf(family, words)
  // « Crème » tout court : ni visage ni corps. La recherche lit alors toute la famille.
  if (family === MOISTURISER && leaf === usual && !/corps|corporel|body/i.test(`${name} ${words}`)) return family
  return [leaf, family].find(isShelf) ?? null
}

export interface ShelfSaid {
  /** Le rayon où chercher. `null` : rien ne le dit, il reste son nom. */
  category: string | null
  /** Celui que l'IA, ou elle-même, a choisi dans la liste : sert quand le catalogue n'en a pas de vrai. */
  shelf: string | null
  /** Lu dans l'analyse, pas au catalogue : avec un code-barres, la recherche le relit d'abord. */
  guessed: boolean
}

export function shelfSaid(p: {
  /** Le rayon du catalogue, quand on l'a déjà lu. */
  catalog?: string | null
  /** L'analyse gardée (`analyses.result_json`). */
  json: unknown
  /** `analyses.category_precise`. */
  precise: string | null | undefined
  name: string
}): ShelfSaid {
  const kept = fields(p.json)
  const precise = text(p.precise)
  const said = text(kept[SAID_SHELF])
  if (isShelf(said)) return { category: said, shelf: said, guessed: false }
  const shelf = isShelf(precise) ? precise : null
  // Un vrai rayon du catalogue se suffit. Un fourre-tout (« parapharmacie ») laisse parler l'IA aussi.
  if (isSpecificCategorySlug(p.catalog)) return { category: (p.catalog as string).trim(), shelf: isShelf(p.catalog) ? null : shelf, guessed: false }
  const real = [text(kept.catalogCategory), text(kept.category), precise].find(isShelf)
  // « coiffure/soins-capillaires/apres-shampooing » : le premier mot dit trop peu.
  const words = precise?.includes('/') ? precise.split('/').slice(1).join(' ') : precise
  const type = text(kept.productType) ?? categoryLabel(text(kept.category) as ProductCategory | null)
  const category = real ?? translated(words?.replace(/-/g, ' ') ?? null, p.name) ?? translated(type, p.name)
  return { category, shelf, guessed: true }
}

/** Le même, avec le dernier recours : la famille que dit son nom. */
export const aisleSaid = (said: Pick<ShelfSaid, 'category'>, name: string): string | null =>
  said.category ?? productNameToCategoryPrefix(name)?.replace(/\/%$/, '') ?? null

/** Ce que l'IA a hésité à dire (`result_json.choix`), d'abord, puis les douze réponses habituelles. */
export function kindsFor(json: unknown): Kind[] {
  const raw = fields(json).choix
  const first = (Array.isArray(raw) ? raw : []).flatMap((c): Kind[] => {
    const { dire, rayon } = fields(c)
    const say = text(dire)
    const shelf = text(rayon)
    return say && isShelf(shelf) && say.length <= 28 && !/[—–]/.test(say) ? [{ say: say.charAt(0).toUpperCase() + say.slice(1), shelf }] : []
  })
  const all = [...first.slice(0, 4), ...KINDS]
  return all.filter((k, i) => all.findIndex((o) => o.shelf === k.shelf || o.say === k.say) === i).slice(0, KINDS.length)
}
