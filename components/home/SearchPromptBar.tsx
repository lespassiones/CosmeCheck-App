/**
 * La recherche de l'accueil : une pilule à toucher, qui dit ce qu'on peut y chercher.
 * Elle ouvre la recherche de produits ; le clavier vient là-bas.
 */
import type { FC } from 'react'
import { StyleSheet, Text } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { radius } from '@/constants/spacing'
import { typography } from '@/constants/typography'

const LABEL = 'Cherche un produit ou une marque'

export const SearchPromptBar: FC<{ onPress: () => void }> = ({ onPress }) => (
  <Pressable onPress={onPress} accessibilityRole="search" accessibilityLabel={LABEL} style={styles.bar}>
    <Ionicons name="search" size={20} color={colors.inkMuted} />
    <Text style={styles.label} numberOfLines={1}>
      {LABEL}
    </Text>
  </Pressable>
)

const styles = StyleSheet.create({
  bar: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  label: { ...typography.small, flex: 1, color: colors.inkMuted },
})
