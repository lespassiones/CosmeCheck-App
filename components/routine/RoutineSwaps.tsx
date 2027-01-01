/**
 * « Voir par quoi les remplacer » : le bouton de la routine, vers l'écran à deux colonnes
 * (`app/remplacements`). Le même sur l'onglet et sur la liste entière, et jamais de cadenas :
 * l'écran s'ouvre pour tout le monde (Brian, 01/01/2027).
 *
 * Il ne s'affiche que s'il y a quelque chose à remplacer (sous 70). Quand tout va bien, on
 * le dit, avec une coche : on ne vend jamais une recherche qui ne trouverait rien.
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'

import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { typography } from '@/constants/typography'
import { useAppConfig } from '@/hooks/useAppConfig'
import type { RoutineFit } from '@/hooks/useRoutineFit'
import { ROUTINE_SWAPS } from '@/lib/offer/words'

export const RoutineSwaps: FC<{ fit: RoutineFit }> = ({ fit }) => {
  const { config } = useAppConfig()
  if (!config.flag_suggestions || fit.scores.length === 0) return null
  return (
    // La place du bouton, même avant de savoir : rien ne bouge ensuite.
    <View style={styles.room}>
      {!fit.ready ? null : fit.low === 0 ? (
        <View style={styles.good}>
          <Ionicons name="checkmark-circle" size={22} color={colors.success} />
          <Text style={styles.goodText}>{ROUTINE_SWAPS.allGood(fit.personal)}</Text>
        </View>
      ) : (
        <PrimaryButton
          compact
          label={ROUTINE_SWAPS.button(fit.low)}
          onPress={() => router.push(ROUTES.REMPLACEMENTS.FROM('routine'))}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  room: { minHeight: 50, justifyContent: 'center' },
  good: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  goodText: { ...typography.smallSemiBold, color: colors.ink, flexShrink: 1 },
})
