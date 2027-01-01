/**
 * Les listes de réglages : un titre posé sur le papier, une carte, une ligne par réglage
 * (01/01/2027). Une ligne fait 56 de haut et se touche sur toute sa largeur, interrupteur
 * compris.
 */
import { Children, Fragment, type FC, type ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { SectionHead } from '@/components/design/SectionHead'
import { ToggleSwitch } from '@/components/design/ToggleSwitch'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { cardEdge } from '@/constants/shadows'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import type { HapticLevel } from '@/lib/pressFeedback'

/** Un titre, puis ses lignes dans une carte, séparées par un trait. */
export const SettingsGroup: FC<{ title?: string; children: ReactNode; note?: ReactNode }> = ({ title, children, note }) => {
  const rows = Children.toArray(children)
  return (
    <View>
      {title ? <SectionHead title={title} /> : null}
      <View style={styles.card}>
        {rows.map((row, i) => (
          <Fragment key={i}>
            {i > 0 ? <View style={styles.divider} /> : null}
            {row}
          </Fragment>
        ))}
      </View>
      {note}
    </View>
  )
}

interface RowProps {
  label: string
  icon?: ReactNode
  /** Une phrase courte sous le nom. */
  detail?: string
  /** Ce qui est réglé aujourd'hui, à droite. */
  value?: string
  onPress?: () => void
  haptic?: HapticLevel
  /** Quand le lecteur d'écran doit dire mieux que « nom, valeur ». */
  accessibilityLabel?: string
}

export const SettingsRow: FC<RowProps> = ({ label, icon, detail, value, onPress, haptic, accessibilityLabel }) => {
  const body = (
    <>
      {icon ? <View style={styles.icon}>{icon}</View> : null}
      <View style={value ? styles.textBeside : styles.text}>
        <Text style={styles.label}>{label}</Text>
        {detail ? <Text style={styles.detail}>{detail}</Text> : null}
      </View>
      {value ? (
        <Text style={styles.value} numberOfLines={2}>
          {value}
        </Text>
      ) : null}
      {onPress ? <Ionicons name="chevron-forward" size={18} color={colors.inkLight} /> : null}
    </>
  )
  const spoken = accessibilityLabel ?? [label, detail, value].filter(Boolean).join(', ')
  if (!onPress) {
    return (
      <View style={styles.row} accessible accessibilityLabel={spoken}>
        {body}
      </View>
    )
  }
  return (
    <Pressable
      onPress={onPress}
      haptic={haptic}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={spoken}
    >
      {body}
    </Pressable>
  )
}

/** Une ligne à interrupteur. Il montre, la ligne agit : une seule chose à toucher et à lire. */
export const SettingsSwitch: FC<{
  label: string
  icon?: ReactNode
  value: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
}> = ({ label, icon, value, onChange, disabled = false }) => (
  <Pressable
    onPress={() => onChange(!value)}
    disabled={disabled}
    haptic="selection"
    style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    accessibilityRole="switch"
    accessibilityState={{ checked: value, disabled }}
    accessibilityLabel={label}
  >
    {icon ? <View style={styles.icon}>{icon}</View> : null}
    <View style={styles.text}>
      <Text style={styles.label}>{label}</Text>
    </View>
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <ToggleSwitch value={value} onValueChange={onChange} disabled={disabled} />
    </View>
  </Pressable>
)

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, backgroundColor: colors.surface, overflow: 'hidden', ...cardEdge },
  divider: { height: 1, marginHorizontal: spacing.base, backgroundColor: colors.borderMuted },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
  },
  pressed: { backgroundColor: colors.gray50 },
  icon: { width: 24, alignItems: 'center' },
  text: { flex: 1, minWidth: 0 },
  // À côté d'une valeur : le nom reste entier, c'est la valeur qui passe à la ligne.
  textBeside: { flexGrow: 1, flexShrink: 0, maxWidth: '62%' },
  label: { ...typography.body, color: colors.ink },
  detail: { ...typography.xs, color: colors.inkMuted },
  value: { ...typography.small, flexShrink: 1, color: colors.inkMuted, textAlign: 'right' },
})
