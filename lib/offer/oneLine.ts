/**
 * Quel titre, et à quelle taille, pour tenir sur UNE ligne : la phrase entière si elle
 * reste assez grande, sinon sa forme courte. Pur, essayé dans `lib/__tests__/oneLine.test.ts`.
 */

/** Un titre de carte (`typography.cardTitle`). */
export const TITLE_SIZE = 20
/** En dessous, mieux vaut dire moins que d'écrire plus petit. */
const SMALLEST = 18

/** `long`, `short` : leur largeur à la taille d'un titre de carte ; `room` : la place. */
export function fitOneLine(room: number, long: number, short: number): { which: 'long' | 'short'; size: number } {
  const size = (width: number) => Math.min(TITLE_SIZE, Math.floor((TITLE_SIZE * 2 * room) / width) / 2)
  const full = size(long)
  return full >= SMALLEST ? { which: 'long', size: full } : { which: 'short', size: size(short) }
}
