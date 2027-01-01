/**
 * Ses derniers produits, sur l'accueil : trois lignes au plus, et jamais un produit déjà
 * montré dans la carte du haut. S'il reste des produits à vérifier, la liste le dit.
 * Un toucher ouvre la fiche. Rien à montrer : rien du tout.
 */
import type { FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { useQuery } from '@tanstack/react-query'

import { ProductLine } from '@/components/design/ProductLine'
import { WhiteCard } from '@/components/design/WhiteCard'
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
import { besideTop, productKey, readRecentProducts, type RecentProduct } from '@/lib/history/recent'
import { bilanSlots } from '@/lib/offer/view'

/** `ready` : la liste est lue, et on sait ce que la carte du haut montre déjà. */
export function useRecentProducts(): { ready: boolean; list: RecentProduct[]; toCheck: boolean } {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const active = useScreenActive()
  const { person, isLoading: personLoading } = useOfferPerson()
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard', 'recent', userId],
    // L'onglet reste monté : on ne relit qu'au retour dessus, jamais à chaque scan.
    enabled: active && userId !== null,
    staleTime: 60 * 1000,
    queryFn: () => readRecentProducts(userId as string),
  })
  const top = bilanSlots(person.bilan)?.checked ?? []
  return {
    ready: !isLoading && !personLoading,
    list: besideTop(data ?? [], top),
    toCheck: person.personal && top.length > 0,
  }
}

export const RecentProducts: FC<{ list: readonly RecentProduct[]; toCheck: boolean }> = ({ list, toCheck }) => {
  const { person } = useOfferPerson()
  const { openScanned, openingEan, isAnalyzing } = useOpenScanned()
  if (list.length === 0) return null

  const scoreOf = (p: RecentProduct): number | null =>
    person.personal ? (person.bilan.checked.find((c) => c.key === productKey(p))?.score ?? null) : null
  const unchecked = toCheck && list.every((p) => scoreOf(p) === null)

  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <Text style={styles.title} accessibilityRole="header">
          {unchecked ? 'Pas encore vérifiés' : 'Tes derniers produits'}
        </Text>
        <Pressable onPress={() => router.push(ROUTES.TABS.HISTORY)} hitSlop={14} accessibilityRole="button">
          <Text style={styles.all}>Tout voir</Text>
        </Pressable>
      </View>
      <WhiteCard padding={0}>
        {list.map((p, i) => {
          const { brand, imageUrl } = p.kind === 'scan' ? p.product : p.item
          return (
            <ProductLine
              key={p.key}
              brand={brand}
              name={p.kind === 'scan' ? p.product.name : p.item.title}
              imageUrl={imageUrl}
              rating={p.score}
              score={scoreOf(p)}
              band={p.kind === 'analysis' ? p.item.band : null}
              busy={p.kind === 'scan' && openingEan === p.product.ean}
              divided={i > 0}
              onPress={() => {
                if (p.kind === 'scan') void openScanned(p.product)
                else router.push(ROUTES.ANALYSE.DETAIL(p.item.id))
              }}
            />
          )
        })}
      </WhiteCard>
      <ProcessingOverlay visible={isAnalyzing} message="On décode la composition…" />
    </View>
  )
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.block },
  head: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  title: { ...typography.cardTitle, color: colors.ink, flexShrink: 1 },
  all: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.roseDeep },
})
