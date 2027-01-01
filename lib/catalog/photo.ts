/** Ce que l'adresse d'une photo du catalogue dit d'elle (mesuré le 01/01/2027). */

/** L'image « pas de photo » d'un site de prix, rangée comme une vraie photo. */
const NO_PHOTO = /\/nophoto\b/i
/** Photo de vitrine, sur fond blanc. Les autres sont souvent prises à la main, chez quelqu'un. */
const PACKSHOT = /\/photos\/products\//

export const hasCleanPhoto = (url: string | null | undefined): boolean => PACKSHOT.test(url ?? '')

export const isNoPhoto = (url: string | null | undefined): boolean => NO_PHOTO.test(url ?? '')
