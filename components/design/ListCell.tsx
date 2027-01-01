/**
 * Une case d'une longue liste posée sur une carte blanche : la première et la dernière
 * en portent les arrondis. Chaque case reste seule dans la `FlatList`, qui peut en avoir
 * des centaines, et l'œil voit une seule carte.
 */
import type { FC, ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { colors } from '@/constants/colors'
import { radius } from '@/constants/spacing'

export const ListCell: FC<{ first: boolean; last: boolean; children: ReactNode }> = ({ first, last, children }) => (
  <View style={[styles.side, first && styles.first, last && styles.last]}>{children}</View>
)

const styles = StyleSheet.create({
  side: {
    backgroundColor: colors.surface,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  first: { borderTopWidth: 1, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  last: { borderBottomWidth: 1, borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
})
