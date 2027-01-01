/**
 * Par quoi remplacer ce produit de sa routine : une seule alternative, la meilleure, ce
 * qu'elle coche, et ce qu'elle changerait dans la note de sa routine.
 *
 * Fermée : photo et nom floutés, étoiles et score nets. Le nom n'arrive pas jusqu'ici
 * (`lib/routine/itemSwap.ts`), un lecteur d'écran ne peut donc pas le dire.
 */
import type { FC, ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { NoteStars } from '@/components/analysis/NoteStars'
import { QuietButton } from '@/components/design/QuietButton'
import { WhiteCard } from '@/components/design/WhiteCard'
import { starsLabel } from '@/components/history/HistoryStars'
import { ClosedName, ClosedPhoto } from '@/components/offer/BetterRow'
import { KeepCard } from '@/components/offer/ReplacementsCard'
import { scoreColor } from '@/components/offer/ProductTile'
import { ProductPhoto } from '@/components/onboarding/flow/product'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import type { ProductForMe } from '@/hooks/useProductForMe'
import { BETTER, ROUTINE_ITEM, betterLabel, scoreText } from '@/lib/offer/words'
import type { BetterProduct } from '@/lib/onboarding/alternative'
import type { ItemSwap, SwapFace } from '@/lib/routine/itemSwap'
import { noteText } from '@/lib/routine/note'

/** Le flou de `ClosedPhoto` est réglé pour cette taille : plus grande, la marque se lirait. */
const PHOTO = 88

const Ticks: FC<{ ticks: readonly string[] }> = ({ ticks }) => (
  <View style={styles.ticks}>
    {ticks.map((tick) => (
      <View key={tick} style={styles.tick}>
        <Ionicons name="checkmark-circle" size={18} color={colors.rating.vert.DEFAULT} style={styles.tickIcon} />
        <Text style={styles.tickText}>{tick}</Text>
      </View>
    ))}
  </View>
)

/** LA raison d'avoir une routine : ce qu'un seul changement fait à sa note. */
const Gain: FC<{ from: number; to: number }> = ({ from, to }) => {
  const { before, strong } = ROUTINE_ITEM.gain(noteText(from), noteText(to))
  return (
    <View style={styles.gain}>
      <Ionicons name="trending-up" size={20} color={colors.rating.vert.text} />
      <Text style={styles.gainText}>
        {before}
        <Text style={styles.gainStrong}>{strong}</Text>
      </Text>
    </View>
  )
}

const Face: FC<{ face: SwapFace; personal: boolean; photo: ReactNode; name: ReactNode }> = ({ face, personal, photo, name }) => (
  <>
    {photo}
    <View style={styles.texts}>
      {name}
      <NoteStars note={face.note} size={17} />
      <Text style={[styles.score, { color: scoreColor(face.score) }]}>{scoreText(face.score, personal)}</Text>
    </View>
  </>
)

/** La même place que la carte pleine : rien ne saute quand l'alternative arrive. */
const Waiting: FC = () => (
  <WhiteCard>
    <Text style={[styles.title, styles.waiting]}>{BETTER.searching}</Text>
    <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={styles.row}>
        <View style={[styles.photo, styles.grey]} />
        <View style={[styles.texts, styles.waitingTexts]}>
          <View style={[styles.bar, { width: '80%' }]} />
          <View style={[styles.bar, { width: '55%' }]} />
          <View style={[styles.bar, { width: '35%', height: 22 }]} />
        </View>
      </View>
      <View style={styles.ticks}>
        {(['70%', '60%', '50%'] as const).map((width) => (
          <View key={width} style={[styles.bar, styles.waitingTick, { width }]} />
        ))}
      </View>
      <View style={[styles.action, styles.waitingButton, styles.grey]} />
    </View>
  </WhiteCard>
)

export const ItemSwapCard: FC<{
  swap: ItemSwap
  ticks: readonly string[]
  gain: { from: number; to: number } | null
  me: Pick<ProductForMe, 'personal' | 'hair'>
  /** Le sien contient ce qu'elle évite : même bien noté, pas de « garde-le ». */
  warned: boolean
  /** La carte du score a déjà un bouton rose. */
  quiet: boolean
  putting: boolean
  onOpen: (product: BetterProduct) => void
  onPut: (product: BetterProduct) => void
  onPremium: () => void
  onRetry: () => void
}> = ({ swap, ticks, gain, me, warned, quiet, putting, onOpen, onPut, onPremium, onRetry }) => {
  if (swap.kind === 'silent') return null
  if (swap.kind === 'keep') return <KeepCard me={me} warned={warned} />
  if (swap.kind === 'loading') return <Waiting />

  if (swap.kind !== 'open' && swap.kind !== 'closed') {
    const text = {
      none: BETTER.nothing('better', me.personal),
      shelf: BETTER.noShelf,
      already: ROUTINE_ITEM.already,
      unread: BETTER.unread,
    }[swap.kind]
    return (
      <WhiteCard>
        <Text style={styles.nothing}>{text}</Text>
        {swap.kind === 'unread' ? (
          <Pressable onPress={onRetry} hitSlop={10} accessibilityRole="button" style={styles.retry}>
            <Text style={styles.retryText}>{BETTER.retry}</Text>
          </Pressable>
        ) : null}
      </WhiteCard>
    )
  }

  const { face } = swap
  const facts = `${starsLabel(face.note)}, ${scoreText(face.score, me.personal)}`
  const openLabel = BETTER.open('better', 1)
  return (
    <WhiteCard>
      <Text style={styles.title} accessibilityRole="header">
        {betterLabel(me.personal)}
      </Text>
      {swap.kind === 'open' ? (
        <Pressable
          style={styles.row}
          onPress={() => onOpen(swap.product)}
          accessibilityRole="button"
          accessibilityLabel={[swap.product.brand, swap.product.name, facts, BETTER.sheet].filter(Boolean).join(', ')}
        >
          <Face
            face={face}
            personal={me.personal}
            photo={<ProductPhoto uri={face.imageUrl} size={PHOTO} />}
            name={
              <View>
                {swap.product.brand ? <Text style={styles.brand} numberOfLines={1}>{swap.product.brand}</Text> : null}
                <Text style={styles.name} numberOfLines={2}>{swap.product.name}</Text>
              </View>
            }
          />
          <Ionicons name="chevron-forward" size={18} color={colors.inkLight} />
        </Pressable>
      ) : (
        <Pressable style={styles.row} onPress={onPremium} accessibilityRole="button" accessibilityLabel={ROUTINE_ITEM.closed(facts)}>
          <Face
            face={face}
            personal={me.personal}
            photo={<ClosedPhoto imageUrl={face.imageUrl} style={styles.photo} />}
            name={<ClosedName name={0} />}
          />
        </Pressable>
      )}
      <Ticks ticks={ticks} />
      {gain ? <Gain {...gain} /> : null}
      <View style={styles.action}>
        {swap.kind === 'open' ? (
          <PrimaryButton compact label={ROUTINE_ITEM.put} loading={putting} onPress={() => onPut(swap.product)} />
        ) : quiet ? (
          <QuietButton icon="lock-closed" label={openLabel} onPress={onPremium} />
        ) : (
          <PrimaryButton compact icon="lock-closed" label={openLabel} onPress={onPremium} />
        )}
      </View>
    </WhiteCard>
  )
}

const styles = StyleSheet.create({
  title: { ...typography.cardTitle, color: colors.ink, marginBottom: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  photo: { alignSelf: 'center', width: PHOTO, height: PHOTO, borderRadius: Math.round(PHOTO * 0.22) },
  texts: { flex: 1, minWidth: 0, gap: 4, alignItems: 'flex-start' },
  brand: { ...typography.xsMedium, color: colors.inkMuted },
  name: { fontFamily: fontFamilies.semiBold, fontSize: 16, lineHeight: 21, color: colors.ink },
  score: { fontFamily: fontFamilies.bold, fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },

  ticks: { gap: 6, marginTop: spacing.md },
  tick: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  tickIcon: { marginTop: 1 },
  tickText: { ...typography.small, flex: 1, color: colors.ink },

  gain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.rating.vert.bg,
  },
  gainText: { ...typography.smallMedium, flex: 1, color: colors.rating.vert.ink },
  gainStrong: { fontFamily: fontFamilies.bold },
  action: { marginTop: spacing.base },

  nothing: { ...typography.small, color: colors.inkMuted, textAlign: 'center' },
  retry: { alignSelf: 'center', paddingTop: spacing.sm },
  retryText: { ...typography.smallSemiBold, color: colors.roseDeep },

  waiting: { color: colors.inkMuted },
  grey: { backgroundColor: colors.gray100 },
  bar: { height: 12, borderRadius: 6, backgroundColor: colors.gray100 },
  waitingTexts: { gap: 10 },
  waitingTick: { marginVertical: 4.5 },
  waitingButton: { height: 50, borderRadius: radius.full },
})
