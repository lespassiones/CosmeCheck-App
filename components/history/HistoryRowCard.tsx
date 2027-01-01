/**
 * HistoryRowCard : la carte d'une analyse dans l'historique (un produit scanné
 * sans l'avoir ouvert a la sienne, plus légère : `ScannedRowCard`).
 *
 * Affiche :
 *  - l'IMAGE produit à gauche (résolue via EAN = source de vérité, fallback
 *    placeholder si le produit n'a pas d'image) ;
 *  - le titre (nom > product_label > fallback) + chip catégorie + CTA promesse ;
 *  - à droite : un ANNEAU de proportion des ingrédients (vert/jaune/orange/rouge)
 *    juste au-dessus du favori (signet) et du kebab (•••). Une analyse ancienne
 *    arrive sans ses ingrédients (`counts` null) : 5 étoiles remplacent l'anneau.
 *
 * En mode sélection (comparaison), la carte devient un toggle avec coche, image
 * compacte + titre.
 *
 * Les actions reçoivent l'analyse en paramètre : l'écran passe toujours les mêmes
 * fonctions, et `memo` évite de redessiner toute la liste à chaque lettre tapée.
 */

import { memo, useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Image } from 'expo-image'
import Svg, { Circle, G } from 'react-native-svg'

import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { WhiteCard } from '@/components/design/WhiteCard'
import { HistoryStars } from '@/components/history/HistoryStars'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import type { ColorCounts, HistoryItem } from '@/lib/history/analysisItem'
import { getProductImage } from '@/lib/storage/productImageCache'

interface Props {
  item: HistoryItem
  selectMode: boolean
  selected: boolean
  onOpen: (item: HistoryItem) => void
  onToggleSelect: (item: HistoryItem) => void
  onOpenActions: (item: HistoryItem) => void
  onAnalysePromesse: (item: HistoryItem) => void
  onToggleFavori: (item: HistoryItem) => void
}

const RING_ORDER = ['vert', 'jaune', 'orange', 'rouge'] as const

/** Anneau plein (donut) montrant la proportion des ingrédients par couleur. */
const ProportionRing = memo(function ProportionRing({
  counts,
  size = 40,
  stroke = 7,
}: {
  counts: ColorCounts
  size?: number
  stroke?: number
}) {
  const total = counts.vert + counts.jaune + counts.orange + counts.rouge
  const r = (size - stroke) / 2
  const circ = 2 * Math.PI * r
  const cx = size / 2
  const cy = size / 2

  const segments: { key: (typeof RING_ORDER)[number]; frac: number; offset: number }[] = []
  if (total > 0) {
    let acc = 0
    for (const k of RING_ORDER) {
      const v = counts[k]
      if (v <= 0) continue
      const frac = v / total
      segments.push({ key: k, frac, offset: acc })
      acc += frac
    }
  }

  return (
    <Svg width={size} height={size}>
      <G rotation={-90} originX={cx} originY={cy}>
        {/* Piste de fond */}
        <Circle cx={cx} cy={cy} r={r} stroke={colors.spectrum.empty} strokeWidth={stroke} fill="none" />
        {segments.map((s) => (
          <Circle
            key={s.key}
            cx={cx}
            cy={cy}
            r={r}
            stroke={colors.spectrum[s.key]}
            strokeWidth={stroke}
            fill="none"
            strokeDasharray={`${s.frac * circ} ${circ - s.frac * circ}`}
            strokeDashoffset={-s.offset * circ}
            strokeLinecap="butt"
          />
        ))}
      </G>
    </Svg>
  )
})

/**
 * Image produit : la requête historique a déjà résolu `item.imageUrl` en lot
 * (par EAN, source de vérité). On retombe sur le cache local uniquement pour les
 * produits hors catalogue (coller-lien / photo) dont l'image a été stockée à
 * l'analyse.
 */
function useProductImage(item: HistoryItem): string | null {
  const [url, setUrl] = useState<string | null>(item.imageUrl ?? null)
  useEffect(() => {
    if (item.imageUrl) {
      setUrl(item.imageUrl)
      return
    }
    let cancelled = false
    void getProductImage(item.id).then((cached) => {
      if (!cancelled && cached) setUrl(cached)
    })
    return () => {
      cancelled = true
    }
  }, [item.id, item.imageUrl])
  return url
}

function ProductThumb({
  url,
  width,
  iconSize,
  flush = false,
}: {
  url: string | null
  width: number
  iconSize: number
  /** Collée aux bords haut/bas/gauche de la carte (sans liseré). */
  flush?: boolean
}) {
  return (
    // Largeur fixe, hauteur étirée sur toute la carte (portrait, pas carré).
    <View style={[styles.thumb, flush && styles.thumbFlush, { width }]}>
      {url ? (
        <Image
          source={{ uri: url }}
          style={styles.thumbImg}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={150}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Ionicons name="image-outline" size={iconSize} color={colors.inkLight} />
      )}
    </View>
  )
}

export const HistoryRowCard = memo(function HistoryRowCard({
  item,
  selectMode,
  selected,
  onOpen,
  onToggleSelect,
  onOpenActions,
  onAnalysePromesse,
  onToggleFavori,
}: Props) {
  const imageUrl = useProductImage(item)
  // Analyse ancienne, lue sans ses ingrédients : des étoiles au lieu de l'anneau.
  const stars = item.counts ? null : <HistoryStars score={item.score} style={styles.stars} />

  if (selectMode) {
    return (
      <WhiteCard
        onPress={() => onToggleSelect(item)}
        padding={spacing.base}
        borderRadius={radius.lg}
        style={selected ? styles.cardSelected : undefined}
      >
        <View style={styles.row}>
          <View style={[styles.checkbox, selected && styles.checkboxOn]}>
            {selected && <Ionicons name="checkmark" size={14} color={colors.surface} />}
          </View>
          <ProductThumb url={imageUrl} width={52} iconSize={20} />
          <View style={styles.main}>
            <Text style={styles.title} numberOfLines={2}>
              {item.title}
            </Text>
            {stars}
          </View>
          {item.counts ? (
            <View style={styles.selfCenter}>
              <ProportionRing counts={item.counts} size={36} stroke={6} />
            </View>
          ) : null}
        </View>
      </WhiteCard>
    )
  }

  const hasCoherence = Boolean(item.latestCoherenceId)
  // Déjà fait : discret. À faire : le rose des actions.
  const promesseTint = hasCoherence ? colors.inkMuted : colors.roseDeep

  return (
    <WhiteCard onPress={() => onOpen(item)} padding={spacing.base} borderRadius={radius.lg}>
      <View style={styles.row}>
        <ProductThumb url={imageUrl} width={64} iconSize={24} flush />

        <View style={styles.main}>
          <Text style={styles.title} numberOfLines={2}>
            {item.title}
          </Text>
          {item.category ? (
            <Text style={styles.subtitle} numberOfLines={1}>
              {item.category}
            </Text>
          ) : null}
          {stars}

          <Pressable
            onPress={() => onAnalysePromesse(item)}
            style={[styles.promesseCta, { borderColor: promesseTint }]}
            accessibilityRole="button"
          >
            <Ionicons name="sparkles" size={12} color={promesseTint} />
            <Text style={[styles.promesseText, { color: promesseTint }]}>
              {hasCoherence ? "Voir l'analyse de la promesse" : 'Analyser la promesse'}
            </Text>
          </Pressable>
        </View>

        {/* Colonne de droite : anneau de proportion au-dessus du favori + kebab. */}
        <View style={styles.rightCol}>
          {item.counts ? <ProportionRing counts={item.counts} size={44} stroke={8} /> : null}
          <View style={styles.actions}>
            <Pressable
              onPress={() => onToggleFavori(item)}
              haptic="selection"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 0 }}
              style={styles.kebab}
              accessibilityRole="button"
              accessibilityLabel={item.favori ? 'Retirer des favoris' : 'Ajouter aux favoris'}
            >
              <Ionicons
                name={item.favori ? 'bookmark' : 'bookmark-outline'}
                size={18}
                color={item.favori ? colors.rose : colors.inkMuted}
              />
            </Pressable>
            <Pressable
              onPress={() => onOpenActions(item)}
              hitSlop={{ top: 8, bottom: 8, left: 0, right: 8 }}
              style={styles.kebab}
              accessibilityRole="button"
              accessibilityLabel="Plus d'actions"
            >
              <Ionicons name="ellipsis-vertical" size={18} color={colors.inkMuted} />
            </Pressable>
          </View>
        </View>
      </View>
    </WhiteCard>
  )
})

const styles = StyleSheet.create({
  cardSelected: { borderWidth: 2, borderColor: colors.ink },
  // 'stretch' : l'image (thumb) épouse toute la hauteur de la carte.
  // 'minHeight' : hauteur commune → toutes les cartes ont la même taille quel
  // que soit le contenu (texte 1 ou 2 lignes) ou l'image.
  row: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.md, minHeight: 90 },
  thumb: {
    position: 'relative',
    borderRadius: radius.md,
    backgroundColor: colors.gray100,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    // Déborde dans le padding de la carte (16) pour ne laisser qu'un petit
    // liseré (~6px) haut/bas/gauche → l'image occupe ~90% de la hauteur.
    marginVertical: -10,
    marginLeft: -10,
    minHeight: 56,
    flexShrink: 0,
  },
  // Carte normale : l'image annule TOUTE la padding (spacing.base) en haut, en
  // bas et à gauche → bord à bord, coins gauches arrondis comme la carte.
  // (Pas en mode sélection : la case à cocher est à sa gauche.)
  thumbFlush: {
    marginVertical: -spacing.base,
    marginLeft: -spacing.base,
    borderRadius: 0,
    borderTopLeftRadius: radius.lg,
    borderBottomLeftRadius: radius.lg,
  },
  // Image en position absolue : elle remplit la hauteur définie par la colonne
  // texte (via 'stretch') SANS que sa taille intrinsèque ne gonfle la carte.
  thumbImg: { ...StyleSheet.absoluteFillObject },
  selfCenter: { alignSelf: 'center' },
  main: { flex: 1, minWidth: 0, alignSelf: 'center' },
  title: { ...typography.bodySemiBold, color: colors.ink },
  subtitle: { ...typography.xs, color: colors.inkMuted, marginTop: 2 },
  stars: { marginTop: 6 },
  // Anneau (44 px) poussé vers le bord droit : la colonne mord sur le padding de
  // la carte, il reste ~8 px jusqu'au bord.
  rightCol: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginRight: -spacing.sm,
  },
  // Signet + kebab tiennent dans la largeur de l'anneau (2 x 22 = 44 px), centrés
  // dessous. Les zones de tap débordent via hitSlop, sans se chevaucher entre elles.
  actions: { flexDirection: 'row', alignItems: 'center' },
  kebab: {
    width: 22,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.inkLight,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  checkboxOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  promesseCta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    borderWidth: 1,
    backgroundColor: 'transparent',
    marginTop: spacing.sm,
  },
  promesseText: { ...typography.xsSemiBold, fontSize: 10 },
})
