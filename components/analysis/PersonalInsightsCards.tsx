/**
 * Les trois blocs « Ce qu'il faut retenir » (objectifs, peau, à surveiller), écrits
 * par l'Edge Function `personal-insights` selon le profil. Affichage seulement : ils
 * s'ouvrent depuis la carte de compatibilité (`CompatibilityCard`), et l'appel qui
 * les écrit vit dans `lib/analysis/personalCheck.ts`.
 */

import type { FC } from 'react'
import { Image, type ImageSourcePropType, StyleSheet, Text, View } from 'react-native'

import { WhiteCard } from '@/components/design/WhiteCard'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import type { PersonalBlock, PersonalBlocks } from '@/lib/analysis/personalBlocks'

// La couleur du bloc ne va qu'à son dessin : le titre et le texte restent en encre.
const TONE_COLOR: Record<PersonalBlock['tone'], string> = {
  vert: colors.rating.vert.text,
  ambre: colors.rating.jaune.text,
  rouge: colors.rating.rouge.text,
  neutre: colors.inkMuted,
}

// Icônes illustrées line-art (assets), teintées par le ton du bloc (tintColor)
// pour conserver le système de couleurs. Potion = objectifs, silhouette = peau,
// silhouette + loupe = à surveiller.
const BLOCK_ORDER: { key: keyof PersonalBlocks; icon: ImageSourcePropType }[] = [
  { key: 'goals', icon: require('@/assets/icons/analyse/potion.png') },
  { key: 'skin', icon: require('@/assets/icons/analyse/body.png') },
  { key: 'watch', icon: require('@/assets/icons/analyse/bodyloop.png') },
]

/**
 * `hideSkin` : masque le bloc « à quoi sert ce produit » (demande user : pas
 * de mode d'emploi pour un produit dont le score de compatibilité est < 60).
 */
export const PersonalBlocksList: FC<{ blocks: PersonalBlocks; hideSkin?: boolean }> = ({
  blocks,
  hideSkin,
}) => (
  <View style={styles.list}>
    {BLOCK_ORDER.filter(({ key }) => !(hideSkin && key === 'skin')).map(({ key, icon }) => {
      const block = blocks[key]
      return (
        <WhiteCard key={key} padding={spacing.base}>
          <View style={styles.row}>
            <Image
              source={icon}
              style={[styles.icon, { tintColor: TONE_COLOR[block.tone] ?? TONE_COLOR.neutre }]}
              resizeMode="contain"
            />
            <View style={styles.body}>
              <Text style={styles.title}>{block.title}</Text>
              {block.description ? <Text style={styles.desc}>{block.description}</Text> : null}
            </View>
          </View>
        </WhiteCard>
      )
    })}
  </View>
)

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  icon: { width: 32, height: 32 },
  body: { flex: 1, minWidth: 0 },
  title: { ...typography.bodySemiBold, color: colors.ink },
  desc: { ...typography.small, color: colors.inkMuted, marginTop: 2 },
})
