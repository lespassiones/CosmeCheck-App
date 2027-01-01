/**
 * Le produit scanné, tel qu'il revient d'un écran à l'autre du parcours : sa
 * photo et son nom, ses étoiles, et sa liste d'ingrédients dans l'ordre.
 */
import { useEffect, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated'

import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { Star3D } from '@/components/analysis/Star3D'
import { STARS_BY_TONE, STAR_EMPTY_PALETTE, STAR_PALETTE_BY_TONE } from '@/lib/analysis/qualityStars'
import { EASE_OUT, RM, fade, softScaleIn } from '@/components/onboarding/flow/motion'
import { fitFont, fitSize, useFit } from '@/components/onboarding/flow/ui'
import type { ScannedProduct } from '@/lib/onboarding/draft'
import type { ReadIngredient } from '@/lib/onboarding/productLookup'
import { rank } from '@/lib/onboarding/promise'
import { colorKey, type QuickVerdict, type VerdictTone } from '@/lib/onboarding/verdict'

/** Photo d'un produit, sur un fond neutre ; un flacon dessiné quand elle manque. */
export const ProductPhoto: FC<{ uri: string | null; size: number; dim?: boolean }> = ({ uri, size, dim = false }) => (
  <View style={[styles.photo, { width: size, height: size, borderRadius: Math.round(size * 0.22) }, dim && styles.dim]}>
    {uri ? (
      <Image
        source={{ uri }}
        style={{ width: size * 0.88, height: size * 0.88 }}
        contentFit="contain"
        cachePolicy="memory-disk"
        transition={150}
      />
    ) : (
      <Ionicons name="flask-outline" size={Math.round(size * 0.4)} color={colors.inkLight} />
    )}
  </View>
)

/** Photo et nom sur une ligne, en haut d'un écran. */
export const ProductHead: FC<{ product: Pick<ScannedProduct, 'brand' | 'name' | 'imageUrl'> }> = ({ product }) => {
  const fit = useFit()
  const name = fitFont(16.5, fit)
  return (
    <View style={styles.head}>
      <ProductPhoto uri={product.imageUrl} size={fitSize(60, fit)} />
      <View style={styles.headTexts}>
        {product.brand ? (
          <Text style={[styles.brand, { fontSize: fitFont(13, fit) }]} numberOfLines={1}>
            {product.brand}
          </Text>
        ) : null}
        <Text style={[styles.name, { fontSize: name, lineHeight: Math.round(name * 1.26) }]} numberOfLines={2}>
          {product.name}
        </Text>
      </View>
    </View>
  )
}

/** Le mot porte la couleur de ses étoiles : une note, une seule couleur. */
const WORD_TONE: Record<QuickVerdict['starTone'], VerdictTone | null> = {
  'very-safe': 'vert',
  safe: 'vert',
  caution: 'jaune',
  warning: 'orange',
  danger: 'rouge',
  'high-risk': 'rouge',
  unknown: null,
}

/** Le mot se lit sur son fond clair : la version foncée de la couleur, pas celle des étoiles. */
const TONE: Record<VerdictTone, { fg: string; bg: string }> = {
  vert: { fg: colors.rating.vert.text, bg: colors.rating.vert.bg },
  jaune: { fg: colors.rating.jaune.text, bg: colors.rating.jaune.bg },
  orange: { fg: colors.rating.orange.text, bg: colors.rating.orange.bg },
  rouge: { fg: colors.rating.rouge.text, bg: colors.rating.rouge.bg },
}

/** « Qualité de la formule » : les étoiles se posent une à une, puis le mot. */
export const QualityStars: FC<{
  quality: Pick<QuickVerdict, 'starTone' | 'scoreLabel'>
  delay?: number
  size?: number
}> = ({ quality, delay = 0, size = 20 }) => {
  const fit = useFit()
  const { starTone, scoreLabel } = quality
  const tone = WORD_TONE[starTone]
  if (!scoreLabel || !tone) return null
  return (
    <View style={styles.starsRow} accessible accessibilityLabel={`Qualité de sa composition : ${scoreLabel}`}>
      <View style={styles.stars}>
        {[0, 1, 2, 3, 4].map((i) => (
          <Animated.View key={i} entering={softScaleIn(delay + i * 70, 0.7, 260)}>
            <Star3D
              gradientId={`onb-star-${i}`}
              size={fitSize(size, fit)}
              palette={i < STARS_BY_TONE[starTone] ? STAR_PALETTE_BY_TONE[starTone] : STAR_EMPTY_PALETTE}
            />
          </Animated.View>
        ))}
      </View>
      <Animated.View entering={fade(delay + 360, 300)} style={[styles.pill, { backgroundColor: TONE[tone].bg }]}>
        <Text style={[styles.pillText, { color: TONE[tone].fg, fontSize: fitFont(13.5, fit) }]}>{scoreLabel}</Text>
      </Animated.View>
    </View>
  )
}

/** En dessous de cet écart, deux numéros se marcheraient dessus : ils s'écrivent ensemble. */
const MARK_GAP = 0.09

/** Les places citées, regroupées quand elles se touchent : « 2e et 3e ». */
function markGroups(cited: readonly number[], total: number): { at: number; label: string }[] {
  const groups: number[][] = []
  for (const m of [...cited].sort((a, b) => a - b)) {
    const last = groups[groups.length - 1]
    if (last && (m - last[last.length - 1]) / total < MARK_GAP) last.push(m)
    else groups.push([m])
  }
  return groups.map((g) => ({ at: g.reduce((sum, m) => sum + m, 0) / g.length, label: g.map(rank).join(' et ') }))
}

/**
 * Sa liste, un trait par ingrédient, dans l'ordre de l'emballage : du plus présent
 * au moins présent. Les places que Perle vient de citer dépassent, avec leur
 * numéro : la phrase se vérifie d'un coup d'œil.
 */
export const InciStrip: FC<{
  list: readonly ReadIngredient[]
  marks?: readonly (number | null)[]
  delay?: number
}> = ({ list, marks = [], delay = 0 }) => {
  const fit = useFit()
  const total = list.length
  const grow = useSharedValue(0)
  useEffect(() => {
    grow.value = withDelay(delay, withTiming(1, { duration: 620, easing: EASE_OUT, reduceMotion: RM }))
  }, [grow, delay])
  const bar = useAnimatedStyle(() => ({ transform: [{ scaleX: grow.value }] }))
  if (total === 0) return null

  const cited = [...new Set(marks.filter((m): m is number => m !== null && m >= 1 && m <= total))]
  const low = fitSize(12, fit)
  const high = fitSize(20, fit)
  const small = fitFont(12.5, fit)
  return (
    <View accessible accessibilityLabel={`Sa liste : ${total} ingrédients, de ce qu'il y a le plus à ce qu'il y a le moins`}>
      <View style={{ height: Math.round(small * 1.5) }}>
        {markGroups(cited, total).map(({ at, label }) => (
          // Un vide de chaque côté du numéro : il tombe juste au-dessus de son trait.
          <Animated.View key={label} entering={fade(delay + 480, 260)} style={styles.markRow}>
            <View style={{ flex: at - 1 }} />
            <Text style={[styles.mark, { fontSize: small }]}>{label}</Text>
            <View style={{ flex: total - at }} />
          </Animated.View>
        ))}
      </View>
      <Animated.View style={[styles.strip, { height: high, gap: total > 34 ? 1 : 2 }, bar]}>
        {list.map((i) => {
          const tone = colorKey(i.rating)
          return (
            <View
              key={i.position}
              style={{
                flex: 1,
                height: cited.includes(i.position) ? high : low,
                borderRadius: 2.5,
                backgroundColor: tone ? colors.halfDonut[tone] : colors.halfDonut.empty,
              }}
            />
          )
        })}
      </Animated.View>
      <View style={[styles.stripEnds, { marginTop: fitSize(5, fit) }]}>
        <Text style={[styles.end, { fontSize: small }]}>Il y en a le plus</Text>
        <Text style={[styles.end, { fontSize: small }]}>Il y en a le moins</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  photo: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  dim: { opacity: 0.55 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  headTexts: { flex: 1, gap: 1 },
  brand: { fontFamily: fontFamilies.medium, color: colors.inkMuted },
  name: { fontFamily: fontFamilies.semiBold, color: colors.ink },
  // Petit écran et gros caractères : le mot passe sous les étoiles au lieu de sortir de la carte.
  starsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 4 },
  stars: { flexDirection: 'row', gap: 1 },
  pill: { borderRadius: 999, paddingHorizontal: 11, paddingVertical: 4 },
  pillText: { fontFamily: fontFamilies.bold },
  markRow: { ...StyleSheet.absoluteFillObject, flexDirection: 'row' },
  mark: { fontFamily: fontFamilies.bold, color: colors.ink },
  strip: { flexDirection: 'row', alignItems: 'flex-end', transformOrigin: 'left' },
  stripEnds: { flexDirection: 'row', justifyContent: 'space-between' },
  end: { fontFamily: fontFamilies.regular, color: colors.inkMuted },
})
