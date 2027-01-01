/**
 * « Tes derniers produits », sur l'accueil : les trois derniers, scannés ou analysés,
 * avec leurs étoiles et, pour ceux que Perle a vérifiés, leur score. Un appui ouvre la
 * fiche. Rien à montrer : rien du tout, la carte du haut propose déjà de scanner.
 */
import type { FC } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { useQuery } from '@tanstack/react-query'
import { Ionicons } from '@expo/vector-icons'

import { WhiteCard } from '@/components/design/WhiteCard'
import { HistoryStars, starsLabel } from '@/components/history/HistoryStars'
import { scoreColor } from '@/components/offer/ProductTile'
import { ProductPhoto } from '@/components/onboarding/flow/product'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { ProcessingOverlay } from '@/components/shared/ProcessingOverlay'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { useAuth } from '@/hooks/useAuth'
import { useOfferPerson } from '@/hooks/useOfferPerson'
import { useOpenScanned } from '@/hooks/useOpenScanned'
import { useScreenActive } from '@/hooks/useScreenActive'
import { readRecentProducts, type RecentProduct } from '@/lib/history/recent'

const Row: FC<{
  product: RecentProduct
  first: boolean
  /** Son score « pour toi ». `null` : pas encore vérifié. */
  score: number | null
  /** Accord santé donné : on peut dire « à vérifier ». */
  personal: boolean
  opening: boolean
  onPress: () => void
}> = ({ product, first, score, personal, opening, onPress }) => {
  const { brand, imageUrl } = product.kind === 'scan' ? product.product : product.item
  const name = product.kind === 'scan' ? product.product.name : product.item.title
  const state = score !== null ? `${score} sur 100 pour toi` : personal ? 'à vérifier' : null
  return (
    <Pressable
      onPress={onPress}
      style={[styles.row, !first && styles.line]}
      accessibilityRole="button"
      accessibilityLabel={[brand, name, starsLabel(product.score), state].filter(Boolean).join(', ')}
      accessibilityState={{ busy: opening }}
    >
      <ProductPhoto uri={imageUrl} size={58} />
      <View style={styles.texts}>
        {brand ? (
          <Text style={styles.brand} numberOfLines={1}>
            {brand}
          </Text>
        ) : null}
        <Text style={styles.name} numberOfLines={brand ? 1 : 2}>
          {name}
        </Text>
        <HistoryStars score={product.score} style={styles.stars} />
      </View>
      {opening ? (
        <ActivityIndicator size="small" color={colors.rose} />
      ) : score !== null ? (
        <View style={[styles.score, { backgroundColor: scoreColor(score) }]}>
          <Text style={styles.scoreText}>{`${score}\u00a0%`}</Text>
        </View>
      ) : (
        <View style={styles.todo}>
          {personal ? <Text style={styles.todoText}>À vérifier</Text> : null}
          <Ionicons name="chevron-forward" size={18} color={colors.inkLight} />
        </View>
      )}
    </Pressable>
  )
}

export const RecentProducts: FC = () => {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const active = useScreenActive()
  const { person } = useOfferPerson()
  const { openScanned, openingEan, isAnalyzing } = useOpenScanned()
  const { data } = useQuery({
    queryKey: ['dashboard', 'recent', userId],
    // L'onglet reste monté : on ne relit qu'au retour dessus, jamais à chaque scan.
    enabled: active && userId !== null,
    staleTime: 60 * 1000,
    queryFn: () => readRecentProducts(userId as string),
  })
  if (!data || data.length === 0) return null

  const scoreOf = (p: RecentProduct): number | null =>
    person.personal ? (person.bilan.checked.find((c) => c.key === (p.code ?? p.key))?.score ?? null) : null

  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <Text style={styles.title} accessibilityRole="header">
          Tes derniers produits
        </Text>
        <Pressable onPress={() => router.push(ROUTES.TABS.HISTORY)} hitSlop={12} accessibilityRole="button">
          <Text style={styles.all}>Tout voir</Text>
        </Pressable>
      </View>
      <WhiteCard padding={0}>
        {data.map((p, i) => (
          <Row
            key={p.key}
            product={p}
            first={i === 0}
            score={scoreOf(p)}
            personal={person.personal}
            opening={p.kind === 'scan' && openingEan === p.product.ean}
            onPress={() => {
              if (p.kind === 'scan') void openScanned(p.product)
              else router.push(ROUTES.ANALYSE.DETAIL(p.item.id))
            }}
          />
        ))}
      </WhiteCard>
      <ProcessingOverlay visible={isAnalyzing} message="On décode la composition…" />
    </View>
  )
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.xl },
  head: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  title: { ...typography.cardTitle, color: colors.ink, flexShrink: 1 },
  all: { fontFamily: fontFamilies.semiBold, fontSize: 15, color: colors.roseDeep },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  line: { borderTopWidth: 1, borderTopColor: colors.borderMuted },
  texts: { flex: 1, minWidth: 0 },
  brand: { fontFamily: fontFamilies.medium, fontSize: 13, lineHeight: 17, color: colors.inkMuted },
  name: { fontFamily: fontFamilies.semiBold, fontSize: 15.5, lineHeight: 21, color: colors.ink },
  stars: { marginTop: 4 },
  score: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  scoreText: { fontFamily: fontFamilies.bold, fontSize: 13.5, lineHeight: 18, color: colors.surface },
  todo: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  todoText: { fontFamily: fontFamilies.medium, fontSize: 13.5, color: colors.inkMuted },
})
