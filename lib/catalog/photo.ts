/** Ce que l'adresse d'une photo du catalogue dit d'elle (mesuré le 01/01/2027). */

/** L'image « pas de photo » d'un site de prix, rangée comme une vraie photo. */
const NO_PHOTO = /\/nophoto\b/i
/** Photo de vitrine, sur fond blanc. Les autres sont souvent prises à la main, chez quelqu'un. */
const PACKSHOT = /\/photos\/products\//

export const hasCleanPhoto = (url: string | null | undefined): boolean => PACKSHOT.test(url ?? '')

export const isNoPhoto = (url: string | null | undefined): boolean => NO_PHOTO.test(url ?? '')

/**
 * Comment poser une photo dans une zone en hauteur : elle la remplit (`cover`), ou le produit
 * reste entier sur du blanc (`contain`). Une photo prise à la main est en 3 sur 4 (35 sur 40) :
 * elle remplit. Une photo de vitrine est carrée, sur fond blanc (37 sur 40) : entière. Pareil
 * quand elle est découpée au ras du flacon ou très large : on n'en verrait que le milieu.
 * `ratio` : largeur sur hauteur, `null` tant qu'elle n'est pas lue.
 */
export const photoFit = (url: string | null | undefined, ratio: number | null): 'cover' | 'contain' =>
  hasCleanPhoto(url) || (ratio !== null && (ratio < 0.45 || ratio > 1.6)) ? 'contain' : 'cover'
