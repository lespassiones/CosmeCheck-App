/**
 * La liste d'ingrédients telle qu'on la compte sur le flacon.
 *
 * POURQUOI (01/01/2027) : 356 fiches du catalogue commencent par « Aqua, Water »
 * ou « Aqua, Water, Eau ». C'est un seul ingrédient écrit en plusieurs langues,
 * mais il comptait deux ou trois fois et décalait toutes les places : la
 * glycérine du nettoyant CeraVe, 2e sur le flacon, était dite « 3e ». Tout ce
 * qu'on affirme au verdict repose sur ces places.
 *
 * `parseInciList` ne change pas : il doit rester le même que côté serveur (note).
 */
import { parseInciList, type ParsedToken } from '@/lib/inci/parser'

const WATER_WORD = '(?:AQUA|WATER|EAU|AGUA|ACQUA|WASSER|WODA|VODA)'
const WATER_RE = new RegExp(`^${WATER_WORD}(?:[\\s/-]+${WATER_WORD})*$`)

/** L'eau nommée plusieurs fois de suite ne compte qu'une fois : on garde la première. */
export function withoutRepeatedWater<T>(items: readonly T[], nameOf: (item: T) => string): T[] {
  const isWater = (item: T | undefined): boolean => item !== undefined && WATER_RE.test(nameOf(item).trim().toUpperCase())
  return items.filter((item, i) => !(isWater(item) && isWater(items[i - 1])))
}

export function readInciList(text: string): ParsedToken[] {
  return withoutRepeatedWater(parseInciList(text), (t) => t.normalized).map((t, i) => ({ ...t, position: i }))
}
