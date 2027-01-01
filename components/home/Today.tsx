/**
 * « Aujourd'hui » : ce qu'il y a de neuf pour elle, juste sous ce qu'il lui reste à
 * faire. Une seule carte, toujours à cette place, remplie avec ce que l'appli sait déjà :
 * une idée reçue à trancher d'un toucher, et le produit du jour choisi d'après son profil.
 *
 * Ce qui parlera d'elle un jour (un produit qui finit, une trouvaille sur sa liste)
 * prend la première place ici : rien d'autre à déplacer.
 */
import { useState, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'

import { ProductLine } from '@/components/design/ProductLine'
import { QuietButton } from '@/components/design/QuietButton'
import { WhiteCard } from '@/components/design/WhiteCard'
import { PickQuestion } from '@/components/home/PickQuestion'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { useDailyPicks } from '@/hooks/useDailyPicks'
import { useLaunchAlternative } from '@/hooks/useLaunchAlternative'
import { useWeeklyPicks } from '@/hooks/useWeeklyPicks'
import type { AlternativeProduct } from '@/lib/analysis/alternativesFilter'
import { applyColorCap } from '@/lib/analysis/scoreCap'
import { tipOfDay } from '@/lib/tips'

/** Fini pour aujourd'hui : une coche verte, et de quoi repartir content. */
const Done: FC<{ title: string; children: string }> = ({ title, children }) => (
  <>
    <View style={styles.doneHead}>
      <Ionicons name="checkmark-circle" size={24} color={colors.rating.vert.DEFAULT} />
      <Text style={styles.doneTitle}>{title}</Text>
    </View>
    <Text style={styles.text}>{children}</Text>
  </>
)

const Question: FC = () => {
  const { isLoading, item, picked, done, good, total, answer, next } = useDailyPicks()
  if (isLoading) return <View style={styles.waiting} />
  if (!item) {
    return <Done title="C'est tout pour aujourd'hui">{`${good} bonnes réponses sur ${total}. Il y en a dix nouvelles demain.`}</Done>
  }
  if (done) {
    return (
      <>
        <Done title="C'est fait pour aujourd'hui">{tipOfDay()}</Done>
        <QuietButton label="Encore une question" onPress={next} style={styles.more} />
      </>
    )
  }
  return (
    <>
      <Text style={styles.kicker}>{item.kind === 'myth' ? 'Vrai ou faux ?' : 'La question du jour'}</Text>
      <PickQuestion item={item} picked={picked} onPick={answer} action={{ label: 'Encore une', onPress: next }} />
    </>
  )
}

/** Un seul produit par jour. Les autres attendent derrière un toucher. */
const Nugget: FC = () => {
  const { picks, isLoading, isEmptyProfile } = useWeeklyPicks(true)
  const { analyze, isAnalyzing } = useLaunchAlternative()
  const [opening, setOpening] = useState<string | null>(null)
  const [all, setAll] = useState(false)

  if (isEmptyProfile) {
    return (
      <View style={[styles.block, styles.divided]}>
        <Text style={styles.kicker}>La pépite du jour</Text>
        <Text style={styles.text}>Un bon produit par jour, choisi d&apos;après ton profil.</Text>
        <QuietButton label="Compléter mon profil" onPress={() => router.push(ROUTES.PROFILE.INDEX)} style={styles.more} />
      </View>
    )
  }
  if (isLoading) return <View style={[styles.divided, styles.nuggetWaiting]} />
  if (picks.length === 0) return null

  const open = async (product: AlternativeProduct) => {
    setOpening(product.ean)
    await analyze(product)
    setOpening(null)
  }
  const others = picks.length - 1
  return (
    <View style={styles.divided}>
      <Text style={[styles.kicker, styles.nuggetKicker]}>La pépite du jour</Text>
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
    </View>
  )
}

/** `nugget` : le réglage du serveur qui allume le produit du jour. */
export const Today: FC<{ nugget: boolean }> = ({ nugget }) => (
  <View style={styles.section}>
    <Text style={styles.title} accessibilityRole="header">
      Aujourd&apos;hui
    </Text>
    <WhiteCard padding={0}>
      <View style={styles.block}>
        <Question />
      </View>
      {nugget ? <Nugget /> : null}
    </WhiteCard>
  </View>
)

const styles = StyleSheet.create({
  section: { marginTop: spacing.block },
  title: { ...typography.cardTitle, color: colors.ink, marginBottom: spacing.md, paddingHorizontal: spacing.xs },
  block: { padding: spacing.base },
  divided: { borderTopWidth: 1, borderTopColor: colors.borderMuted },
  kicker: { ...typography.xsMedium, color: colors.inkMuted, marginBottom: 4 },
  text: { ...typography.small, color: colors.ink },
  doneHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 6 },
  doneTitle: { fontFamily: fontFamilies.bold, fontSize: 17, lineHeight: 23, color: colors.ink, flexShrink: 1 },
  more: { marginTop: spacing.base },
  // La place d'une question de deux lignes et de ses réponses : rien ne saute à l'arrivée.
  waiting: { height: 134 },
  nuggetWaiting: { height: 166 },
  nuggetKicker: { paddingHorizontal: spacing.base, paddingTop: spacing.base, marginBottom: 0 },
  others: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.base, paddingBottom: 6 },
  link: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.roseDeep },
})
