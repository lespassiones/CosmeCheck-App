/**
 * Les raisons, sous les formules visibles : son premier résultat, ce que Premium
 * fait, la différence en deux lignes, ce qui change pour elle. Tout vient de
 * `offerView` et de ses réponses ; une partie sans donnée n'est pas dessinée.
 */
import type { FC, ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'

import { colors } from '@/constants/colors'
import { shadows } from '@/constants/shadows'
import { fontFamilies } from '@/constants/typography'
import { StaggerItem } from '@/components/design/motion'
import { scoreColor } from '@/components/offer/ProductTile'
import { PAYWALL_NIGHT, ROSE_ON_NIGHT } from '@/components/offer/theme'
import { ProductPhoto } from '@/components/onboarding/flow/product'
import { CATALOG_SIZE_LABEL } from '@/lib/onboarding/content'
import { formatEuros, type OfferMoney } from '@/lib/offer/money'
import type { OfferView } from '@/lib/offer/view'
import { MINE_LABEL, OFFER_PARTS, PREMIUM_LINE, RESULT_LINE, betterLabel, changesTitle } from '@/lib/offer/words'

const LAUREL_L = require('../../assets/images/onboarding/laurel-left.webp')
const LAUREL_R = require('../../assets/images/onboarding/laurel-right.webp')

const SectionTitle: FC<{ children: string }> = ({ children }) => (
  <Text style={styles.sectionTitle} accessibilityRole="header">
    {children}
  </Text>
)

export const OfferCard: FC<{ title: string; children: ReactNode }> = ({ title, children }) => (
  <View>
    <SectionTitle>{title}</SectionTitle>
    <View style={styles.card}>{children}</View>
  </View>
)

interface SideProduct {
  brand: string | null
  name: string
  imageUrl: string | null
  score: number
}

const Side: FC<{ label: string; product: SideProduct; best?: boolean }> = ({ label, product, best = false }) => (
  <View style={styles.side} accessible accessibilityLabel={`${label} : ${product.name}, ${product.score} sur 100`}>
    <ProductPhoto uri={product.imageUrl} size={best ? 92 : 74} dim={!best} />
    <Text style={[styles.sideScore, best && styles.sideScoreBest, { color: scoreColor(product.score) }]}>
      {`${product.score}\u00a0%`}
    </Text>
    <Text style={[styles.sideLabel, best && styles.sideLabelBest]}>{label}</Text>
    <Text style={styles.sideName} numberOfLines={2}>
      {[product.brand, product.name].filter(Boolean).join(' ')}
    </Text>
  </View>
)

const Result: FC<{ result: NonNullable<OfferView['result']>; personal: boolean }> = ({ result, personal }) => (
  <OfferCard title={OFFER_PARTS.result}>
    <View style={styles.sides}>
      <Side label={MINE_LABEL} product={result.mine} />
      <Ionicons name="arrow-forward" size={22} color={colors.rose} style={styles.arrow} />
      <Side label={betterLabel(personal)} product={result.better} best />
    </View>
    <Text style={styles.resultLine}>{RESULT_LINE}</Text>
  </OfferCard>
)

const Lines: FC<{ lines: readonly string[] }> = ({ lines }) => (
  <OfferCard title={OFFER_PARTS.premium}>
    <View style={styles.lines}>
      {lines.map((line) => (
        <View key={line} style={styles.line}>
          <Ionicons name="checkmark" size={21} color={colors.rose} />
          <Text style={styles.lineText}>{line}</Text>
        </View>
      ))}
    </View>
  </OfferCard>
)

/** Deux lignes : ce que donne le gratuit, lu au serveur, et Premium. */
const Difference: FC<{ free: string; small: string | null }> = ({ free, small }) => (
  <View>
    <SectionTitle>{OFFER_PARTS.compare}</SectionTitle>
    <View style={[styles.card, styles.free]} accessible accessibilityLabel={`Gratuit : ${free}`}>
      <Text style={styles.planName}>Gratuit</Text>
      <Text style={styles.freeText}>{free}</Text>
    </View>
    <View
      style={styles.premium}
      accessible
      accessibilityLabel={['Premium', PREMIUM_LINE, small].filter(Boolean).join(' : ')}
    >
      <Text style={[styles.planName, styles.planNamePremium]}>Premium</Text>
      <Text style={styles.premiumText}>{PREMIUM_LINE}</Text>
      {small ? <Text style={styles.premiumSmall}>{small}</Text> : null}
    </View>
  </View>
)

/**
 * « Plus de crème qui pique : je repère ce qui irrite ta peau » : un titre, puis sa
 * suite. Sans deux-points, tout est titre.
 */
const Change: FC<{ text: string }> = ({ text }) => {
  const [head, tail] = text.split(' : ')
  return (
    <View style={styles.line} accessible accessibilityLabel={text}>
      <Ionicons name="checkmark" size={21} color={colors.rose} />
      <View style={styles.flex}>
        <Text style={styles.changeHead}>{head}</Text>
        {tail ? <Text style={styles.changeTail}>{tail.charAt(0).toUpperCase() + tail.slice(1)}</Text> : null}
      </View>
    </View>
  )
}

/** Ses deux réponses, telles quelles, à côté du prix : deux nombres, aucune conclusion à sa place. */
const Money: FC<{ money: OfferMoney }> = ({ money }) => (
  <View style={styles.money}>
    <View style={[styles.moneyTile, styles.moneyLost]}>
      <Text style={styles.moneyLostAmount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {formatEuros(money.euros)}
      </Text>
      <Text style={styles.moneyLostCaption}>{money.said}</Text>
    </View>
    {money.premium ? (
      <View style={[styles.moneyTile, styles.moneyPremium]}>
        <Text style={styles.moneyPremiumAmount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {money.premium.value}
        </Text>
        <Text style={styles.moneyPremiumCaption}>{money.premium.caption}</Text>
      </View>
    ) : null}
  </View>
)

export const OfferBody: FC<{
  view: OfferView
  personal: boolean
  fixes: readonly string[]
  money: OfferMoney | null
}> = ({ view, personal, fixes, money }) => {
  let i = 0
  return (
    <>
      {view.result ? (
        <StaggerItem index={i++} step={90}>
          <Result result={view.result} personal={personal} />
        </StaggerItem>
      ) : null}
      <StaggerItem index={i++} step={90}>
        <Lines lines={view.lines} />
      </StaggerItem>
      <StaggerItem index={i++} step={90}>
        <Difference free={view.free} small={view.premiumSmall} />
      </StaggerItem>
      {fixes.length > 0 || money ? (
        <StaggerItem index={i++} step={90}>
          <OfferCard title={changesTitle(personal)}>
            <View style={styles.lines}>
              {fixes.map((text) => (
                <Change key={text} text={text} />
              ))}
              {money ? <Money money={money} /> : null}
            </View>
          </OfferCard>
        </StaggerItem>
      ) : null}
    </>
  )
}

/** La taille du catalogue, vérifiée : la seule preuve qu'on affiche. */
export const CatalogProof: FC = () => (
  <View style={styles.proof} accessible accessibilityLabel={`${CATALOG_SIZE_LABEL} produits dans notre base`}>
    <Image source={LAUREL_L} style={styles.laurel} contentFit="contain" />
    <View style={styles.proofTexts}>
      <Text style={styles.proofNum}>{CATALOG_SIZE_LABEL}</Text>
      <Text style={styles.proofLabel}>produits dans notre base</Text>
    </View>
    <Image source={LAUREL_R} style={styles.laurel} contentFit="contain" />
  </View>
)

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sectionTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12.5,
    letterSpacing: 1.6,
    color: colors.roseDeep,
    marginTop: 24,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    ...shadows.light,
  },

  sides: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center' },
  side: { flex: 1, alignItems: 'center' },
  // À hauteur des photos, pas des textes.
  arrow: { alignSelf: 'flex-start', marginTop: 44 },
  sideScore: { fontFamily: fontFamilies.bold, fontSize: 21, lineHeight: 27, marginTop: 7, fontVariant: ['tabular-nums'] },
  sideScoreBest: { fontSize: 27, lineHeight: 33 },
  sideLabel: { fontFamily: fontFamilies.semiBold, fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  sideLabelBest: { color: colors.rating.vert.text },
  sideName: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 17,
    // Deux lignes réservées : les deux côtés restent alignés.
    minHeight: 34,
    color: colors.inkMuted,
    textAlign: 'center',
    marginTop: 2,
    paddingHorizontal: 4,
  },
  resultLine: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    lineHeight: 21,
    color: colors.ink,
    textAlign: 'center',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },

  lines: { gap: 13 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  lineText: { flex: 1, fontFamily: fontFamilies.semiBold, fontSize: 15.5, lineHeight: 21, color: colors.ink },
  changeHead: { fontFamily: fontFamilies.semiBold, fontSize: 15.5, lineHeight: 21, color: colors.ink },
  changeTail: { fontFamily: fontFamilies.regular, fontSize: 14, lineHeight: 19, color: colors.inkMuted, marginTop: 1 },

  free: { paddingVertical: 14 },
  planName: { fontFamily: fontFamilies.bold, fontSize: 13.5, lineHeight: 18, color: colors.inkMuted },
  planNamePremium: { color: ROSE_ON_NIGHT },
  freeText: { fontFamily: fontFamilies.medium, fontSize: 15, lineHeight: 21, color: colors.ink, marginTop: 2 },
  premium: { backgroundColor: PAYWALL_NIGHT, borderRadius: 22, paddingHorizontal: 17, paddingVertical: 15, marginTop: 10 },
  premiumText: { fontFamily: fontFamilies.bold, fontSize: 22, lineHeight: 28, color: colors.surface, marginTop: 1 },
  premiumSmall: {
    fontFamily: fontFamilies.regular,
    fontSize: 13.5,
    lineHeight: 18,
    color: 'rgba(255,255,255,0.78)',
    marginTop: 2,
  },

  money: { flexDirection: 'row', gap: 10 },
  moneyTile: { flex: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12 },
  moneyLost: { backgroundColor: colors.roseSoft },
  moneyLostAmount: { fontFamily: fontFamilies.bold, fontSize: 26, letterSpacing: -0.5, color: colors.roseDeep },
  moneyLostCaption: { fontFamily: fontFamilies.medium, fontSize: 13, lineHeight: 17, color: colors.ink, marginTop: 2 },
  moneyPremium: { backgroundColor: PAYWALL_NIGHT },
  moneyPremiumAmount: { fontFamily: fontFamilies.bold, fontSize: 26, letterSpacing: -0.5, color: colors.surface },
  moneyPremiumCaption: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 17,
    color: 'rgba(255,255,255,0.78)',
    marginTop: 2,
  },

  proof: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 28 },
  laurel: { width: 20, height: 46 },
  proofTexts: { alignItems: 'center' },
  proofNum: { fontFamily: fontFamilies.bold, fontSize: 24, color: colors.ink },
  proofLabel: { fontFamily: fontFamilies.regular, fontSize: 13, color: colors.inkMuted },
})
