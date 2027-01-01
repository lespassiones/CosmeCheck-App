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
import { fontFamilies } from '@/constants/typography'
import type { PersonalBlock, PersonalBlocks } from '@/lib/analysis/personalBlocks'

// Ton → couleurs pastel (halo + texte). Icône FIXE par bloc (clé).
const TONE_VISUAL: Record<PersonalBlock['tone'], { bg: string; text: string }> = {
  vert: { bg: colors.rating.vert.bg, text: colors.rating.vert.text },
  ambre: { bg: colors.rating.jaune.bg, text: colors.rating.jaune.text },
  rouge: { bg: colors.rating.rouge.bg, text: colors.rating.rouge.text },
  neutre: { bg: colors.gray100, text: colors.inkMuted },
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
      const v = TONE_VISUAL[block.tone] ?? TONE_VISUAL.neutre
      return (
        <WhiteCard key={key} padding={spacing.md}>
          <View style={styles.row}>
            <View style={styles.haloWrap}>
              <View style={[styles.haloRing, { backgroundColor: v.bg }]} />
              <View style={[styles.haloInner, { backgroundColor: v.bg }]}>
                <Image
                  source={icon}
                  style={[styles.blockIcon, { tintColor: v.text }]}
                  resizeMode="contain"
                />
              </View>
            </View>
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
  // gap icône↔texte réduit (~37% vs base) + padding carte resserré (cf. cardPad)
  // pour pousser l'icône et le texte vers la gauche.
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  haloWrap: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  haloRing: { position: 'absolute', width: 46, height: 46, borderRadius: 23, opacity: 0.4 },
  haloInner: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 2,
  },
  blockIcon: { width: 30, height: 30 },
  body: { flex: 1, minWidth: 0 },
  title: { fontFamily: fontFamilies.bold, fontSize: 16, color: colors.ink, letterSpacing: -0.2 },
  desc: { fontFamily: fontFamilies.regular, fontSize: 13, lineHeight: 19, color: colors.inkMuted, marginTop: 3 },
})
