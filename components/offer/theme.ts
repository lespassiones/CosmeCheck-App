/**
 * Les couleurs de l'offre : la nuit prune (ce qu'elle voulait, et le choix), le papier
 * (les raisons), le rose (l'action). Le vert ne veut dire qu'une chose : « bon ».
 *
 * La nuit est l'encre de l'appli, pleine : ni dégradé, ni transparence (01/01/2027).
 */
import { colors } from '@/constants/colors'

/** Le fond des raisons : le même papier que le reste de l'appli. */
export const PREMIUM_CREAM = colors.bg
/** Nuit prune : l'en-tête et le pied. Pas de violet (`accent` fait « IA »). */
export const PAYWALL_NIGHT = colors.ink
/** Un trait ou une case posés sur la nuit. Pleins, jamais translucides. */
export const NIGHT_LINE = '#8A6878'
export const NIGHT_TILE = '#43303B'
/** La même case, choisie : elle rosit. */
export const NIGHT_TILE_ON = '#562D3C'
/** Le texte de second rang, sur la nuit. */
export const SOFT_ON_NIGHT = '#DDD1D7'
/** Rose éclairci : `rose` pur manque de contraste sur la nuit. */
export const ROSE_ON_NIGHT = '#FB7185'
