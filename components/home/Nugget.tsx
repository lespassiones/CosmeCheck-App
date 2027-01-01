/**
 * La pépite du jour : un bon produit choisi d'après son profil, un nouveau chaque jour. Un
 * seul à la fois, les autres attendent derrière un toucher.
 *
 * À sa place d'avant, entre la promesse et le questionnaire. `on` est le réglage du
 * serveur qui l'allume (`flag_weekly_picks`) : éteint, elle n'existe pas.
 */
import { useState, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'

import { ProductLine } from '@/components/design/ProductLine'
import { QuietButton } from '@/components/design/QuietButton'
import { SectionHead } from '@/components/design/SectionHead'
import { WhiteCard } from '@/components/design/WhiteCard'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { useLaunchAlternative } from '@/hooks/useLaunchAlternative'
import { useWeeklyPicks } from '@/hooks/useWeeklyPicks'
import type { AlternativeProduct } from '@/lib/analysis/alternativesFilter'
import { applyColorCap } from '@/lib/analysis/scoreCap'

export const Nugget: FC<{ on: boolean }> = ({ on }) => {
  const { picks, isLoading, isEmptyProfile } = useWeeklyPicks(on)
  const { analyze, isAnalyzing } = useLaunchAlternative()
  const [opening, setOpening] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  if (!on || (!isEmptyProfile && !isLoading && picks.length === 0)) return null

  const open = async (product: AlternativeProduct) => {
    setOpening(product.ean)
    await analyze(product)
    setOpening(null)
  }
  const others = picks.length - 1
  return (
    <View style={styles.section}>
      <SectionHead title="La pépite du jour" />
      {isEmptyProfile ? (
        <WhiteCard padding={spacing.base}>
          <Text style={styles.text}>Un bon produit par jour, choisi d&apos;après ton profil.</Text>
          <QuietButton label="Compléter mon profil" onPress={() => router.push(ROUTES.PROFILE.INDEX)} style={styles.more} />
        </WhiteCard>
      ) : (
        <WhiteCard padding={0} style={isLoading ? styles.waiting : undefined}>
          {(all ? picks : picks.slice(0, 1)).map((p, i) => (
            <ProductLine
              key={p.ean}
              brand={p.brand}
              name={p.name ?? 'Produit'}
              imageUrl={p.imageUrl}
              rating={p.score === null ? null : applyColorCap(p.score, p.countOrange, p.countRouge)}
              busy={opening === p.ean}
              disabled={isAnalyzing || opening !== null}
              divided={i > 0}
              onPress={() => void open(p)}
            />
          ))}
          {!all && others > 0 ? (
            <Pressable onPress={() => setAll(true)} style={styles.others} accessibilityRole="button">
              <Text style={styles.link}>{others > 1 ? `Voir les ${others} autres` : "Voir l'autre"}</Text>
            </Pressable>
          ) : null}
        </WhiteCard>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  // Le titre porte déjà 12 points d'air au-dessus de lui (sa zone de 44).
  section: { marginTop: spacing.lg },
  text: { ...typography.small, color: colors.ink },
  more: { marginTop: spacing.base },
  // La place d'un produit et de son lien : rien ne saute à l'arrivée.
  waiting: { height: 142 },
  others: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: spacing.base,
    borderTopWidth: 1,
    borderTopColor: colors.borderMuted,
  },
  link: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.roseDeep },
})
