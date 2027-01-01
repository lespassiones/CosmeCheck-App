/**
 * Un produit de l'historique, analysé ou seulement scanné : une carte blanche à lui seul
 * (Brian, 01/01/2027). Les autres listes gardent leurs lignes collées (`ProductLine`).
 *
 * La photo remplit la gauche, avec le score « pour toi » une fois vérifié. Sous le nom, sur
 * une même ligne : les étoiles, puis la promesse. Le « ⋮ » reste au milieu du bord droit ;
 * sa zone s'arrête au-dessus du bouton, qui passe dessous.
 *
 * L'écran passe toujours les mêmes fonctions, et `memo` évite de redessiner toute la
 * liste à chaque lettre tapée.
 */
import { memo, useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { LINE_PHOTO, LinePhoto } from '@/components/design/LinePhoto'
import { HistoryStars, starsLabel } from '@/components/history/HistoryStars'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import type { HistoryItem } from '@/lib/history/analysisItem'
import { PROMISE_SIDES, promiseLabel } from '@/lib/history/promiseLabel'
import type { HistoryEntry } from '@/lib/history/timeline'
import { getProductImage } from '@/lib/storage/productImageCache'

interface Props {
  entry: HistoryEntry<HistoryItem>
  /** Son score « pour toi ». `null` : pas vérifié. */
  score: number | null
  /** Première carte de sa journée : rien au-dessus. */
  first: boolean
  /** On choisit des produits : une coche à la place du menu. `undefined` : on ne choisit pas. */
  selected?: boolean
  opening: boolean
  onPress: (entry: HistoryEntry<HistoryItem>) => void
  onMore?: (item: HistoryItem) => void
  /** Vérifie sa promesse, ou la revoit. */
  onPromise?: (item: HistoryItem) => void
}

/** Un produit hors catalogue (lien collé, photo) garde la photo trouvée à l'analyse. */
function usePhoto(entry: HistoryEntry<HistoryItem>): string | null {
  const known = entry.kind === 'scan' ? entry.product.imageUrl : entry.item.imageUrl
  const ask = entry.kind === 'analysis' && !known ? entry.item.id : null
  const [kept, setKept] = useState<string | null>(null)
  useEffect(() => {
    if (!ask) return
    let here = true
    void getProductImage(ask).then((url) => {
      if (here && url) setKept(url)
    })
    return () => {
      here = false
    }
  }, [ask])
  return known ?? kept
}

export const HistoryLine = memo(function HistoryLine({
  entry,
  score,
  first,
  selected,
  opening,
  onPress,
  onMore,
  onPromise,
}: Props) {
  const photo = usePhoto(entry)
  const { width, fontScale } = useWindowDimensions()
  const item = entry.kind === 'analysis' ? entry.item : null
  const brand = item ? item.brand : entry.kind === 'scan' ? entry.product.brand : null
  const name = entry.kind === 'scan' ? entry.product.name : entry.item.title
  const choosing = selected !== undefined
  const menu = item && onMore ? () => onMore(item) : undefined
  const promise = item && onPromise ? () => onPromise(item) : undefined
  const promised = Boolean(item?.latestCoherenceId)
  const promiseSays = promised ? 'Revoir sa promesse' : 'Analyser la promesse'
  const tint = promised ? colors.inkMuted : colors.roseDeep
  const mine = score === null ? null : `${score} sur 100 pour toi`
  return (
    <View style={[styles.card, !first && styles.spaced]}>
      <Pressable
        onPress={() => onPress(entry)}
        haptic={choosing ? 'selection' : undefined}
        style={styles.open}
        accessibilityRole={choosing ? 'checkbox' : 'button'}
        accessibilityLabel={[brand, name, mine, starsLabel(entry.score)].filter(Boolean).join(', ')}
        accessibilityState={{ busy: opening, ...(choosing ? { checked: selected } : {}) }}
        // Un lecteur d'écran lit la carte d'une traite : la promesse y est aussi, comme un geste.
        accessibilityActions={promise ? [{ name: 'promise', label: promiseSays }] : undefined}
        onAccessibilityAction={promise}
      >
        <View style={styles.photo}>
          <LinePhoto imageUrl={photo} score={score} />
        </View>
        <View style={styles.texts}>
          <View style={[styles.title, menu && styles.titleMenu]}>
            {brand ? (
              <Text style={styles.brand} numberOfLines={1}>
                {brand}
              </Text>
            ) : null}
            <Text style={styles.name} numberOfLines={2}>
              {name}
            </Text>
          </View>
          <View style={[styles.foot, entry.score === null && styles.footWrap]}>
            <HistoryStars score={entry.score} style={styles.stars} />
            {promise ? (
              <Pressable
                onPress={promise}
                style={styles.promise}
                accessibilityRole="button"
                accessibilityLabel={`${promiseSays} : ${name}`}
              >
                <View style={[styles.pill, { borderColor: tint }]}>
                  <Text
                    style={[styles.promiseText, { color: tint }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.5}
                  >
                    {promiseLabel(width, fontScale, promised, entry.score !== null)}
                  </Text>
                </View>
              </Pressable>
            ) : null}
          </View>
        </View>
        {menu ? null : (
          <View style={styles.end}>
            {opening ? (
              <ActivityIndicator size="small" color={colors.rose} />
            ) : choosing ? (
              <View style={[styles.check, selected && styles.checkOn]}>
                {selected ? <Ionicons name="checkmark" size={16} color={colors.surface} /> : null}
              </View>
            ) : (
              <Ionicons name="chevron-forward" size={18} color={colors.inkLight} />
            )}
          </View>
        )}
      </Pressable>
      {menu ? (
        <Pressable
          onPress={menu}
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

/** La ligne des étoiles et de la promesse : une vraie zone de 44 points à toucher. */
const FOOT = 44
/** Ce qui reste sous elle. */
const UNDER = 5
/** Le « ⋮ » s'arrête juste au-dessus du bouton, et laisse autant de vide au-dessus de lui. */
const MORE_EDGE = 42

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  spaced: { marginTop: spacing.md },
  open: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: 106,
    paddingLeft: LINE_PHOTO + 14,
    paddingTop: 14,
    paddingBottom: UNDER,
  },
  // La photo seule est coupée aux coins : sur iPhone, couper la carte lui ôterait son ombre.
  photo: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: LINE_PHOTO,
    overflow: 'hidden',
    borderTopLeftRadius: radius.card,
    borderBottomLeftRadius: radius.card,
  },
  texts: { flex: 1, minWidth: 0 },
  title: { flexGrow: 1, justifyContent: 'center' },
  titleMenu: { paddingRight: 48 },
  brand: { ...typography.xsMedium, lineHeight: 17, color: colors.inkMuted },
  name: { fontFamily: fontFamilies.semiBold, fontSize: 16, lineHeight: 21, letterSpacing: -0.1, color: colors.ink },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: FOOT, marginTop: -3, paddingRight: 8 },
  // Sans note, des mots à la place des étoiles : trop longs, le bouton passe dessous.
  footWrap: { flexWrap: 'wrap', rowGap: 0 },
  stars: { alignSelf: 'center' },
  promise: { flexShrink: 1, minWidth: 0, minHeight: FOOT, justifyContent: 'center' },
  pill: {
    borderWidth: 1,
    borderRadius: radius.full,
    paddingHorizontal: PROMISE_SIDES / 2 - 1,
    paddingVertical: 4,
  },
  promiseText: { fontFamily: fontFamilies.semiBold, fontSize: 12, lineHeight: 17, textAlign: 'center' },
  // Largeur fixe : le texte ne bouge pas quand la flèche devient une attente.
  end: { width: 40, marginTop: -14, marginBottom: -UNDER, alignItems: 'center', justifyContent: 'center' },
  more: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: MORE_EDGE,
    width: 48,
    paddingTop: MORE_EDGE,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
