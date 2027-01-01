/**
 * MySubscriptionView : page « Mon abonnement » d'un membre Premium.
 *
 * Rendue par /offre quand le profil est Premium (la ligne « Mon abonnement » du
 * profil y mène). Pastille « Premium actif » en or, puis Formule, Essai (si essai en
 * cours), Renouvellement et réponses de Perle. Sous la carte : « Gérer dans
 * l'App Store / Google Play » (résiliation et changement de formule se font
 * chez le magasin) et « Restaurer mes achats ».
 *
 * Les infos d'abonnement sont relues ici auprès de RevenueCat (et relues après
 * une restauration). Les crédits viennent de `credit_tiers`, jamais du code.
 */

import { useCallback, useEffect, useState, type FC } from 'react'
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { SafeAreaView } from 'react-native-safe-area-context'
import type { CustomerInfo } from 'react-native-purchases'

import { PaperGrain } from '@/components/design/PaperGrain'
import { QuietButton } from '@/components/design/QuietButton'
import { Reveal } from '@/components/design/Reveal'
import { SettingsGroup, SettingsRow } from '@/components/profile/SettingsList'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { PageTop } from '@/components/shared/PageTop'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { periodLabel, useCreditTiers } from '@/hooks/useCreditTiers'
import { BALANCE } from '@/lib/offer/words'
import { useRestorePurchases } from '@/hooks/useRestorePurchases'
import { getCustomerInfo, withTimeout } from '@/lib/revenucat/client'
import { summarizeSubscription, type SummaryRow } from '@/lib/paywall/subscriptionSummary'

interface Props {
  /** Infos déjà chargées par l'écran parent (affichage immédiat), sinon null. */
  initialCustomerInfo: CustomerInfo | null
  onClose: () => void
}

const CUSTOMER_TIMEOUT_MS = 8000

export const MySubscriptionView: FC<Props> = ({ initialCustomerInfo, onClose }) => {
  const [info, setInfo] = useState<CustomerInfo | null>(initialCustomerInfo)
  const [loading, setLoading] = useState(initialCustomerInfo == null)

  const refresh = useCallback(async () => {
    const next = await withTimeout(getCustomerInfo(), CUSTOMER_TIMEOUT_MS, null)
    if (next) setInfo(next)
    setLoading(false)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const summary = summarizeSubscription(info, Platform.OS)
  const { data: tiers } = useCreditTiers()
  const premiumTier = tiers?.premium ?? null
  const creditsRow: SummaryRow | null = premiumTier
    ? { label: BALANCE.title, value: `${premiumTier.amount} ${periodLabel(premiumTier.period)}`.trim() }
    : null
  const rows = creditsRow ? [...summary.rows, creditsRow] : summary.rows

  const { restore, restoring } = useRestorePurchases(summary.storeName)
  const handleRestore = async () => {
    const next = await restore()
    if (next) setInfo(next)
  }

  const handleManage = async () => {
    const fallback =
      summary.storeName === 'App Store'
        ? Platform.OS === 'ios'
          ? 'itms-apps://apps.apple.com/account/subscriptions'
          : 'https://apps.apple.com/account/subscriptions'
        : 'https://play.google.com/store/account/subscriptions'
    try {
      await Linking.openURL(summary.managementUrl ?? fallback)
    } catch {
      Alert.alert(
        'Impossible d’ouvrir la page',
        `Gère ton abonnement directement dans les réglages ${summary.storeName} de ton téléphone.`,
      )
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <PaperGrain />
      <PageTop
        onBack={onClose}
        title="Mon abonnement"
        right={
          <View style={styles.pill}>
            <Ionicons name="checkmark-circle" size={18} color={colors.gold} />
            <Text style={styles.pillText}>Premium actif</Text>
          </View>
        }
      />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Reveal stagger={70} style={styles.stack}>
          <SettingsGroup>
            {rows.map((r) => (
              <SettingsRow key={r.label} label={r.label} value={r.value} />
            ))}
            {loading && summary.rows.length === 0 ? (
              <View style={styles.rowLoading}>
                <ActivityIndicator size="small" color={colors.inkMuted} />
              </View>
            ) : null}
          </SettingsGroup>

          <QuietButton
            label={`Gérer dans ${summary.storeName === 'App Store' ? 'l’App Store' : 'Google Play'}`}
            icon="open-outline"
            onPress={() => void handleManage()}
          />

          <Pressable
            onPress={() => void handleRestore()}
            disabled={restoring}
            hitSlop={8}
            style={styles.restoreBtn}
            accessibilityRole="button"
            accessibilityLabel="Restaurer mes achats"
          >
            {restoring ? (
              <ActivityIndicator size="small" color={colors.inkMuted} />
            ) : (
              <Text style={styles.restoreText}>Restaurer mes achats</Text>
            )}
          </Pressable>
        </Reveal>
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingHorizontal: spacing.base, paddingBottom: spacing['2xl'] },
  stack: { gap: spacing.md },
  // L'or veut dire Premium, partout dans l'appli.
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.goldSoft,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    borderRadius: radius.full,
    paddingLeft: spacing.sm,
    paddingRight: spacing.md,
    paddingVertical: 6,
  },
  pillText: { ...typography.smallSemiBold, color: colors.gold },
  rowLoading: { minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  restoreBtn: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.base },
  restoreText: { ...typography.smallSemiBold, color: colors.inkMuted },
})
