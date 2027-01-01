/**
 * Un produit en une ligne, le même partout : accueil, historique, routine, recherche.
 *
 * Devant, sa photo, qui remplit toute la gauche de la ligne (`LinePhoto`) ; derrière, sa
 * bande. Une seule note par ligne : son score « pour toi » posé en bas de la photo une fois
 * vérifié, sinon ses étoiles. La carte autour coupe ce qui dépasse de ses coins. Toute la ligne
 * s'ouvre d'un toucher ; le menu « ⋮ », quand il y en a un, a sa propre zone de 48 points.
 */
import { memo, type ReactNode } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { Band } from '@/components/design/Band'
import { LINE_PHOTO, LinePhoto } from '@/components/design/LinePhoto'
import { HistoryStars, starsLabel } from '@/components/history/HistoryStars'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import type { BandTone } from '@/lib/analysis/band'

/** La plus petite ligne : une marque, un nom, sa note. */
const LINE_MIN = 88
/** Le lien a une vraie zone de 44 points, jusqu'au bord de la ligne. */
const LINK_ZONE = { top: 10, bottom: 14, left: 10, right: 16 }

interface Props {
  brand: string | null
  name: string
  imageUrl: string | null
  /** Note de sa composition, sur 20. `undefined` : cet écran n'en parle pas. */
  rating?: number | null
  /** Son score « pour toi », sur 100. Il remplace les étoiles. */
  score?: number | null
  /** Sa liste en couleurs. `null` : pas lue, pas de bande. */
  band?: readonly BandTone[] | null
  /** Un mot de plus sous le nom : « Matin et soir ». */
  detail?: string | null
  onPress: () => void
  /** Ouvre son menu. Sans lui, une simple flèche. */
  onMore?: () => void
  /** Choix de produits à comparer : une coche à la place de la flèche. */
  selected?: boolean
  /** Sa fiche est en train de s'ouvrir. */
  busy?: boolean
  disabled?: boolean
  /** À la place de la flèche. */
  end?: ReactNode
  /** Un lien au bout des étoiles, à la place de la bande et de la flèche : « Voir mon score ». */
  link?: { label: string; onPress: () => void }
  /** Ce que fait le toucher quand il n'ouvre pas la fiche : « Ajouter », pour un lecteur d'écran. */
  does?: string
  /** Un trait au-dessus : toutes les lignes d'une carte, sauf la première. */
  divided?: boolean
}

export const ProductLine = memo(function ProductLine({
  brand,
  name,
  imageUrl,
  rating,
  score = null,
  band = null,
  detail = null,
  onPress,
  onMore,
  selected,
  busy = false,
  disabled = false,
  end,
  link,
  does,
  divided = false,
}: Props) {
  const choosing = selected !== undefined
  const note = score !== null ? `${score} sur 100 pour toi` : rating === undefined ? null : starsLabel(rating)
  const stars = score === null && rating !== undefined
  return (
    <View style={[styles.line, divided && styles.divided]}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        haptic={choosing ? 'selection' : undefined}
        style={styles.open}
        accessibilityRole={choosing ? 'checkbox' : 'button'}
        accessibilityLabel={[does, brand, name, detail, note].filter(Boolean).join(', ')}
        accessibilityState={{ busy, disabled, ...(choosing ? { checked: selected } : {}) }}
        // Un lecteur d'écran lit la ligne d'une traite : le lien y est aussi, comme un geste.
        accessibilityActions={link ? [{ name: 'link', label: link.label }] : undefined}
        onAccessibilityAction={link ? link.onPress : undefined}
      >
        <LinePhoto imageUrl={imageUrl} score={score} />
        <View style={[styles.texts, link && styles.textsLink]}>
          {brand ? (
            <Text style={styles.brand} numberOfLines={1}>
              {brand}
            </Text>
          ) : null}
          <Text style={styles.name} numberOfLines={2}>
            {name}
          </Text>
          {detail ? (
            <Text style={styles.detail} numberOfLines={1}>
              {detail}
            </Text>
          ) : null}
          {stars || band || link ? (
            <View style={[styles.foot, link && styles.footLink]}>
              {stars ? <HistoryStars score={rating ?? null} style={styles.stars} /> : null}
              {link ? (
                <Pressable
                  onPress={link.onPress}
                  disabled={disabled || busy}
                  hitSlop={LINK_ZONE}
                  style={styles.link}
                  accessibilityRole="link"
                  accessibilityLabel={`${link.label} : ${name}`}
                >
                  <Text style={styles.linkText}>{link.label}</Text>
                  {busy ? (
                    <ActivityIndicator size={16} color={colors.verify} />
                  ) : (
                    <Ionicons name="chevron-forward" size={16} color={colors.verify} />
                  )}
                </Pressable>
              ) : band ? (
                <Band band={band} style={styles.band} silent />
              ) : null}
            </View>
          ) : null}
        </View>
        {onMore || link ? null : (
          <View style={styles.end}>
            {busy ? (
              <ActivityIndicator size="small" color={colors.rose} />
            ) : choosing ? (
              <View style={[styles.check, selected && styles.checkOn]}>
                {selected ? <Ionicons name="checkmark" size={16} color={colors.surface} /> : null}
              </View>
            ) : (
              (end ?? <Ionicons name="chevron-forward" size={18} color={colors.inkLight} />)
            )}
          </View>
        )}
      </Pressable>
      {onMore ? (
        <Pressable
          onPress={onMore}
          style={styles.more}
          accessibilityRole="button"
          accessibilityLabel={`Plus de choix pour ${name}`}
        >
          <Ionicons name="ellipsis-vertical" size={18} color={colors.inkMuted} />
        </Pressable>
      ) : null}
    </View>
  )
})

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'stretch' },
  divided: { borderTopWidth: 1, borderTopColor: colors.borderMuted },
  open: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: LINE_MIN,
    paddingLeft: LINE_PHOTO + 14,
    paddingVertical: 14,
  },
  texts: { flex: 1, minWidth: 0 },
  brand: { ...typography.xsMedium, lineHeight: 17, color: colors.inkMuted },
  name: { fontFamily: fontFamilies.semiBold, fontSize: 16, lineHeight: 21, letterSpacing: -0.1, color: colors.ink },
  detail: { ...typography.xs, color: colors.inkMuted, marginTop: 1 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  stars: { alignSelf: 'center' },
  band: { flex: 1 },
  // Le lien suit les étoiles, jamais au bord droit : la bulle de Perle s'y pose. Trop étroit, il passe dessous.
  textsLink: { paddingRight: spacing.base },
  footLink: { flexWrap: 'wrap', columnGap: 12, rowGap: 4, marginTop: 4 },
  link: { minHeight: 20, flexDirection: 'row', alignItems: 'center', gap: 2 },
  linkText: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.verify },
  // Largeur fixe : le texte ne bouge pas quand la flèche devient une attente.
  end: { width: 40, alignItems: 'center', justifyContent: 'center' },
  more: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.gray300,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.rose, borderColor: colors.rose },
})
