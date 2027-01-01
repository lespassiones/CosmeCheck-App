/**
 * Une rangée de « Tes remplacements » : à gauche le sien, une flèche, à droite ce qu'on met
 * à la place. Les deux côtés ont les mêmes repères, à la même hauteur : photo, nom, étoiles,
 * bande, score. La comparaison se lit sans un mot.
 *
 * Fermé : la photo et le nom sont floutés, et le nom n'est nulle part, pas même pour un
 * lecteur d'écran. Son score et ses étoiles, eux, sont les vrais.
 */
import type { FC, ReactNode } from 'react'
import { ActivityIndicator, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import Svg, { Path } from 'react-native-svg'

import { NoteStars } from '@/components/analysis/NoteStars'
import { Band } from '@/components/design/Band'
import { WhiteCard } from '@/components/design/WhiteCard'
import { starsLabel } from '@/components/history/HistoryStars'
import { ClosedName, ClosedPhoto } from '@/components/offer/BetterRow'
import { scoreColor } from '@/components/offer/ProductTile'
import { ProductPhoto } from '@/components/onboarding/flow/product'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies } from '@/constants/typography'
import type { SwapPlace } from '@/hooks/useSwapIntoRoutine'
import type { SwapLine } from '@/hooks/useSwapList'
import type { BandTone } from '@/lib/analysis/band'
import { shortFormat } from '@/lib/catalog/nextShelf'
import { noteOf } from '@/lib/offer/betterRow'
import type { SwapRow as Row } from '@/lib/offer/swapList'
import { BETTER, SWAPS, WHAT, formatLine, scoreText } from '@/lib/offer/words'

const PHOTO = 84
const NAME_LINE = 18
const BRAND_LINE = 16
/** La place de la flèche, entre les deux colonnes : les titres de l'écran la gardent aussi. */
export const ARROW_ROOM = 24

/** Verte : on gagne au change. Tracée ici : plus épaisse que celle des icônes. */
const Arrow: FC = () => (
  <Svg width={30} height={24} viewBox="0 0 30 24" fill="none">
    <Path
      d="M3 12h23M17 3l9 9-9 9"
      stroke={colors.rating.vert.DEFAULT}
      strokeWidth={4}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
)

/** Étoiles, bande et score : la même suite des deux côtés. `null` : pas de note, pas de liste lue, pas vérifié. */
const Marks: FC<{ note: number | null; band: readonly BandTone[] | null; score: number | null; personal: boolean }> = ({
  note,
  band,
  score,
  personal,
}) => (
  <>
    <View style={styles.stars}>{note === null ? null : <NoteStars note={note} size={15} />}</View>
    <View style={styles.band}>{band ? <Band band={band} height={8} silent /> : null}</View>
    {score === null ? (
      <Text style={[styles.score, styles.unchecked]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {SWAPS.unchecked}
      </Text>
    ) : (
      <Text style={[styles.score, { color: scoreColor(score) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {scoreText(score, personal)}
      </Text>
    )}
  </>
)

const Name: FC<{ brand: string | null; name: string; height: number; lines: number }> = ({ brand, name, height, lines }) => (
  <View style={[styles.names, { height }]}>
    {brand ? <Text style={styles.brand} numberOfLines={1}>{brand}</Text> : null}
    <Text style={styles.name} numberOfLines={lines}>{name}</Text>
  </View>
)

const Side: FC<{ label: string; onPress?: () => void; children: ReactNode }> = ({ label, onPress, children }) =>
  onPress ? (
    <Pressable style={styles.side} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      {children}
    </Pressable>
  ) : (
    <View style={styles.side} accessible accessibilityLabel={label}>
      {children}
    </View>
  )

/** Le remplaçant dans sa routine, à la place de l'ancien : un toucher, et un autre pour revenir. */
const InRoutine: FC<{ place: SwapPlace; onPut: () => void; onUndo: () => void }> = ({ place, onPut, onUndo }) =>
  place.state === 'in' ? (
    <View style={styles.place}>
      <Ionicons name="checkmark-circle" size={18} color={colors.rating.vert.DEFAULT} />
      <Text style={styles.whyText}>{SWAPS.routine.in}</Text>
      {place.undo ? (
        <Pressable onPress={onUndo} hitSlop={12} accessibilityRole="button" style={styles.undo}>
          <Text style={styles.placeText}>{SWAPS.routine.undo}</Text>
        </Pressable>
      ) : null}
    </View>
  ) : (
    <Pressable
      onPress={onPut}
      disabled={place.state === 'busy'}
      accessibilityRole="button"
      accessibilityState={{ busy: place.state === 'busy' }}
      style={[styles.place, styles.put]}
    >
      {place.state === 'busy' ? (
        <ActivityIndicator size="small" color={colors.roseDeep} />
      ) : (
        <Text style={styles.placeText}>{SWAPS.routine.put}</Text>
      )}
    </Pressable>
  )

const said = (...parts: (string | null)[]): string => parts.filter(Boolean).join(', ')
const starsSaid = (note: number | null): string | null => (note === null ? null : starsLabel(note))

export const SwapRow: FC<{
  row: Row<SwapLine>
  /** Une des trois traces floues. */
  index: number
  personal: boolean
  why: string
  onMine: () => void
  onBest: () => void
  onClosed: () => void
  onRetry: () => void
  /** Le mettre dans sa routine. `null` : rien à proposer. */
  place: SwapPlace | null
  onPut: () => void
  onUndo: () => void
}> = ({ row, index, personal, why, onMine, onBest, onClosed, onRetry, place, onPut, onUndo }) => {
  const { fontScale } = useWindowDimensions()
  const { ask, best, state } = row
  const { product, mine } = ask
  // La même hauteur des deux côtés, même en gros caractères : les repères restent face à face.
  // En très gros, deux lignes ne tiennent plus que trois mots : une troisième.
  const lines = fontScale > 1.25 ? 3 : 2
  // Pas vérifié pour elle : ses étoiles, et pas de « % ».
  const myScore = personal && !ask.checked ? null : product.score
  const nameHeight = Math.ceil((BRAND_LINE + NAME_LINE * lines) * Math.max(1, fontScale)) + 2

  const ease = best ? (best.instead ? shortFormat(best.instead) : best.less ? SWAPS.simpler : null) : null
  /** Ce que c'est, quand ce n'est pas le même objet. Le sien garde la même place, vide : les repères restent face à face. */
  const format = (text: string | null) =>
    ease ? (
      <Text style={styles.format} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
        {text ?? '\u00a0'}
      </Text>
    ) : null

  const right = () => {
    if (best && state === 'open') {
      return (
        <Side label={said(best.brand, best.name, formatLine(best), starsSaid(noteOf(best)), scoreText(best.score, personal), why)} onPress={onBest}>
          <ProductPhoto uri={best.imageUrl} size={PHOTO} />
          <Name brand={best.brand} name={best.name} height={nameHeight} lines={lines} />
          {format(ease)}
          <Marks note={noteOf(best)} band={best.band ?? null} score={best.score} personal={personal} />
        </Side>
      )
    }
    if (best && state === 'closed') {
      return (
        <Side label={SWAPS.closed(said(best.instead ?? null, starsSaid(noteOf(best)), scoreText(best.score, personal)))} onPress={onClosed}>
          <ClosedPhoto imageUrl={best.imageUrl} style={styles.closedPhoto} />
          <View style={{ height: nameHeight, justifyContent: 'center' }}>
            <ClosedName name={index} />
          </View>
          {format(ease)}
          <Marks note={noteOf(best)} band={best.band ?? null} score={best.score} personal={personal} />
        </Side>
      )
    }
    if (state === 'waiting') {
      return (
        <Side label={SWAPS.searching}>
          <View style={styles.waitingPhoto} />
          <View style={{ alignSelf: 'stretch', alignItems: 'center', height: nameHeight, gap: 8, paddingTop: 4 }}>
            <View style={[styles.waitingLine, styles.long]} />
            <View style={styles.waitingLine} />
          </View>
        </Side>
      )
    }
    // On ne sait pas ce que c'est : sa fiche pose la question.
    if (ask.last?.word === 'what' && state !== 'unread' && state !== 'same') {
      return (
        <View style={[styles.side, styles.nothing]}>
          <Pressable onPress={onMine} accessibilityRole="button" style={styles.what}>
            <Text style={styles.retryText}>{WHAT.title}</Text>
          </Pressable>
        </View>
      )
    }
    return (
      <View style={[styles.side, styles.nothing]}>
        <Text style={styles.nothingText}>
          {state === 'unread' ? SWAPS.unread : state === 'same' ? SWAPS.same : (ask.last?.text ?? SWAPS.unreadable)}
        </Text>
        {state === 'unread' ? (
          <Pressable onPress={onRetry} hitSlop={10} accessibilityRole="button" style={styles.retry}>
            <Text style={styles.retryText}>{BETTER.retry}</Text>
          </Pressable>
        ) : null}
      </View>
    )
  }

  return (
    <WhiteCard padding={spacing.md}>
      <View style={styles.row}>
        <Side label={said(product.brand, product.name, starsSaid(mine.note), myScore === null ? SWAPS.unchecked : scoreText(myScore, personal))} onPress={onMine}>
          <ProductPhoto uri={product.imageUrl} size={PHOTO} />
          <Name brand={product.brand} name={product.name} height={nameHeight} lines={lines} />
          {format(null)}
          <Marks note={mine.note} band={mine.band} score={myScore} personal={personal} />
        </Side>
        <View style={styles.gap} />
        {right()}
        {best ? (
          <View style={styles.arrow} pointerEvents="none">
            <Arrow />
          </View>
        ) : null}
      </View>
      {state === 'open' ? (
        <View style={styles.why} accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Ionicons name="checkmark-circle" size={18} color={colors.rating.vert.DEFAULT} />
          <Text style={styles.whyText}>{why}</Text>
        </View>
      ) : null}
      {place ? <InRoutine place={place} onPut={onPut} onUndo={onUndo} /> : null}
    </WhiteCard>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'stretch' },
  side: { flex: 1, minWidth: 0, gap: 6, alignItems: 'center' },
  gap: { width: ARROW_ROOM },
  // Les photos sont au milieu de leur colonne : le milieu de la rangée est à égale distance des deux.
  arrow: { position: 'absolute', top: 0, left: 0, right: 0, height: PHOTO, alignItems: 'center', justifyContent: 'center' },
  brand: { fontFamily: fontFamilies.medium, fontSize: 12, lineHeight: BRAND_LINE, color: colors.inkMuted, textAlign: 'center' },
  name: { fontFamily: fontFamilies.semiBold, fontSize: 14, lineHeight: NAME_LINE, color: colors.ink, textAlign: 'center' },
  names: { alignSelf: 'stretch', paddingHorizontal: 2 },
  unchecked: { fontSize: 15, color: colors.inkMuted, letterSpacing: 0 },
  place: { minHeight: 44, marginTop: spacing.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  put: { borderRadius: 22, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md },
  placeText: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.roseDeep, textAlign: 'center' },
  undo: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },
  stars: { height: 16, justifyContent: 'center' },
  band: { height: 8, alignSelf: 'stretch' },
  score: { fontFamily: fontFamilies.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.4, textAlign: 'center' },
  closedPhoto: { alignSelf: 'center', width: PHOTO, height: PHOTO, borderRadius: Math.round(PHOTO * 0.22) },
  waitingPhoto: { width: PHOTO, height: PHOTO, borderRadius: Math.round(PHOTO * 0.22), backgroundColor: colors.gray100 },
  waitingLine: { width: '55%', height: 10, borderRadius: 5, backgroundColor: colors.gray100 },
  long: { width: '85%' },
  nothing: { justifyContent: 'center' },
  nothingText: { fontFamily: fontFamilies.regular, fontSize: 14, lineHeight: 19, color: colors.inkMuted, textAlign: 'center' },
  what: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 22, borderWidth: 1, borderColor: colors.border },
  format: { alignSelf: 'stretch', fontFamily: fontFamilies.medium, fontSize: 12, lineHeight: 16, color: colors.ink, textAlign: 'center' },
  retry: { paddingVertical: 6 },
  retryText: { fontFamily: fontFamilies.semiBold, fontSize: 14, lineHeight: 19, color: colors.roseDeep, textAlign: 'center' },
  why: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    justifyContent: 'center',
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderMuted,
  },
  whyText: { flexShrink: 1, fontFamily: fontFamilies.semiBold, fontSize: 14, lineHeight: 19, color: colors.ink },
})
