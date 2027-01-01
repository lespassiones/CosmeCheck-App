/**
 * Ses derniers produits, sur l'accueil : trois lignes au plus, et jamais un produit déjà
 * montré dans la carte du haut. Rien à montrer : rien du tout.
 *
 * Tant que l'un d'eux n'a pas de score, le titre dit quoi faire (« Vérifie ta
 * compatibilité ») et sa ligne porte un lien vert, « Voir mon score ». Le toucher, lui ou
 * toute sa ligne, vaut demande (Brian, 01/01/2027) : la fiche s'ouvre sur l'anneau qui
 * tourne, puis sur son score, sans deuxième toucher (`usePersonalCheck`). Déjà vérifié : la
 * même vue, avec son score, et rien ne part.
 *
 * Sans l'accord santé, pas de lien, et la fiche s'ouvre comme d'ailleurs : on ne lui a pas
 * encore demandé.
 */
import { useMemo, type FC } from 'react'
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
import { useOfferPerson } from '@/hooks/useOfferPerson'
import { useOpenScanned } from '@/hooks/useOpenScanned'
import { useScreenActive } from '@/hooks/useScreenActive'
import { besideTop, productKey, readRecentProducts, type RecentProduct } from '@/lib/history/recent'
import { bilanSlots } from '@/lib/offer/view'
import { HOME_LIST } from '@/lib/offer/words'

/** `ready` : la liste est lue, et on sait ce que la carte du haut montre déjà. */
export function useRecentProducts(): { ready: boolean; list: RecentProduct[]; personal: boolean } {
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
    personal: person.personal,
  }
}

/** `personal` : l'accord santé est donné, on peut parler de son score. */
export const RecentProducts: FC<{ list: readonly RecentProduct[]; personal: boolean }> = ({ list, personal }) => {
  const { person } = useOfferPerson()
  const checked = useMemo(() => new Map(person.bilan.checked.map((c) => [c.key, c])), [person.bilan.checked])
  const { openScanned, openingEan, isAnalyzing } = useOpenScanned()
  if (list.length === 0) return null

  const checkOf = (p: RecentProduct) => (personal ? checked.get(productKey(p)) : undefined)
  const unscored = personal && list.some((p) => !checkOf(p))
  const at = personal ? 'score' : undefined
  const open = (p: RecentProduct) => {
    // Déjà vérifié : l'analyse qui porte ce score. Une autre du même produit prendrait une réponse.
    const done = checkOf(p)?.analysisId
    if (done) router.push(ROUTES.ANALYSE.DETAIL(done, at))
    else if (p.kind === 'scan') void openScanned(p.product, at)
    else router.push(ROUTES.ANALYSE.DETAIL(p.item.id, at))
  }

  return (
    <View style={styles.section}>
      <SectionHead
        title={HOME_LIST.title(unscored)}
        action="Tout voir"
        onAction={() => router.push(ROUTES.TABS.HISTORY)}
      />
      <WhiteCard padding={0}>
        {list.map((p, i) => {
          const { brand, imageUrl } = p.kind === 'scan' ? p.product : p.item
          const score = checkOf(p)?.score ?? null
          return (
            <ProductLine
              key={p.key}
              brand={brand}
              name={p.kind === 'scan' ? p.product.name : p.item.title}
              imageUrl={imageUrl}
              rating={p.score}
              score={score}
              band={p.kind === 'analysis' ? p.item.band : null}
              busy={p.kind === 'scan' && openingEan === p.product.ean}
              divided={i > 0}
              link={personal && score === null ? { label: HOME_LIST.seeScore, onPress: () => open(p) } : undefined}
              onPress={() => open(p)}
            />
          )
        })}
      </WhiteCard>
      <ProcessingOverlay visible={isAnalyzing} />
    </View>
  )
}

const styles = StyleSheet.create({
  // Le titre porte déjà 12 points d'air au-dessus de lui (sa zone de 44).
  section: { marginTop: spacing.lg },
})
