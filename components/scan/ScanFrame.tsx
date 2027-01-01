/**
 * ScanFrame : le cadre des pages du scan (collage d'une composition, d'un lien).
 *
 * Le même haut de page que partout : « Retour » à gauche, le nom de la page dessous.
 */

import type { FC, ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { PaperGrain } from '@/components/design/PaperGrain'
import { PageTop } from '@/components/shared/PageTop'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'

export const ScanFrame: FC<{ title: string; onClose: () => void; children: ReactNode }> = ({
  title,
  onClose,
  children,
}) => (
  <SafeAreaView style={styles.safe} edges={['top']}>
    <PaperGrain />
    <PageTop title={title} onBack={onClose} />
    <View style={styles.body}>{children}</View>
  </SafeAreaView>
)

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1, paddingHorizontal: spacing.base },
})
