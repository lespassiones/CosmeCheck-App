/**
 * La bande d'un produit : sa liste d'ingrédients, un trait par ingrédient, dans l'ordre
 * de l'étiquette (du plus présent au moins présent), à la couleur de sa note.
 *
 * Deux produits n'ont jamais la même. Pas de liste lue, pas de bande : elle ne décore
 * jamais. Pur, essayé dans `lib/__tests__/band.test.ts`.
 */

export const BAND_TONES = ['vert', 'jaune', 'orange', 'rouge'] as const
/** `null` : ingrédient pas reconnu. Il garde sa place, sans couleur. */
export type BandTone = (typeof BAND_TONES)[number] | null

/** La couleur de la base (« Vert ») devient celle du dessin. */
function toneOf(rating: string | null | undefined): BandTone {
  const word = (rating ?? '').toLowerCase()
  return BAND_TONES.find((tone) => tone === word) ?? null
}

interface ReadItem {
  position?: number | null
  colorRating?: string | null
  /** La couleur de l'ingrédient le plus proche, quand le sien n'est pas sûr : celle de la liste. */
  dbColorRating?: string | null
}

/** `null` : rien à dessiner (liste vide, ou aucun ingrédient reconnu). */
export function bandOf(items: readonly ReadItem[] | null | undefined): BandTone[] | null {
  if (!items || items.length === 0) return null
  const ordered = items.every((i) => typeof i.position === 'number')
    ? [...items].sort((a, b) => (a.position as number) - (b.position as number))
    : items
  const band = ordered.map((i) => toneOf(i.colorRating ?? i.dbColorRating))
  return band.some((tone) => tone !== null) ? band : null
}

/** Largeur d'un trait, vide compris : le dessin s'étire ensuite à la largeur voulue. */
const STEP = 10
/** Le vide entre deux traits. Plus fin quand la liste est longue, pour qu'elle reste lisible. */
const gapFor = (count: number): number => (count > 34 ? 1.4 : 1.6)

/** Le dessin : un seul tracé par couleur, donc cinq formes au plus, même pour 60 ingrédients. */
export function bandPaths(band: readonly BandTone[]): { width: number; paths: { tone: BandTone; d: string }[] } {
  const gap = gapFor(band.length)
  const traits = new Map<BandTone, string>()
  band.forEach((tone, i) => {
    const x = i * STEP
    traits.set(tone, `${traits.get(tone) ?? ''}M${x} 0h${STEP - gap}v1h-${STEP - gap}z`)
  })
  return { width: band.length * STEP - gap, paths: [...traits].map(([tone, d]) => ({ tone, d })) }
}

const SAID: Record<(typeof BAND_TONES)[number], [string, string]> = {
  vert: ['vert', 'verts'],
  jaune: ['jaune', 'jaunes'],
  orange: ['orange', 'orange'],
  rouge: ['rouge', 'rouges'],
}

/** Pour un lecteur d'écran : « 24 ingrédients : 18 verts, 4 jaunes, 2 rouges ». */
export function bandLabel(band: readonly BandTone[]): string {
  const counts = BAND_TONES.map((tone) => ({ tone, n: band.filter((t) => t === tone).length })).filter((c) => c.n > 0)
  const total = `${band.length} ingrédient${band.length > 1 ? 's' : ''}`
  return `${total} : ${counts.map(({ tone, n }) => `${n} ${SAID[tone][n > 1 ? 1 : 0]}`).join(', ')}`
}
