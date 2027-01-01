/**
 * Les alternatives d'un produit, sur sa fiche (01/01/2027) : en haut quand il ne lui va
 * pas, en bas quand il est bon (`lib/offer/sheetAlternatives.ts`). Jamais les deux, et
 * jamais un trou : rien trouvé ou réseau coupé, on le dit.
 *
 * C'est ce que vend Premium, et ce n'est jamais un leurre :
 *   - fermé : de vrais produits, photo et nom floutés, leur vrai score net ;
 *   - offert : un seul en entier, une fois par compte, puis les autres floutés ;
 *   - ouvert (Premium, et tout ce qu'elle avait analysé avant) : toute la liste.
 *
 * Sous le titre, pourquoi ceux-là (`whyThese`) : ce qui a été calculé, rien d'autre.
 * Un « % » est calculé avec ses réponses ; tant que rien ne l'est, un produit porte les
 * étoiles de sa fiche, jamais une note chiffrée.
 */
import { useRef, useState, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import Animated from 'react-native-reanimated'

import { NoteStars } from '@/components/analysis/NoteStars'
import { AnimatedGaugeFill } from '@/components/design/motion'
import { QuietButton } from '@/components/design/QuietButton'
import { WhiteCard } from '@/components/design/WhiteCard'
import { starsLabel } from '@/components/history/HistoryStars'
import { BetterRow, WaitingRow } from '@/components/offer/BetterRow'
import { WhatIsIt } from '@/components/offer/WhatIsIt'
import { scoreColor, scoreFill } from '@/components/offer/ProductTile'
import { fadeUp, softScaleIn } from '@/components/onboarding/flow/motion'
import { ProductPhoto } from '@/components/onboarding/flow/product'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { InciLine } from '@/components/shared/InciLine'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import type { ProductForMe } from '@/hooks/useProductForMe'
import type { Replacements } from '@/hooks/useReplacements'
import { useSeen, type PageScroll } from '@/hooks/useSeen'
import { phCapture } from '@/lib/analytics/posthog'
import type { Kind } from '@/lib/catalog/kinds'
import { haptic } from '@/lib/haptics'
import { noteOf, rowTiles, topScore } from '@/lib/offer/betterRow'
import { openOffer } from '@/lib/offer/openOffer'
import { helpedConcern } from '@/lib/offer/sheetAlternatives'
import {
  BETTER,
  KEEP_WARNED,
  SHADE,
  alternativesTitle,
  formatLine,
  keepTitle,
  lastLine,
  offeredTitle,
  othersLine,
  scoreText,
  scoredForHer,
  whyThese,
  type AlternativesFacts,
  type OfferTitle,
} from '@/lib/offer/words'
import { reasonsFor, type BetterProduct } from '@/lib/onboarding/alternative'

/** Pour comparer les deux places, et les trois cas. */
const CASE = { better: 'below', also: 'above', rated: 'unchecked' } as const

/** `line` : une seule ligne, un peu plus petite quand l'écran est étroit. */
const Title: FC<{ title: OfferTitle; good?: boolean; alone?: boolean; line?: boolean }> = ({ title, good = false, alone = false, line = false }) => {
  const [before, after] = title.text.split(title.strong)
  return (
    <View style={[styles.titleBlock, !alone && styles.titleSpace]}>
      <Text
        style={styles.title}
        accessibilityRole="header"
        {...(line ? { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.6 } : null)}
      >
        {before}
        <Text style={{ color: good ? colors.rating.vert.text : colors.roseDeep }}>{title.strong}</Text>
        {after}
      </Text>
      {title.sub ? <Text style={styles.sub}>{title.sub}</Text> : null}
    </View>
  )
}

/** Il lui va : on le dit d'abord, sans rien à vendre. */
export const KeepCard: FC<{
  me: Pick<ProductForMe, 'personal' | 'hair'>
  /** Il contient ce qu'elle évite : même bien noté, on ne dit pas « garde-le ». */
  warned: boolean
}> = ({ me, warned }) => (
  <WhiteCard padding={spacing.lg}>
    {warned ? (
      <Title title={KEEP_WARNED} alone />
    ) : (
      <View style={styles.keep}>
        <Ionicons name="checkmark-circle" size={26} color={colors.rating.vert.DEFAULT} />
        <Title title={keepTitle(me.personal, me.hair)} good alone />
      </View>
    )}
  </WhiteCard>
)

/** Ce n'est pas tout à fait le même objet : on dit ce que c'est, sous son nom. */
const Format: FC<{ product: BetterProduct }> = ({ product }) => {
  const line = formatLine(product)
  return line ? <Text style={styles.format} numberOfLines={3}>{line}</Text> : null
}

/** Celui qui est offert, en entier : sa photo, son nom, son score, et pourquoi. */
const Best: FC<{ product: BetterProduct; scored: boolean; shades: boolean; onOpen: () => void }> = ({ product, scored, shades, onOpen }) => (
  <Animated.View entering={softScaleIn(0, 0.96, 380)} style={styles.best}>
    <View style={styles.bestRow}>
      <ProductPhoto uri={product.imageUrl} size={96} />
      <View style={styles.texts}>
        {product.brand ? <Text style={styles.brand} numberOfLines={1}>{product.brand}</Text> : null}
        <Text style={styles.bestName} numberOfLines={3}>{product.name}</Text>
        <Format product={product} />
        {scored ? (
          <>
            <Text style={[styles.bestScore, { color: scoreColor(product.score) }]}>{scoreText(product.score, true)}</Text>
            <View style={styles.gauge}>
              <AnimatedGaugeFill percent={product.score} color={scoreFill(product.score)} delay={200} duration={700} />
            </View>
          </>
        ) : (
          <View style={styles.stars} accessible accessibilityLabel={starsLabel(noteOf(product))}>
            <NoteStars note={noteOf(product)} size={22} />
          </View>
        )}
      </View>
    </View>
    {reasonsFor(product).map((reason, i) => (
      <Animated.View key={reason} entering={fadeUp(300 + i * 140, 8, 320)} style={styles.why}>
        <Ionicons name="checkmark" size={18} color={colors.rating.vert.DEFAULT} />
        <InciLine text={reason} size={15} style={styles.whyText} />
      </Animated.View>
    ))}
    {shades ? <Text style={[styles.sub, styles.centered]}>{SHADE}</Text> : null}
    <QuietButton label={BETTER.sheet} after="chevron-forward" onPress={onOpen} />
  </Animated.View>
)

const Line: FC<{ product: BetterProduct; scored: boolean; onOpen: () => void }> = ({ product, scored, onOpen }) => (
  <Pressable
    onPress={onOpen}
    style={styles.line}
    accessibilityRole="button"
    accessibilityLabel={[product.brand, product.name, formatLine(product), scored ? scoreText(product.score, true) : starsLabel(noteOf(product))]
      .filter(Boolean)
      .join(', ')}
  >
    <ProductPhoto uri={product.imageUrl} size={60} />
    <View style={styles.texts}>
      {product.brand ? <Text style={styles.brand} numberOfLines={1}>{product.brand}</Text> : null}
      <Text style={styles.lineName} numberOfLines={2}>{product.name}</Text>
      <Format product={product} />
      {scored ? null : (
        <View style={styles.stars}>
          <NoteStars note={noteOf(product)} size={16} />
        </View>
      )}
    </View>
    {scored ? (
      <Text style={[styles.lineScore, { color: scoreColor(product.score) }]}>{scoreText(product.score, true)}</Text>
    ) : null}
    <Ionicons name="chevron-forward" size={16} color={colors.inkLight} />
  </Pressable>
)

const Link: FC<{ label: string; onPress: () => void }> = ({ label, onPress }) => (
  <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" style={styles.link}>
    <Text style={styles.linkText}>{label}</Text>
  </Pressable>
)

export const ReplacementsCard: FC<{
  page: PageScroll
  replacements: Replacements
  me: ProductForMe
  /** Le sien contient ce qu'elle évite. */
  warned: boolean
  /** Un bouton rose est déjà plus haut, ou le bloc est en bas : le sien reste blanc. */
  quiet: boolean
  onOpen: (product: BetterProduct) => void
  /** Tout le rayon, quand il lui est ouvert. */
  onSeeAisle?: () => void
  /** « C'est quoi ? » : les réponses, et ce qu'on en fait. */
  kinds: readonly Kind[]
  onSay: (shelf: string) => void
}> = ({ page, replacements: r, me, warned, quiet, onOpen, onSeeAisle, kinds, onSay }) => {
  const [allShown, setAllShown] = useState(false)
  const block = useRef<View>(null)
  const { kind, list, access, plan } = r
  const aim = plan?.aim ?? 'rated'
  const spot = { place: plan?.place ?? 'bottom', case: CASE[aim] } as const
  const closed = access === 'all' ? [] : access === 'one' ? list.slice(1) : list

  // Une fois par ouverture de la fiche : prendre l'offert ne compte pas le verrou deux fois.
  const told = useRef({ shown: false, lock: false, last: false })
  useSeen(block, page, kind === 'found' && access ? `${access} ${aim}` : kind === 'nothing' && r.last ? r.last : null, () => {
    if (kind === 'nothing') {
      if (r.last && !told.current.last) {
        told.current.last = true
        phCapture('alternative_shown', { count: 0, free: false, where: 'app', ...spot, last: r.last })
      }
      return
    }
    if ((access === 'one' || access === 'all') && !told.current.shown) {
      told.current.shown = true
      phCapture('alternative_shown', { count: list.length, free: access === 'one', where: 'app', ...spot, via: r.via })
    }
    if (closed.length > 0 && !told.current.lock) {
      told.current.lock = true
      phCapture('lock_viewed', { source: 'replacement', ...spot })
    }
  })

  if (kind === 'hidden') return null

  /** Ce qu'on sait de CES produits : rien ne s'affiche qui ne soit calculé. */
  const factsOf = (products: readonly BetterProduct[]): AlternativesFacts => ({
    aim,
    count: products.length,
    higher: r.higher,
    personal: me.personal,
    warned,
    skin: me.skin,
    avoided: me.avoided,
    helped: helpedConcern(products, me.draft.concerns, me.skin),
    title: r.title,
    instead: r.instead,
  })
  const facts = factsOf(list)
  const scored = scoredForHer(facts)
  const unchecked = aim === 'rated'
  /** En haut, aligné sur les deux cartes resserrées qui le précèdent. */
  const padding = plan?.place === 'top' ? spacing.base : spacing.lg

  if (kind === 'loading') {
    return (
      <WhiteCard padding={padding}>
        <Text style={[styles.title, styles.titleSpace, styles.waiting]}>{BETTER.searching}</Text>
        <WaitingRow />
      </WhiteCard>
    )
  }
  if (kind !== 'found') {
    return (
      <View ref={block} collapsable={false}>
        <WhiteCard padding={padding}>
          {kind === 'nothing' && r.last === 'what' ? (
            <WhatIsIt kinds={kinds} onSay={onSay} />
          ) : (
            <Text style={[styles.sub, styles.centered]}>
              {kind === 'unread' || !r.last
                ? BETTER.unread
                : lastLine({ word: r.last, aim, personal: scored, warned, avoided: me.avoided, category: r.shelf })}
            </Text>
          )}
          {kind === 'unread' ? <Link label={BETTER.retry} onPress={r.retry} /> : null}
        </WhiteCard>
      </View>
    )
  }

  /** L'offre annonce ce qu'elle ouvrirait, compté comme à l'écran. */
  const sell = () => {
    phCapture('lock_tapped', { source: 'replacement', ...spot, title: unchecked ? r.title : undefined })
    openOffer('replacement', {
      count: closed.length,
      // Des étoiles ne deviennent pas un « % » en changeant d'écran.
      best: scored ? topScore(closed) : undefined,
      others: access === 'one',
      hair: me.hair,
      kind: aim === 'better' ? undefined : aim === 'also' ? 'also' : r.higher ? 'rated' : 'noted',
    })
  }
  const take = () => {
    haptic.success()
    void r.claim()
  }

  if (access === 'all') {
    // Les mêmes, dans le même ordre, que les cases floutées : ce qui était annoncé s'ouvre.
    const { shown } = rowTiles(list)
    const rest = list.filter((p) => !shown.includes(p))
    return (
      <View ref={block} collapsable={false}>
        <WhiteCard padding={padding}>
          <Title title={alternativesTitle(facts)} line={unchecked && !r.instead} />
          {[...shown, ...(allShown ? rest : [])].map((product) => (
            <Line key={product.ean} product={product} scored={scored} onOpen={() => onOpen(product)} />
          ))}
          {r.shades ? <Text style={[styles.sub, styles.centered, styles.shade]}>{SHADE}</Text> : null}
          {rest.length > 0 && !allShown ? (
            <Link label={BETTER.all(rest.length)} onPress={() => setAllShown(true)} />
          ) : onSeeAisle ? (
            <Link label={BETTER.aisle} onPress={onSeeAisle} />
          ) : null}
        </WhiteCard>
      </View>
    )
  }

  if (access === 'one') {
    const others = factsOf(closed)
    const why = whyThese(others)
    return (
      <View ref={block} collapsable={false}>
        <WhiteCard padding={padding}>
          <Title title={offeredTitle(facts)} line={unchecked && !r.instead} />
          <Best product={list[0]} scored={scored} shades={r.shades} onOpen={() => onOpen(list[0])} />
          {closed.length > 0 ? (
            <View style={styles.others}>
              <View style={styles.titleBlock}>
                <Text style={styles.othersText}>{othersLine(others)}</Text>
                {why ? <Text style={styles.sub}>{why}</Text> : null}
              </View>
              <BetterRow products={closed} label={othersLine(others)} personal={scored} onPress={sell} />
            </View>
          ) : null}
        </WhiteCard>
      </View>
    )
  }

  const title = alternativesTitle(facts)
  const free = access === 'free'
  const label = free ? BETTER.gift : BETTER.open(aim, list.length)
  const go = free ? take : sell
  return (
    <View ref={block} collapsable={false}>
      <WhiteCard padding={padding}>
        <Title title={title} line={unchecked && !r.instead} />
        <BetterRow products={list} label={title.text} personal={scored} onPress={go} />
        <View style={styles.action}>
          {quiet ? (
            <QuietButton label={label} disabled={r.claiming} onPress={go} />
          ) : (
            <PrimaryButton compact label={label} loading={r.claiming} onPress={go} />
          )}
        </View>
      </WhiteCard>
    </View>
  )
}

const styles = StyleSheet.create({
  titleBlock: { flexShrink: 1, gap: 4 },
  titleSpace: { marginBottom: spacing.md },
  title: { ...typography.cardTitle, color: colors.ink },
  waiting: { color: colors.inkMuted },
  sub: { fontFamily: fontFamilies.regular, fontSize: 15, lineHeight: 21, color: colors.inkMuted },
  centered: { textAlign: 'center' },
  shade: { marginTop: spacing.sm },
  keep: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  action: { marginTop: spacing.base },
  stars: { alignSelf: 'flex-start', marginTop: 3 },
  texts: { flex: 1, minWidth: 0, gap: 2 },
  brand: { fontFamily: fontFamilies.medium, fontSize: 13, lineHeight: 18, color: colors.inkMuted },

  best: { gap: 10 },
  bestRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
  bestName: { fontFamily: fontFamilies.semiBold, fontSize: 16, lineHeight: 21, color: colors.ink },
  bestScore: { fontFamily: fontFamilies.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.5 },
  gauge: { height: 6, borderRadius: 3, backgroundColor: colors.gray200, overflow: 'hidden' },
  why: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  whyText: { flex: 1, fontFamily: fontFamilies.regular, color: colors.ink },

  others: { marginTop: spacing.lg, gap: spacing.md },
  othersText: { fontFamily: fontFamilies.semiBold, fontSize: 15.5, lineHeight: 21, color: colors.ink },

  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.borderMuted,
  },
  format: { fontFamily: fontFamilies.medium, fontSize: 13, lineHeight: 18, color: colors.ink },
  lineName: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.ink },
  lineScore: { fontFamily: fontFamilies.bold, fontSize: 18, lineHeight: 24 },
  link: { alignSelf: 'center', paddingTop: spacing.md },
  linkText: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.roseDeep },
})
