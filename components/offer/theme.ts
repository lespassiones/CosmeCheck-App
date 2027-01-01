/**
 * Les couleurs de l'offre : la nuit (ce qu'elle voulait, et le choix), la crème
 * (les raisons), le rose (l'action). Le vert ne veut dire qu'une chose : « bon ».
 */

/** Fond crème réservé à l'offre Premium (règle du design system). */
export const PREMIUM_CREAM = '#FDF6EC'
/** Nuit prune : l'en-tête et le pied. Pas de violet (`accent` fait « IA »). */
export const PAYWALL_NIGHT = '#1A1219'
export const NIGHT_GRADIENT = ['#120D12', '#2A1520'] as const
/** Un trait ou une case posés sur la nuit. Plein, jamais translucide. */
export const NIGHT_LINE = '#7A5A69'
export const NIGHT_TILE = '#33202B'
/** Rose éclairci : `rose` pur manque de contraste sur la nuit. */
export const ROSE_ON_NIGHT = '#FB7185'
