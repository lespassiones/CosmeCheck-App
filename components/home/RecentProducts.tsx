/**
 * Ses derniers produits, sur l'accueil : trois lignes au plus, et jamais un produit déjà
 * montré dans la carte du haut. S'il reste des produits à vérifier, la liste le dit.
 * Un toucher ouvre la fiche. Rien à montrer : rien du tout.
 */
import type { FC } from 'react'
import { StyleSheet, View } from 'react-native'
import { router } from 'expo-router'
import { useQuery } from '@tanstack/react-query'

import { ProductLine } from '@/components/design/ProductLine'
import { SectionHead } from '@/components/design/SectionHead'
import { WhiteCard } from '@/components/design/WhiteCard'
import { ProcessingOverlay } from '@/components/shared/ProcessingOverlay'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { useAuth } from '@/hooks/useAuth'
import { useMyScores } from '@/hooks/useMyScores'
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
  const scores = useMyScores()
  const { openScanned, openingEan, isAnalyzing } = useOpenScanned()
  if (list.length === 0) return null

  const scoreOf = (p: RecentProduct): number | null => scores.get(productKey(p)) ?? null
  const unchecked = toCheck && list.every((p) => scoreOf(p) === null)

  return (
    <View style={styles.section}>
      <SectionHead
        title={unchecked ? 'Pas encore vérifiés' : 'Tes derniers produits'}
        action="Tout voir"
        onAction={() => router.push(ROUTES.TABS.HISTORY)}
      />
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
  // Le titre porte déjà 12 points d'air au-dessus de lui (sa zone de 44).
  section: { marginTop: spacing.lg },
})
