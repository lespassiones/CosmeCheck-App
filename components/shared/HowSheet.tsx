/**
 * « Comment je le sais ? » : la petite feuille sous le verdict et sous la réponse
 * d'une fiche. Elle dit d'où vient chaque phrase, avec la source qui s'ouvre.
 *
 * Les textes viennent de `lib/onboarding/promise.ts` (relus un par un : on décrit
 * une liste, jamais une marque).
 */
import { type FC } from 'react'
import { Linking, Modal, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { fontFamilies } from '@/constants/typography'
import { PressableScale } from '@/components/design/motion'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { HOW_DATE, HOW_KNOWN, HOW_LINK, HOW_LIST } from '@/lib/onboarding/promise'

export const HowSheet: FC<{
  visible: boolean
  onClose: () => void
  /** Source officielle, selon la promesse. Absente : la ligne ne s'affiche pas. */
  source: { label: string; url: string } | null
}> = ({ visible, onClose, source }) => {
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          haptic="none"
          pressScale={false}
          accessibilityRole="button"
          accessibilityLabel="Fermer"
        />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.base }]}>
          <View style={styles.handle} />
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <Text style={styles.title} accessibilityRole="header">
              {HOW_LINK}
            </Text>
            <Text style={styles.text}>{HOW_LIST}</Text>
            <Text style={styles.text}>{HOW_KNOWN}</Text>
            {source ? (
              <Pressable
                onPress={() => void Linking.openURL(source.url).catch(() => {})}
                accessibilityRole="link"
                accessibilityLabel={`Ouvrir la source : ${source.label}`}
                style={styles.source}
              >
                <Text style={styles.sourceText}>
                  Source : <Text style={styles.sourceLink}>{source.label}</Text>
                </Text>
                <Ionicons name="open-outline" size={18} color={colors.roseDeep} />
              </Pressable>
            ) : null}
            <Text style={styles.small}>{HOW_DATE}</Text>
          </ScrollView>
          <PressableScale
            style={styles.button}
            onPress={onClose}
            haptic="primary"
            accessibilityRole="button"
            accessibilityLabel="Compris"
          >
            <Text style={styles.buttonText}>Compris</Text>
          </PressableScale>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,23,42,0.45)' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    maxHeight: '88%',
    paddingTop: spacing.sm,
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.gray300,
    marginBottom: spacing.base,
  },
  scroll: { flexGrow: 0 },
  content: { paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: spacing.base },
  title: { fontFamily: fontFamilies.bold, fontSize: 23, lineHeight: 29, color: colors.ink },
  text: { fontFamily: fontFamilies.regular, fontSize: 15.5, lineHeight: 23, color: colors.ink },
  source: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 4 },
  sourceText: { flex: 1, fontFamily: fontFamilies.regular, fontSize: 14.5, lineHeight: 21, color: colors.inkMuted },
  sourceLink: { fontFamily: fontFamilies.semiBold, color: colors.roseDeep, textDecorationLine: 'underline' },
  small: { fontFamily: fontFamilies.regular, fontSize: 13.5, lineHeight: 19, color: colors.inkMuted },
  button: {
    marginHorizontal: spacing.lg,
    height: 52,
    borderRadius: 999,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontFamily: fontFamilies.semiBold, fontSize: 16.5, color: colors.surface },
})
