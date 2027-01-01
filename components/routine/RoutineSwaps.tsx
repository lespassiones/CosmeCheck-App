/**
 * « Voir par quoi les remplacer » : le bouton de la routine, et ce qui s'ouvre derrière.
 * Le même sur l'onglet et sur la liste entière.
 *
 * Il ne s'affiche que s'il y a quelque chose à remplacer (sous 70). Quand tout va bien, on
 * le dit, avec une coche : on ne vend jamais une recherche qui ne trouverait rien.
 */
import { type FC, useEffect } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { SuggestionsDeck } from '@/components/routine/SuggestionsDeck'
import { SuggestionsLoadingOverlay } from '@/components/routine/SuggestionsLoadingOverlay'
import { colors } from '@/constants/colors'
import { typography } from '@/constants/typography'
import { useAlternativesDeck } from '@/hooks/useAlternativesDeck'
import { useAppConfig } from '@/hooks/useAppConfig'
import { useIsPremium } from '@/hooks/useIsPremium'
import type { RoutineItem } from '@/hooks/useRoutine'
import type { RoutineFit } from '@/hooks/useRoutineFit'
import { phCapture } from '@/lib/analytics/posthog'
import { ROUTINE_SWAPS } from '@/lib/offer/words'

export const RoutineSwaps: FC<{ items: RoutineItem[]; fit: RoutineFit }> = ({ items, fit }) => {
  const { config } = useAppConfig()
  const premium = useIsPremium()
  const deck = useAlternativesDeck(items)
  const shown = config.flag_suggestions && fit.scores.length > 0
  const closed = shown && !premium && fit.ready && fit.low > 0
  useEffect(() => {
    if (closed) phCapture('lock_viewed', { source: 'routine' })
  }, [closed])

  if (!shown) return null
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
          icon={premium ? undefined : 'lock-closed'}
          label={ROUTINE_SWAPS.button(items.length)}
          loading={deck.deckLoading}
          onPress={() => void deck.openSuggestions()}
        />
      )}
      <SuggestionsLoadingOverlay visible={deck.deckLoading && !deck.deckOpen} message={ROUTINE_SWAPS.searching} />
      <SuggestionsDeck
        visible={deck.deckOpen}
        suggestions={deck.deck}
        keepingKey={deck.keepingKey}
        comparingKey={deck.comparingKey}
        keptKeys={deck.keptKeys}
        onClose={deck.closeDeck}
        onKeep={deck.handleKeep}
        onCompare={deck.handleCompare}
        onOpenAlternative={deck.handleOpenAlternative}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  room: { minHeight: 50, justifyContent: 'center' },
  good: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  goodText: { ...typography.smallSemiBold, color: colors.ink, flexShrink: 1 },
})
