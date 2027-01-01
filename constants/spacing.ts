/**
 * Espaces (grille de 4) et arrondis de CosmeCheck (`docs/DESIGN_SYSTEM.md`).
 *
 * `base` sur les côtés, `block` entre deux blocs, `md` entre deux lignes. Une carte
 * s'arrondit à `card`, une photo ou un champ à `lg`, un bouton est une pilule (`full`).
 */

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 20,
  xl: 24,
  /** Entre deux blocs d'une page : un bloc, une idée, de l'air. */
  block: 28,
  '2xl': 32,
  '3xl': 48,
  '4xl': 64,
} as const

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  card: 24,
  pill: 28,
  full: 9999,
} as const

export type SpacingKey = keyof typeof spacing
export type RadiusKey = keyof typeof radius
