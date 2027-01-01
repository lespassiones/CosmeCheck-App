/**
 * CreditsPill : pastille compacte du solde, « 2 réponses » (de Perle, jamais « crédits »).
 *
 * - Lit le solde via useCredits().
 * - Se masque tant que l'utilisateur n'est pas authentifié (ou pas de données).
 * - Style unique partout (28/09/2026, demande user) : pilule blanche bordée de
 *   gris, une bulle de conversation et le nombre en encre. Seule exception : sous
 *   10 % du quota, icône et texte passent en rose, pour que l'alerte reste visible.
 * - Toute la pastille mène à l'offre (`openOffer('pill')`). Plus de réponse : elle ouvre
 *   « Ton bilan », le même que celui d'une question refusée.
 */

import type { FC } from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'
import { Feather } from '@expo/vector-icons'
import * as Haptics from 'expo-haptics'

import { colors } from '@/constants/colors'
import { radius } from '@/constants/spacing'
import { fontFamilies } from '@/constants/typography'
import { showCreditsExhausted } from '@/lib/credits/exhaustedStore'
import { openOffer } from '@/lib/offer/openOffer'
import { answers, answersShort } from '@/lib/offer/words'
import { useAuth } from '@/hooks/useAuth'
import { useCredits } from '@/hooks/useCredits'

/** Seuil d'alerte : moins de 10 % du quota restant. */
const LOW_RATIO = 0.1

export const CreditsPill: FC = () => {
  const { isAuthenticated } = useAuth()
  const { credits, remaining, limit } = useCredits()

  // Masqué tant que non authentifié ou que la RPC n'a rien renvoyé.
  if (!isAuthenticated || !credits) return null

  // Si la RPC retourne ok:false, masque silencieusement (indique une erreur serveur).
  if (!credits.ok) return null

  const isLow = limit > 0 ? remaining / limit < LOW_RATIO : remaining <= 0
  const tint = isLow ? colors.rose : colors.ink

  const empty = remaining <= 0
  const open = () => {
    Haptics.selectionAsync().catch(() => {})
    if (empty) showCreditsExhausted()
    else openOffer('pill')
  }

  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={empty ? 'Plus de réponse gratuite. Voir ton bilan' : `Il te reste ${answers(remaining)}. Voir Premium`}
      hitSlop={6}
      style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
    >
      <Feather name="message-circle" size={14} color={tint} />
      <Text style={[styles.count, { color: tint }]} allowFontScaling={false}>
        {answersShort(remaining)}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 30,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  count: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    letterSpacing: -0.1,
  },
  pressed: {
    opacity: 0.7,
  },
})
