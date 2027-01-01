/**
 * « Comment marche ton essai » : aujourd'hui, le rappel, le premier paiement.
 * La ligne du rappel n'existe que si les notifications sont permises
 * (`scheduleTrialReminder` tient cette promesse après l'achat).
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { OfferCard } from '@/components/offer/OfferBody'
import { STORE_NAME } from '@/hooks/usePaywallCheckout'
import type { TrialOffer } from '@/lib/paywall/prices'

const NBSP = String.fromCharCode(0xa0)
/** « 27 décembre », « 3 jours » : jamais coupés en fin de ligne. */
const nb = (t: string) => t.replace(/ /g, NBSP)

const Step: FC<{
  icon: keyof typeof Ionicons.glyphMap
  title: string
  text: string
  strong?: boolean
  last?: boolean
}> = ({ icon, title, text, strong = false, last = false }) => (
  <View style={styles.row} accessible accessibilityLabel={`${title}. ${text}`}>
    <View style={styles.rail}>
      <View style={[styles.dot, strong && styles.dotStrong]}>
        <Ionicons name={icon} size={16} color={strong ? colors.surface : colors.rose} />
      </View>
      {!last ? <View style={styles.line} /> : null}
    </View>
    <View style={[styles.flex, !last && styles.gap]}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.text}>{text}</Text>
    </View>
  </View>
)

export const TrialTimeline: FC<{ trial: TrialOffer; canNotify: boolean }> = ({ trial, canNotify }) => (
  <OfferCard title="COMMENT MARCHE TON ESSAI">
    <Step icon="lock-open" strong title="Aujourd'hui" text="Premium commence, sans rien payer." />
    {canNotify && trial.reminder ? (
      <Step icon="notifications" title={`Le ${nb(trial.reminder)}`} text="On te rappelle que l'essai se termine." />
    ) : null}
    <Step
      icon="card"
      title={trial.firstPayment ? `Le ${nb(trial.firstPayment)}` : "À la fin de l'essai"}
      text={`Premier paiement : ${nb(trial.price)} pour un an. Rien à payer si tu annules au moins 24${NBSP}h avant, dans ton compte ${STORE_NAME}.`}
      last
    />
  </OfferCard>
)

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: 12 },
  rail: { alignItems: 'center' },
  dot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.roseSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotStrong: { backgroundColor: colors.rose },
  line: { flex: 1, width: 2, backgroundColor: colors.roseSoft, marginVertical: 2 },
  gap: { paddingBottom: 16 },
  title: { fontFamily: fontFamilies.semiBold, fontSize: 15.5, lineHeight: 21, color: colors.ink },
  text: { fontFamily: fontFamilies.regular, fontSize: 14, lineHeight: 19, color: colors.inkMuted, marginTop: 1 },
})
