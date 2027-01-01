/**
 * Les pépites du jour : de bons produits choisis d'après son profil, renouvelés chaque jour.
 * En carrousel, comme dans l'appli d'avant (Brian, 01/01/2027) : on glisse du doigt, une carte
 * s'arrête au bord de la page, et un bout de la suivante dit qu'il y en a d'autres. Rien ne
 * bouge tout seul. Une seule pépite : sa ligne, sur toute la largeur.
 *
 * À sa place d'avant, entre la promesse et le questionnaire. `on` est le réglage du
 * serveur qui l'allume (`flag_weekly_picks`) : éteint, elle n'existe pas.
 */
import { useState, type FC } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'

import { FilledPhoto } from '@/components/design/FilledPhoto'
import { ProductLine } from '@/components/design/ProductLine'
import { QuietButton } from '@/components/design/QuietButton'
import { SectionHead } from '@/components/design/SectionHead'
import { WhiteCard } from '@/components/design/WhiteCard'
import { HistoryStars, starsLabel } from '@/components/history/HistoryStars'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { cardEdge } from '@/constants/shadows'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { useLaunchAlternative } from '@/hooks/useLaunchAlternative'
import { useWeeklyPicks } from '@/hooks/useWeeklyPicks'
import type { AlternativeProduct } from '@/lib/analysis/alternativesFilter'
import { applyColorCap } from '@/lib/analysis/scoreCap'
import { phCapture } from '@/lib/analytics/posthog'
import { isNoPhoto } from '@/lib/catalog/photo'
import { carouselCard } from '@/lib/design/carousel'

/** La marge de la page, que le carrousel traverse pour aller d'un bord à l'autre. */
const EDGE = spacing.base
const GAP = spacing.md
/** Les proportions de la photo d'avant (150 sur 120), sans dévorer l'écran quand la carte est large. */
const PHOTO = 0.8
const PHOTO_MAX = 170

const ratingOf = (p: AlternativeProduct): number | null =>
  p.score === null ? null : applyColorCap(p.score, p.countOrange, p.countRouge)

const Card: FC<{
  product: AlternativeProduct
  width: number
  /** « 2 sur 6 », pour un lecteur d'écran. */
  place: string
  busy: boolean
  disabled: boolean
  onPress: () => void
}> = ({ product: p, width, place, busy, disabled, onPress }) => {
  const rating = ratingOf(p)
  const name = p.name ?? 'Produit'
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.card, { width }]}
      accessibilityRole="button"
      accessibilityLabel={[p.brand, name, starsLabel(rating), place].filter(Boolean).join(', ')}
      accessibilityState={{ busy, disabled }}
    >
      <View style={[styles.photo, { height: photoHeight(width) }]}>
        {p.imageUrl && !isNoPhoto(p.imageUrl) ? <FilledPhoto uri={p.imageUrl} /> : <Ionicons name="flask-outline" size={28} color={colors.inkLight} />}
        {busy ? (
          <View style={styles.busy}>
            <ActivityIndicator size="small" color={colors.rose} />
          </View>
        ) : null}
      </View>
      <View style={styles.texts}>
        {p.brand ? <Text style={styles.brand} numberOfLines={1}>{p.brand}</Text> : null}
        <Text style={styles.name} numberOfLines={2}>{name}</Text>
        <HistoryStars score={rating} style={styles.stars} />
      </View>
    </Pressable>
  )
}

const photoHeight = (width: number): number => Math.min(PHOTO_MAX, Math.round(width * PHOTO))

/** La place d'une carte pendant la recherche, à la même hauteur : rien ne saute à l'arrivée. */
const Waiting: FC<{ width: number }> = ({ width }) => (
  <View style={[styles.card, { width }]}>
    <View style={[styles.photo, styles.empty, { height: photoHeight(width) }]} />
    <View style={styles.texts}>
      <Text style={styles.brand}> </Text>
      <Text style={styles.name}>{' \n '}</Text>
      <View style={[styles.stars, styles.noStars]} />
    </View>
  </View>
)

export const Nugget: FC<{ on: boolean }> = ({ on }) => {
  const { picks, isLoading, isEmptyProfile } = useWeeklyPicks(on)
  const { analyze, isAnalyzing } = useLaunchAlternative()
  const { width: screen, fontScale } = useWindowDimensions()
  const [opening, setOpening] = useState<string | null>(null)
  if (!on || (!isEmptyProfile && !isLoading && picks.length === 0)) return null

  const open = async (product: AlternativeProduct, position: number) => {
    phCapture('nugget_tapped', { position })
    setOpening(product.ean)
    await analyze(product)
    setOpening(null)
  }
  const disabled = isAnalyzing || opening !== null
  const only = picks.length === 1 ? picks[0] : null
  const width = carouselCard({ screen, fontScale, count: isLoading ? 6 : picks.length, edge: EDGE, gap: GAP })
  return (
    <View style={styles.section}>
      <SectionHead title={only ? 'La pépite du jour' : 'Les pépites du jour'} />
      {isEmptyProfile ? (
        <WhiteCard padding={spacing.base}>
          <Text style={styles.text}>De bons produits chaque jour, choisis d&apos;après ton profil.</Text>
          <QuietButton label="Compléter mon profil" onPress={() => router.push(ROUTES.PROFILE.INDEX)} style={styles.more} />
        </WhiteCard>
      ) : isLoading ? (
        <View style={[styles.bleed, styles.row, styles.clip]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {[0, 1, 2].map((i) => <Waiting key={i} width={width} />)}
        </View>
      ) : only ? (
        <WhiteCard padding={0}>
          <ProductLine
            brand={only.brand}
            name={only.name ?? 'Produit'}
            imageUrl={only.imageUrl}
            rating={ratingOf(only)}
            busy={opening === only.ean}
            disabled={disabled}
            onPress={() => void open(only, 1)}
          />
        </WhiteCard>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={width + GAP}
          snapToAlignment="start"
          decelerationRate="fast"
          disableIntervalMomentum
          style={styles.bleed}
          contentContainerStyle={styles.row}
        >
          {picks.map((p, i) => (
            <Card
              key={p.ean}
              product={p}
              width={width}
              place={`${i + 1} sur ${picks.length}`}
              busy={opening === p.ean}
              disabled={disabled}
              onPress={() => void open(p, i + 1)}
            />
          ))}
        </ScrollView>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  // Le titre porte déjà 12 points d'air au-dessus de lui (sa zone de 44).
  section: { marginTop: spacing.lg },
  text: { ...typography.small, color: colors.ink },
  more: { marginTop: spacing.base },

  bleed: { marginHorizontal: -EDGE },
  row: { flexDirection: 'row', gap: GAP, paddingHorizontal: EDGE },
  clip: { overflow: 'hidden' },

  card: { backgroundColor: colors.surface, borderRadius: radius.card, overflow: 'hidden', ...cardEdge },
  photo: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: colors.surface },
  empty: { backgroundColor: colors.gray50 },
  busy: { position: 'absolute', padding: spacing.sm, borderRadius: radius.full, backgroundColor: colors.surface },
  texts: { flexGrow: 1, padding: spacing.md },
  brand: { ...typography.xsMedium, lineHeight: 17, color: colors.inkMuted },
  name: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.ink, marginBottom: spacing.sm },
  // En bas de la carte : alignées d'une carte à l'autre, même sous un nom d'une ligne.
  stars: { marginTop: 'auto' },
  noStars: { height: 14 },
})
