/**
 * « C'est quoi ? » : sur la fiche d'un produit dont on ne connaît pas le rayon (étiquette
 * photographiée, sans nom). Douze réponses, puis « Autre ». Un toucher suffit : la recherche
 * repart, et sa réponse reste dans son analyse (`lib/analysis/sayShelf.ts`). Aucune IA.
 */
import { useState, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies, typography } from '@/constants/typography'
import { phCapture } from '@/lib/analytics/posthog'
import { MORE_KINDS, type Kind } from '@/lib/catalog/kinds'
import { WHAT } from '@/lib/offer/words'

const Choice: FC<{ label: string; onPress: () => void }> = ({ label, onPress }) => (
  <Pressable onPress={onPress} accessibilityRole="button" style={styles.choice}>
    <Text style={styles.label}>{label}</Text>
  </Pressable>
)

export const WhatIsIt: FC<{ kinds: readonly Kind[]; onSay: (shelf: string) => void }> = ({ kinds, onSay }) => {
  const [more, setMore] = useState(false)
  const known = new Set(kinds.map((k) => k.shelf))
  const say = (kind: Kind, other: boolean) => {
    phCapture('product_kind_said', { other })
    onSay(kind.shelf)
  }
  return (
    <View style={styles.block}>
      <Text style={styles.title} accessibilityRole="header">{WHAT.title}</Text>
      <Text style={styles.sub}>{WHAT.sub}</Text>
      <View style={styles.choices}>
        {kinds.map((k) => (
          <Choice key={k.shelf} label={k.say} onPress={() => say(k, false)} />
        ))}
        {more ? (
          MORE_KINDS.filter((k) => !known.has(k.shelf)).map((k) => <Choice key={k.shelf} label={k.say} onPress={() => say(k, true)} />)
        ) : (
          <Choice label={WHAT.other} onPress={() => setMore(true)} />
        )}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  block: { alignItems: 'center', gap: 4 },
  title: { ...typography.cardTitle, color: colors.ink, textAlign: 'center' },
  sub: { fontFamily: fontFamilies.regular, fontSize: 15, lineHeight: 21, color: colors.inkMuted, textAlign: 'center' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: spacing.md },
  choice: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.gray200,
    backgroundColor: colors.surface,
  },
  label: { fontFamily: fontFamilies.semiBold, fontSize: 15, lineHeight: 20, color: colors.ink, textAlign: 'center' },
})
