/**
 * BottomTabBar : barre d'onglets COLLÉE en bas de l'écran (28/09/2026).
 *
 * Elle ne flotte plus : fond blanc sur toute la largeur, coins du haut arrondis
 * (24 px), une ombre légère vers le haut, et elle descend jusqu'au bord de l'écran
 * (la zone du geste système est incluse dans son fond). Les onglets restent
 * centrés sur 520 px au plus.
 *
 * 5 emplacements : Accueil · Routine · [Scan, bouton central surélevé] · Historique ·
 * Profil (Profil a remplacé Promesses le 28/09/2026 ; les promesses vivent dans
 * l'Historique). Perle est le bouton flottant à droite (`app/(tabs)/_layout.tsx`).
 *
 * Scan ouvre la caméra tout de suite (01/01/2027). Avant, une feuille demandait « Comment
 * veux-tu analyser ? » : une question et un toucher de trop devant le geste principal.
 * Ses deux autres réponses, chercher et coller, attendent sous la caméra.
 * L'item actif voit son icône se REMPLIR de rose (variante `filled` de
 * NavIcons, sans pastille autour) + label rose gras ; inactif = contour gris.
 */

import { type FC, useCallback, useMemo } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs'

import {
  ClockIcon,
  HomeIcon,
  LayersIcon,
  UserIcon,
} from '@/components/navigation/NavIcons'
import { ScanFAB } from '@/components/navigation/ScanFAB'
import { colors } from '@/constants/colors'
import { ROUTES } from '@/constants/routes'
import { floatingUp } from '@/constants/shadows'
import { typography } from '@/constants/typography'

type IconCmp = FC<{ size?: number; color?: string; filled?: boolean }>

/** Métadonnées d'affichage par nom de route (le fichier d'écran). */
const TAB_META: Record<string, { label: string; Icon: IconCmp }> = {
  index: { label: 'Accueil', Icon: HomeIcon },
  routine: { label: 'Routine', Icon: LayersIcon },
  history: { label: 'Historique', Icon: ClockIcon },
  profil: { label: 'Profil', Icon: UserIcon },
}

/** L'onglet où « Retour » ramène quand on ferme la caméra. */
const TAB_PATH: Record<string, string> = {
  index: ROUTES.TABS.HOME,
  routine: ROUTES.TABS.ROUTINE,
  history: ROUTES.TABS.HISTORY,
  profil: ROUTES.TABS.PROFIL,
}

// L'icône et son mot : rose quand l'onglet est ouvert, encre douce sinon.
const ACTIVE = colors.roseDeep
const INACTIVE = colors.inkMuted

/** Hauteur de la barre hors zone du geste système (le bouton flottant s'y cale). */
export const TAB_BAR_HEIGHT = 66
/** Bouton flottant Perle (Beauty Advisor), calé au-dessus de la barre. */
export const ADVISOR_FAB_SIZE = 56
export const ADVISOR_FAB_GAP = 16
/**
 * Marge basse d'un contenu d'onglet (à ajouter à insets.bottom) : barre +
 * bouton Perle + respiration, pour que la fin de chaque page puisse remonter
 * AU-DESSUS du bouton au lieu de rester cachée dessous.
 */
export const TAB_CONTENT_BOTTOM = TAB_BAR_HEIGHT + ADVISOR_FAB_GAP + ADVISOR_FAB_SIZE + 16

export const BottomTabBar: FC<BottomTabBarProps> = ({ state, navigation }) => {
  const insets = useSafeAreaInsets()

  const activeName = state.routes[state.index]?.name

  // Items normaux (sans le slot scan, inséré au centre).
  const items = useMemo(
    () => state.routes.filter((r) => r.name !== 'scan'),
    [state.routes],
  )

  const left = items.slice(0, 2)
  const right = items.slice(2)

  const renderTab = (routeName: string, routeKey: string) => {
    const meta = TAB_META[routeName]
    if (!meta) return null
    const focused = activeName === routeName
    const { Icon } = meta
    const tint = focused ? ACTIVE : INACTIVE

    const onPress = () => {
      Haptics.selectionAsync().catch(() => {})
      const event = navigation.emit({
        type: 'tabPress',
        target: routeKey,
        canPreventDefault: true,
      })
      if (!focused && !event.defaultPrevented) {
        navigation.navigate(routeName)
      }
    }

    return (
      <Pressable
        key={routeKey}
        accessibilityRole="button"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={meta.label}
        onPress={onPress}
        style={styles.tab}
        hitSlop={6}
      >
        {/* L'item actif : icône pleine, sans bloc coloré autour. */}
        <View style={styles.iconWrap}>
          <Icon size={22} color={tint} filled={focused} />
        </View>
        <Text
          allowFontScaling={false}
          style={[focused ? typography.tabLabelActive : typography.tabLabel, { color: tint }]}
        >
          {meta.label}
        </Text>
      </Pressable>
    )
  }

  const scanRoute = state.routes.find((r) => r.name === 'scan')
  const scanParams = scanRoute?.params as { mode?: string; returnTo?: string } | undefined
  const scanFocused = activeName === 'scan'
  const returnTo = (activeName && TAB_PATH[activeName]) || scanParams?.returnTo

  const openCamera = useCallback(
    () => navigation.navigate('scan', { mode: 'barcode', ...(returnTo ? { returnTo } : {}) }),
    [navigation, returnTo],
  )

  // La caméra prend tout l'écran : la barre se cache pendant le scan, et revient pour
  // chercher ou coller.
  if (scanFocused && (!scanParams?.mode || scanParams.mode === 'barcode')) return null

  return (
    <View style={[styles.container, { paddingBottom: Math.max(insets.bottom, 8) + 1 }]}>
      <View style={styles.centered} pointerEvents="box-none">
        <View style={styles.row}>
          {left.map((r) => renderTab(r.name, r.key))}
          {/* Réserve la place du bouton Scan central (il dépasse au-dessus). */}
          <View style={styles.fabGap} aria-hidden />
          {right.map((r) => renderTab(r.name, r.key))}
        </View>

        {/* Bouton central Scan, surélevé : il chevauche le haut de la barre. */}
        <View style={styles.fabLift} pointerEvents="box-none">
          <ScanFAB onPress={openCamera} focused={scanFocused} />
        </View>
      </View>
    </View>
  )
}

const BAR_ROW_HEIGHT = TAB_BAR_HEIGHT - 4
const BAR_MAX_WIDTH = 520

const styles = StyleSheet.create({
  // Collée au bas de l'écran, fond blanc jusqu'au bord (zone du geste incluse).
  container: {
    position: 'absolute',
    left: 0,
    right: 0,
    // Un pixel sous le bord : l'arrondi de certains écrans laissait voir la page dessous.
    bottom: -1,
    paddingTop: 4,
    backgroundColor: colors.surface,
    // Coins du haut arrondis ; le filet suit la courbe (haut + côtés).
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.border,
    // `boxShadow` (nouvelle architecture) suit les coins arrondis sur Android comme sur
    // iOS ; l'`elevation` d'Android, elle, ne projette presque rien vers le haut.
    ...floatingUp,
  },
  centered: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: BAR_MAX_WIDTH,
    alignItems: 'center',
  },
  row: {
    width: '100%',
    height: BAR_ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    paddingVertical: 4,
  },
  iconWrap: {
    height: 30,
    width: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabGap: {
    width: 64,
    height: 64,
  },
  // Le bouton central, débordant vers le haut de la barre.
  fabLift: {
    position: 'absolute',
    top: -26,
    alignSelf: 'center',
  },
})
