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

/** À quel usage sert un produit déjà à elle, d'après son rayon ou son nom. `null` : aucun des nôtres. */
export function useOf(p: { name: string; category: string | null; kind: string | null; part: string }): Use | null {
  const shelf = p.category ?? ''
  if (/solaire/.test(shelf)) return 'soleil'
  if (p.part === 'cheveux') {
    if (p.kind === 'shampooing' || /shampooing\/(?!apres)/.test(shelf)) return 'shampooing'
    return /coloration|lissage|coiffants\/(?!creme)/.test(shelf) ? null : 'cheveux'
  }
  // Un nettoyant ou un démaquillant ne se compare pas à une crème.
  if (p.kind !== null && !['serum', 'creme', 'lait', 'baume', 'huile', 'masque'].includes(p.kind)) return null
  if (/nettoyant|demaquillant|produit-de-bain|gommage|dentaire|deodorant|maquillage|parfum/.test(shelf)) return null
  if (p.part === 'corps') return /mains|pieds/.test(shelf) ? null : 'corps'
  if (p.kind === 'serum' || /serum|imperfection|taches/.test(shelf)) return 'cible'
  return p.kind === 'masque' ? null : 'creme'
}
