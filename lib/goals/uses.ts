/**
 * Où chercher, et à quoi sert ce qu'on y trouve (`OBJECTIFS.md`).
 *
 * On ne compare que ce qui se remplace : des crèmes entre elles, des shampooings entre
 * eux. Chaque usage a ses rayons du catalogue et un nom de référence : `isSameUse` écarte
 * ainsi le gommage rangé parmi les crèmes, comme sur une fiche.
 *
 * Un rayon n'est lu que s'il peut servir (`only`) : pas de shampooing pour boucles à qui
 * n'en a pas demandé, et moins de choses à télécharger.
 */
import { normalizeToken } from '@/lib/analysis/alternativesFilter'
import { isSpecificCategorySlug, productNameToCategoryPrefix, productTypeToCategoryPrefix } from '@/lib/catalog/productTypeCategory'
import { isBar, isForChild, isMisfiled, isSunscreen, kindOf } from '@/lib/catalog/sameUse'
import type { GoalZone, Look, Need } from '@/lib/goals/needs'

export type Use = 'creme' | 'cible' | 'shampooing' | 'cheveux' | 'corps' | 'soleil'

export interface Aisle {
  /** Rayon exact du catalogue. */
  shelf: string
  /** Un nom ordinaire de ce rayon : ce qui ne sert pas à la même chose est écarté. */
  like: string
  /** Lu seulement si elle cherche l'une de ces choses. */
  only?: readonly Look[]
}

interface UseRow {
  zone: GoalZone
  /** Le titre de la comparaison. */
  title: string
  /** Ce qu'il peut vraiment changer : un shampooing ne répare pas des longueurs, un soin ne lave pas. */
  looks: readonly Look[]
  aisles: readonly Aisle[]
}

const SKIN = 'soin-du-corps-et-visage'
const WASH = 'coiffure/shampooing/shampooing'
const CARE = 'coiffure/soin-capillaire'
const FACE_LOOKS: readonly Look[] = ['imperfections', 'eclat', 'age', 'apaise', 'hydrate', 'nourrit']

export const USES: Record<Use, UseRow> = {
  creme: {
    zone: 'visage',
    title: 'Crèmes pour le visage',
    looks: FACE_LOOKS,
    aisles: [
      { shelf: `${SKIN}/creme-hydratante/creme-visage`, like: 'Crème visage' },
      { shelf: `${SKIN}/creme-hydratante/hydratant-visage-nuit`, like: 'Crème visage' },
      { shelf: `${SKIN}/soin-anti-age/creme-anti-age-visage-jour`, like: 'Crème visage', only: ['age', 'eclat'] },
      { shelf: `${SKIN}/soin-anti-age/creme-anti-age-visage-nuit`, like: 'Crème visage', only: ['age'] },
    ],
  },
  cible: {
    zone: 'visage',
    title: 'Sérums et soins ciblés',
    looks: FACE_LOOKS,
    aisles: [
      { shelf: `${SKIN}/creme-hydratante/serum-hydratant-visage`, like: 'Sérum visage' },
      { shelf: `${SKIN}/soin-acne-et-imperfection/soin-anti-imperfections`, like: 'Soin visage', only: ['imperfections'] },
      { shelf: `${SKIN}/soin-acne-et-imperfection/soin-anti-taches`, like: 'Soin visage', only: ['eclat'] },
      { shelf: `${SKIN}/soin-anti-age/serum-visage-jour-anti-age`, like: 'Sérum visage', only: ['age', 'eclat'] },
    ],
  },
  shampooing: {
    zone: 'cheveux',
    title: 'Shampooings',
    looks: ['cuir', 'pellicules', 'gras', 'boucles'],
    aisles: [
      { shelf: `${WASH}-classique`, like: 'Shampooing', only: ['cuir', 'gras'] },
      { shelf: `${WASH}-cheveux-secs-et-abimes`, like: 'Shampooing', only: ['cuir'] },
      { shelf: `${WASH}-cheveux-gras`, like: 'Shampooing', only: ['gras'] },
      { shelf: `${WASH}-antipelliculaire`, like: 'Shampooing', only: ['pellicules'] },
      { shelf: `${WASH}-cheveux-boucles`, like: 'Shampooing', only: ['boucles'] },
    ],
  },
  cheveux: {
    zone: 'cheveux',
    title: 'Soins pour les cheveux',
    looks: ['nourrit', 'brillance', 'boucles'],
    aisles: [
      { shelf: `${CARE}/apres-shampooing`, like: 'Après-shampooing' },
      { shelf: `${CARE}/masque-capillaire`, like: 'Masque cheveux' },
      { shelf: `${CARE}/soin-cheveux-secs-et-abimes`, like: 'Soin cheveux', only: ['nourrit', 'brillance'] },
      { shelf: `${CARE}/huile-capillaire`, like: 'Huile cheveux', only: ['nourrit', 'brillance'] },
      { shelf: `${CARE}/soin-cheveux-boucles`, like: 'Soin cheveux', only: ['boucles'] },
      { shelf: 'coiffure/produits-coiffants/creme-coiffante', like: 'Crème cheveux', only: ['boucles'] },
    ],
  },
  corps: {
    zone: 'corps',
    title: 'Soins pour le corps',
    looks: ['nourrit'],
    aisles: [{ shelf: `${SKIN}/creme-hydratante/hydratant-corps`, like: 'Lait corps' }],
  },
  soleil: {
    zone: 'soleil',
    title: 'Crèmes solaires',
    looks: ['soleil'],
    aisles: [
      { shelf: 'produit-solaire/creme-solaire', like: 'Crème solaire SPF 30' },
      { shelf: 'produit-solaire/creme-solaire/creme-solaire', like: 'Crème solaire SPF 30' },
    ],
  },
}

export const USE_ORDER = Object.keys(USES) as Use[]

/** Ce qu'un souhait fait chercher : une chose, parfois deux. */
export const looksOf = (n: Pick<Need, 'look' | 'also'>): Look[] => (n.also ? [n.look, n.also] : [n.look])

/** Ce qu'elle cherche et que cet usage peut servir, dans l'ordre de ses objectifs. */
export const needsOf = (use: Use, needs: readonly Need[]): Need[] =>
  needs.filter((n) => n.zone === USES[use].zone && looksOf(n).some((l) => USES[use].looks.includes(l)))

/** Les rayons à lire pour elle. Vide : cet usage ne sert aucun de ses objectifs. */
export function aislesOf(use: Use, needs: readonly Need[]): Aisle[] {
  const looks = needsOf(use, needs).flatMap(looksOf)
  return looks.length === 0 ? [] : USES[use].aisles.filter((a) => !a.only || a.only.some((l) => looks.includes(l)))
}

/** Le rayon où le ranger, de la source la plus sûre à la moins sûre. `null` : rien ne le dit. */
export function shelfOf(p: { shelves: readonly (string | null | undefined)[]; type: string | null; name: string }): string | null {
  const exact = p.shelves.find(isSpecificCategorySlug)
  return exact?.trim() ?? (productTypeToCategoryPrefix(p.type) ?? productNameToCategoryPrefix(p.name))?.replace(/\/%$/, '') ?? null
}

/** Ce que son nom vise et que la comparaison ne vise pas, même quand son rayon se trompe. */
const ELSEWHERE =
  /\b(yeux|eyes?|cils|sourcils|levres?|lips?|ongles?|patchs?|gommages?|gommant\w*|scrubs?|peelings?|exfoliant\w*|rasage|barbe|deodorant\w*|anti-?transpirant\w*|dentifrice|parfums? d|autobronzant\w*|apres-?(soleil|solaires?)|maquillage|mascara|fond de teint|intimes?|coffrets?|kits?|lingettes?|poux|lentes|shampo\w* secs?|dry shampo\w*|coloration|colorante?s?|teinture|hair (colou?r|dye)|teintee?s?|tinted|[bcd]{2} (creme|cream)|poudres?)\b/
const HANDS_FEET = /\b(mains?|hands?|pieds?|foot|feet|jambes?)\b/
const FACE = /\b(visage|face|facial|jour|nuit|day|night)\b/
const BODY = /\b(corps|body|corporel\w*)\b/
const MOIST: readonly (string | null)[] = [null, 'creme', 'lait', 'baume']
const HAIR_CARE: readonly (string | null)[] = [...MOIST, 'apres-shampooing', 'masque', 'huile', 'serum']

/**
 * À quel usage sert un produit déjà à elle : même rayon, même zone, même geste que ceux
 * qu'on lui montre. `null` au moindre doute : sans « Le tien », la comparaison reste juste.
 * Un déodorant sans mot clair dans son nom (« Motionsense ») passait pour une crème.
 */
export function useOf({ name, shelf }: { name: string; shelf: string | null }): Use | null {
  const said = normalizeToken(name)
  const kind = kindOf(name)
  // Aucun rayon, mais un nom de crème : c'est un soin, à lui de dire pour quelle zone.
  const s = shelf ?? (kind && MOIST.includes(kind) ? 'soin-du-corps-et-visage/creme-hydratante' : '')
  const is = (kinds: readonly (string | null)[]) => kinds.includes(kind)
  if (ELSEWHERE.test(said) || (HANDS_FEET.test(said) && !FACE.test(said) && !BODY.test(said))) return null
  if (isForChild({ name, category: shelf }) || isMisfiled({ name, category: shelf })) return null

  if (/^produit-solaire\/(creme|protection)-solaire/.test(s)) return isSunscreen(name) || is([null, 'creme']) ? 'soleil' : null
  // Un pain solide se choisit et s'utilise autrement ; un solaire solide protège comme les autres.
  if (isBar({ name, ingredientsText: null })) return null
  if (/^coiffure\/shampooing(?!.*-(anti-poux|botox|sec|enfant|solide)$)/.test(s)) return is([null, 'shampooing']) ? 'shampooing' : null
  if (/^coiffure\/soin-capillaire(?!\/(botox|gommage|lissage|serum|soin-(anti-chute|anti-poux|croissance|cuir|cheveux-gras)|.*solide))/.test(s) || /\/creme-coiffante$/.test(s)) {
    return is(HAIR_CARE) ? 'cheveux' : null
  }
  if (!s.startsWith('soin-du-corps-et-visage/')) return null

  if (/\/(serum-(hydratant|visage|anti-imp)|soin-anti-(imperfections|taches|rougeurs)$|ampoules)/.test(s)) return is([...MOIST, 'serum']) ? 'cible' : null
  if (/\/(hydratant-corps|creme-corps)/.test(s)) return is(MOIST) ? 'corps' : null
  // Un rayon qui ne dit ni l'un ni l'autre : c'est au nom de dire la zone.
  const vague = /\/(creme-hydratante|soin-anti-age|soin-acne-et-imperfection)$/.test(s) && !/soin-du-visage/.test(s)
  const face = /\/(creme-visage|hydratant-visage|creme-anti-age-visage)|soin-du-visage\/creme/.test(s)
  if (!face && !(vague && (FACE.test(said) || BODY.test(said)))) return null
  if (kind === 'serum') return BODY.test(said) ? null : 'cible'
  if (!is(MOIST)) return null
  return BODY.test(said) && !FACE.test(said) ? 'corps' : 'creme'
}
