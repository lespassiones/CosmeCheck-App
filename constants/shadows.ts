/**
 * Le bord des surfaces (01/01/2027).
 *
 * Une carte n'a pas d'ombre : un filet suffit à la détacher du papier. C'est plus calme,
 * et bien plus léger à dessiner sur un petit Android. Une ombre ne dit qu'une chose :
 * « je flotte au-dessus du reste ».
 */
import { colors } from '@/constants/colors'

/** Le bord d'une carte : un filet, aucune ombre. */
export const cardEdge = { borderWidth: 1, borderColor: colors.border } as const

/** Ce qui flotte vraiment : la bulle de Perle, un message, un menu. */
export const floating = { boxShadow: '0px 6px 16px rgba(43, 27, 36, 0.16)' } as const

/** Une barre ou une feuille collée en bas de l'écran : son ombre monte. */
export const floatingUp = { boxShadow: '0px -4px 16px rgba(43, 27, 36, 0.10)' } as const
