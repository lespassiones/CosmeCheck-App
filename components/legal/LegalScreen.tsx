/**
 * LegalScreen — layout PLEIN ÉCRAN pour les écrans légaux (CGU, confidentialité,
 * mentions, à propos). En-tête avec bouton retour + ScrollView.
 *
 * Le rendu du corps (sections) est délégué à `LegalSections`, partagé avec
 * `LegalModal` (ouverture en modal depuis l'inscription, sans navigation).
 * Ne PAS mettre de logique métier ici — c'est juste un container.
 */

import { type FC, type ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { router } from 'expo-router'

import { PaperGrain } from '@/components/design/PaperGrain'
import { LegalSections, type LegalSection } from '@/components/legal/LegalSections'
import { PageTop } from '@/components/shared/PageTop'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'

export type { LegalSection }

interface Props {
  title: string
  /** Phrase courte sous le titre (ex: "Dernière mise à jour : 2 juin 2026"). */
  subtitle?: string
  sections: LegalSection[]
  /** Bloc additionnel rendu en bas (ex: bouton de contact, version app). */
  footer?: ReactNode
}

export const LegalScreen: FC<Props> = ({ title, subtitle, sections, footer }) => {
  const insets = useSafeAreaInsets()

  return (
    <View style={styles.root}>
      <PaperGrain />
      <SafeAreaView style={styles.safe} edges={['top']}>
        <PageTop onBack={() => router.back()} title={title} />

        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + spacing['2xl'] },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <LegalSections subtitle={subtitle} sections={sections} footer={footer} />
        </ScrollView>
      </SafeAreaView>
    </View>
  )
}

/** Largeur de lecture maximale, en points. Voir le style `content`. */
const READING_MAX_WIDTH = 560

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1 },
  content: {
    // Colonne de lecture bornee et centree.
    //
    // Ces quatre ecrans (CGU, confidentialite, mentions, a propos) sont les
    // seuls a enchainer de longs paragraphes. Sur la fenetre de compatibilite
    // d'un iPad, large d'environ 637 points, une ligne y depassait les
    // 90 caracteres : lisible, mais au-dela du confort. La borne ne mord sur
    // AUCUN iPhone, le plus large faisant 430 points, donc le rendu telephone
    // est inchange au pixel. Meme valeur que l'ecran de consentement, qui
    // enchaine le meme genre de texte.
    width: '100%',
    maxWidth: READING_MAX_WIDTH,
    alignSelf: 'center',
    paddingHorizontal: spacing.base,
    gap: spacing.lg,
  },
})
