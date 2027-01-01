/**
 * Ancienne page d'un produit de la routine. Elle doublait sa fiche (Brian, 01/01/2027) : les
 * liens déjà partis mènent à la fiche. Sa fréquence et de quoi le retirer sont derrière
 * « Ma routine » (`components/analysis/InRoutineSheet.tsx`).
 */
import type { FC } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { Redirect, useLocalSearchParams } from 'expo-router'

import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { useAuth } from '@/hooks/useAuth'
import { useRoutine } from '@/hooks/useRoutine'

const RoutineItemRedirect: FC = () => {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { user } = useAuth()
  const { items, isLoading } = useRoutine()
  const item = items.find((it) => it.id === id)
  if (item?.analysis) return <Redirect href={ROUTES.ANALYSE.DETAIL(item.analysis_id)} />
  // Plus dans sa routine : la routine, jamais une page vide.
  if (user && !isLoading) return <Redirect href={ROUTES.TABS.ROUTINE} />
  return (
    <View style={styles.root}>
      <ActivityIndicator color={colors.rose} />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
})

export default RoutineItemRedirect

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
