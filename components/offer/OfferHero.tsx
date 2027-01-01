/**
 * Le haut de l'offre : ce qu'elle voulait, sa phrase, ses produits et la date.
 * Tout ce qui décide tient ici, au-dessus des formules, sans défiler.
 */
import type { FC } from 'react'
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { Image } from 'expo-image'
import Animated from 'react-native-reanimated'

import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { ClosedTile, ProductTile, type TileGround } from '@/components/offer/ProductTile'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { PAYWALL_NIGHT, ROSE_ON_NIGHT, SOFT_ON_NIGHT } from '@/components/offer/theme'
import { fade, fadeUp } from '@/components/onboarding/flow/motion'
import { FLOW_MAX_WIDTH } from '@/components/onboarding/flow/ui'
import type { CheckedProduct } from '@/lib/offer/bilan'
import { MAX_SLOTS, type OfferSlots, type OfferView } from '@/lib/offer/view'
import { unbroken } from '@/lib/utils/unbroken'

const PERLE = require('../../assets/images/onboarding/perle.webp')

const GUTTER = 24
const GAP = 7
/** Sur une carte, deux ou trois produits prennent leur taille pleine au lieu de laisser la place de six. */
const FEW = 4
/** Les cases se posent une à une, après le titre et sa phrase. */
const SLOTS_AT = 420
const SLOT_STEP = 70

/** Le morceau mis en avant, à sa place dans la phrase. */
const cut = (text: string, strong: string): [string, string, string] => {
  const at = text.indexOf(strong)
  return at < 0 ? [text, '', ''] : [text.slice(0, at), strong, text.slice(at + strong.length)]
}

/**
 * Ses produits vérifiés, leur score, et une case « ? » par produit qui reste. `inset` :
 * la marge de chaque côté. `onOpen` : un produit se touche et ouvre sa fiche.
 */
export const Slots: FC<{
  slots: OfferSlots
  on?: TileGround
  inset?: number
  onOpen?: (product: CheckedProduct) => void
}> = ({ slots, on = 'night', inset = GUTTER, onOpen }) => {
  const { width } = useWindowDimensions()
  const left = slots.closed + slots.more
  const room = Math.min(width, FLOW_MAX_WIDTH) - inset * 2
  const across = on === 'white' ? Math.max(FEW, slots.checked.length + slots.closed + (slots.more > 0 ? 1 : 0)) : MAX_SLOTS
  const size = Math.min(60, Math.floor((room - GAP * (across - 1)) / across))
  const said = [
    ...slots.checked.map((p) => `${p.name}, ${p.score} sur 100`),
    ...(left > 0 ? [`${left} ${left > 1 ? 'autres' : 'autre'}`] : []),
  ].join('. ')
  const tiles = [
    ...slots.checked.map((p) => {
      const tile = <ProductTile key={p.key} imageUrl={p.imageUrl} score={p.score} size={size} on={on} />
      // Vérifié pendant le parcours seulement : il n'a pas encore de fiche à rouvrir.
      if (!onOpen || !p.analysisId) return tile
      return (
        <Pressable
          key={p.key}
          onPress={() => onOpen(p)}
          hitSlop={{ top: 4, bottom: 10, left: 3, right: 3 }}
          accessibilityRole="button"
          accessibilityLabel={`${p.name}, ${p.score} sur 100 pour toi`}
        >
          {tile}
        </Pressable>
      )
    }),
    ...Array.from({ length: slots.closed }, (_, i) => (
      <ClosedTile key={`reste-${i}`} size={size} best={i === 0 ? slots.best : null} on={on} />
    )),
    ...(slots.more > 0 ? [<ClosedTile key="plus" size={size} text={`+${slots.more}`} on={on} />] : []),
  ]
  const chips = slots.checked.length > 0 || slots.best !== null
  return (
    <View style={[styles.slots, chips && styles.slotsChips]} accessible={!onOpen} accessibilityLabel={onOpen ? undefined : said}>
      {tiles.map((tile, i) => (
        <Animated.View key={tile.key} entering={fadeUp(SLOTS_AT + i * SLOT_STEP, 10, 360)}>
          {tile}
        </Animated.View>
      ))}
    </View>
  )
}

export const OfferHero: FC<{ view: OfferView; tight: boolean }> = ({ view, tight }) => {
  const { title, story, slots, finish } = view
  const [before, strong, after] = cut(unbroken(title.text), unbroken(title.strong))
  const [start, end] = story ? cut(story.text, story.strong) : ['', '']
  return (
    <View style={[styles.hero, tight && styles.heroTight]}>
      <View style={styles.column}>
        <Animated.View entering={fadeUp(0)} style={styles.head}>
          <Image source={PERLE} style={tight ? styles.perleTight : styles.perle} contentFit="contain" />
          <View style={styles.flex}>
            <Text style={[styles.title, tight && styles.titleTight]} accessibilityRole="header">
              {before}
              <Text style={styles.strong}>{strong}</Text>
              {after}
            </Text>
            {title.sub ? <Text style={[styles.sub, tight && styles.subTight]}>{title.sub}</Text> : null}
          </View>
        </Animated.View>

        {story ? (
          <Animated.View entering={fadeUp(160)} style={[styles.story, tight && styles.storyTight]}>
            <View style={styles.pointer} />
            <Text style={[styles.storyText, tight && styles.storyTextTight]}>
              {start}
              <Text style={styles.storyStrong}>{end}</Text>
            </Text>
          </Animated.View>
        ) : null}

        {slots ? <Slots slots={slots} /> : null}

        {finish ? (
          <Animated.View entering={fade(SLOTS_AT + MAX_SLOTS * SLOT_STEP, 400)}>
            <Text style={[styles.finish, tight && styles.finishTight]}>
              {`${finish.free} `}
              <Text style={styles.finishStrong}>{finish.premium}</Text>
            </Text>
          </Animated.View>
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  column: { width: '100%', maxWidth: FLOW_MAX_WIDTH, alignSelf: 'center' },
  hero: {
    backgroundColor: PAYWALL_NIGHT,
    paddingHorizontal: GUTTER,
    paddingBottom: 20,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    overflow: 'hidden',
  },
  heroTight: { paddingBottom: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 4 },
  perle: { width: 70, height: 81 },
  perleTight: { width: 54, height: 62 },
  title: { fontFamily: fontFamilies.bold, fontSize: 25, lineHeight: 31, letterSpacing: -0.5, color: colors.surface },
  titleTight: { fontSize: 21.5, lineHeight: 27 },
  strong: { color: ROSE_ON_NIGHT, fontFamily: fontFamilies.bold },
  sub: {
    fontFamily: fontFamilies.regular,
    fontSize: 15.5,
    lineHeight: 21,
    color: SOFT_ON_NIGHT,
    marginTop: 4,
  },
  subTight: { fontSize: 14, lineHeight: 19, marginTop: 2 },
  // Perle le dit : la bulle la montre, comme dans le parcours.
  story: { backgroundColor: colors.surface, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 13, marginTop: 16 },
  storyTight: { paddingHorizontal: 14, paddingVertical: 10, marginTop: 13 },
  pointer: {
    position: 'absolute',
    top: -6,
    left: 28,
    width: 14,
    height: 14,
    borderRadius: 3,
    backgroundColor: colors.surface,
    transform: [{ rotate: '45deg' }],
  },
  storyText: { fontFamily: fontFamilies.regular, fontSize: 15.5, lineHeight: 22, color: colors.ink },
  storyTextTight: { fontSize: 14, lineHeight: 19.5 },
  storyStrong: { fontFamily: fontFamilies.bold },
  slots: { flexDirection: 'row', justifyContent: 'center', gap: GAP, marginTop: 18 },
  // Place pour le score, posé à cheval sur le bord des cases.
  slotsChips: { marginBottom: 9 },
  finish: {
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 21,
    color: SOFT_ON_NIGHT,
    textAlign: 'center',
    marginTop: 12,
  },
  finishTight: { fontSize: 14, lineHeight: 19, marginTop: 9 },
  finishStrong: { fontFamily: fontFamilies.bold, color: colors.surface },
})
