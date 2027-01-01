/**
 * Les deux formules, dans le pied de l'offre (modèle validé par Brian le
 * 10/11/2026) : l'annuel en haut, présélectionné, le mensuel dessous, « Sans
 * engagement ». Prix, économie et essai viennent du magasin, jamais écrits.
 *
 * Le montant prélevé reste le plus lisible (Apple 3.1.2). Avec un essai
 * (24/12/2026), le badge dit la durée gratuite et la droite montre le prix ANNUEL
 * en grand, sans prix par jour.
 */
import type { FC } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { PressableScale } from '@/components/design/motion'
import { ROSE_ON_NIGHT } from '@/components/offer/theme'
import type { usePaywallCheckout } from '@/hooks/usePaywallCheckout'
import type { TrialOffer } from '@/lib/paywall/prices'

const PRIX_INCONNU = '…'
/** Espace insécable : « 50 % » ne se coupe jamais. */
const NBSP = String.fromCharCode(0xa0)
const nb = (t: string) => t.replace(/ /g, NBSP)

/** Coche ronde : pleine quand la formule est choisie, grise sinon. */
const PlanCheck: FC<{ selected: boolean }> = ({ selected }) => (
  <View style={[styles.check, selected && styles.checkOn]}>
    <Ionicons name="checkmark" size={18} color={selected ? colors.surface : 'rgba(255,255,255,0.45)'} />
  </View>
)

/** Le pourcentage d'économie manque : ni badge, ni comparaison. */
const AnnualCard: FC<{
  selected: boolean
  onPress: () => void
  savePercent: number | null
  billed: string
  perDay: string | null
  trial: TrialOffer | null
  loading: boolean
  compact: boolean
}> = ({ selected, onPress, savePercent, billed, perDay, trial, loading, compact }) => {
  const saving = savePercent ? `Économise ${savePercent}${NBSP}%` : null
  const badge = trial ? nb(trial.free) : saving
  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.985}
      haptic="selection"
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={(trial
        ? ['Annuel', trial.then, saving]
        : ['Annuel', saving, `${billed} facturés par an`, perDay ? `soit ${perDay} par jour` : null]
      )
        .filter(Boolean)
        .join(', ')}
      style={[styles.plan, compact && styles.planCompact, selected && styles.planOn]}
    >
      <View style={styles.flex}>
        {badge && !compact ? (
          <View style={styles.save}>
            <Text style={styles.saveText}>{badge}</Text>
          </View>
        ) : null}
        {compact ? (
          <View style={styles.titleRow}>
            <Text style={styles.title}>Annuel</Text>
            {savePercent && !trial ? (
              <View style={[styles.save, styles.saveInline]}>
                <Text style={styles.saveText}>{`-${savePercent}${NBSP}%`}</Text>
              </View>
            ) : null}
          </View>
        ) : (
          <Text style={styles.title}>Annuel</Text>
        )}
        {loading ? (
          <ActivityIndicator color={colors.rose} style={styles.loading} />
        ) : trial && compact ? (
          // Pas de badge à côté du titre : il passait sous le prix sur un iPhone SE.
          <Text style={[styles.sub, styles.subTrial]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {nb([trial.free, savePercent ? `-${savePercent} %` : null].filter(Boolean).join(' · '))}
          </Text>
        ) : trial ? (
          saving ? <Text style={styles.sub}>{saving}</Text> : null
        ) : (
          <Text style={styles.billed}>{`${billed} facturés par an`}</Text>
        )}
        {badge && !trial && !compact ? <Text style={styles.compare}>comparé à 12 paiements mensuels</Text> : null}
      </View>
      {!loading ? (
        <View style={styles.side}>
          <Text
            style={trial ? styles.sidePrice : styles.sidePriceSoft}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
          >
            {trial ? billed : (perDay ?? billed)}
          </Text>
          <Text style={styles.sideUnit}>{!trial && perDay ? 'par jour' : 'par an'}</Text>
        </View>
      ) : null}
      <PlanCheck selected={selected} />
    </PressableScale>
  )
}

const MonthlyCard: FC<{
  selected: boolean
  onPress: () => void
  price: string
  loading: boolean
  compact: boolean
}> = ({ selected, onPress, price, loading, compact }) => (
  <PressableScale
    onPress={onPress}
    scaleTo={0.985}
    haptic="selection"
    accessibilityRole="radio"
    accessibilityState={{ checked: selected }}
    accessibilityLabel={`Mensuel, sans engagement, ${price} par mois`}
    style={[styles.plan, compact && styles.planCompact, selected && styles.planOn]}
  >
    <View style={styles.flex}>
      <Text style={styles.title}>Mensuel</Text>
      <Text style={styles.sub}>Sans engagement</Text>
    </View>
    {loading ? (
      <ActivityIndicator color={colors.rose} />
    ) : (
      <View style={styles.side}>
        <Text style={styles.sidePrice} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {price}
        </Text>
        <Text style={styles.sideUnit}>par mois</Text>
      </View>
    )}
    <PlanCheck selected={selected} />
  </PressableScale>
)

export const OfferPlans: FC<{ checkout: ReturnType<typeof usePaywallCheckout>; compact: boolean }> = ({
  checkout,
  compact,
}) => {
  const { selected, setSelected, labels, isLoadingPrices, yearly, monthly } = checkout
  return (
    <View style={[styles.plans, compact && styles.plansCompact]} accessibilityRole="radiogroup">
      <AnnualCard
        selected={selected === 'yearly'}
        onPress={() => setSelected('yearly')}
        savePercent={labels.savePercent}
        billed={labels.yearlyPrice ?? PRIX_INCONNU}
        perDay={labels.yearlyPerDay}
        trial={labels.yearlyTrial}
        loading={isLoadingPrices && !yearly}
        compact={compact}
      />
      <MonthlyCard
        selected={selected === 'monthly'}
        onPress={() => setSelected('monthly')}
        price={labels.monthlyPrice ?? PRIX_INCONNU}
        loading={isLoadingPrices && !monthly}
        compact={compact}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  plans: { gap: 10 },
  plansCompact: { gap: 8 },
  plan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  planCompact: { paddingVertical: 6 },
  planOn: { borderColor: colors.rose, backgroundColor: 'rgba(244,63,94,0.10)' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: fontFamilies.bold, fontSize: 19, color: colors.surface },
  sub: { fontFamily: fontFamilies.regular, fontSize: 14, color: 'rgba(255,255,255,0.7)', marginTop: 2 },
  subTrial: { fontFamily: fontFamilies.bold, color: ROSE_ON_NIGHT },
  loading: { alignSelf: 'flex-start', marginTop: 6 },
  save: {
    alignSelf: 'flex-start',
    backgroundColor: colors.rose,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    marginBottom: 6,
  },
  saveInline: { alignSelf: 'center', marginBottom: 0, paddingHorizontal: 8, paddingVertical: 2 },
  saveText: { fontFamily: fontFamilies.bold, fontSize: 13, color: colors.surface },
  // Montant prélevé : le plus lisible des prix de la carte (Apple 3.1.2).
  billed: { fontFamily: fontFamilies.bold, fontSize: 16, lineHeight: 21, color: colors.surface, marginTop: 4 },
  compare: { fontFamily: fontFamilies.regular, fontSize: 12.5, color: 'rgba(255,255,255,0.6)', marginTop: 4 },
  side: { alignItems: 'flex-end', maxWidth: 110 },
  sidePriceSoft: { fontFamily: fontFamilies.semiBold, fontSize: 20, color: 'rgba(255,255,255,0.72)' },
  sidePrice: { fontFamily: fontFamilies.bold, fontSize: 24, color: colors.surface },
  sideUnit: { fontFamily: fontFamilies.regular, fontSize: 14, color: 'rgba(255,255,255,0.7)', marginTop: 1 },
  check: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.rose },
})
