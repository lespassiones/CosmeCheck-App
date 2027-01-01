/**
 * NotFound : un lien qui ne mène nulle part. Perle le dit, et un bouton ramène à l'accueil.
 */
import { StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { router } from 'expo-router'
import { SafeAreaView } from 'react-native-safe-area-context'

import { PaperGrain } from '@/components/design/PaperGrain'
import { WhiteCard } from '@/components/design/WhiteCard'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'

const PERLE = require('@/assets/images/onboarding/perle-loupe.webp')

export default function NotFound() {
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <PaperGrain />
      <WhiteCard padding={spacing.xl} style={styles.card}>
        <Image source={PERLE} style={styles.perle} contentFit="contain" />
        <Text style={styles.title} accessibilityRole="header">
          Cette page n'existe plus
        </Text>
        <Text style={styles.subtitle}>Perle a cherché partout. Tes produits, eux, sont bien là.</Text>
        <View style={styles.button}>
          <PrimaryButton compact label="Retour à l'accueil" onPress={() => router.dismissTo(ROUTES.TABS.HOME)} />
        </View>
      </WhiteCard>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, justifyContent: 'center', paddingHorizontal: spacing.xl, backgroundColor: colors.bg },
  card: { alignItems: 'center' },
  perle: { width: 120, height: 120, marginBottom: spacing.base },
  title: { ...typography.h3, color: colors.ink, textAlign: 'center' },
  subtitle: { ...typography.body, color: colors.inkMuted, textAlign: 'center', marginTop: spacing.sm },
  button: { alignSelf: 'stretch', marginTop: spacing.xl },
})
