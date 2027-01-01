/**
 * « Tes données restent à toi. » : l'accord santé.
 *
 * Depuis le 31/12/2026, il suit le verdict au lieu d'ouvrir le parcours : la
 * raison de le demander est à l'écran d'avant (« est-ce qu'il est fait pour
 * toi ? »). Dans la 1.0.10, 10 personnes sur 14 le passaient, sans avoir encore
 * rien vu. Raccourci le 01/01/2027 (retour de Brian : trop long, il faisait peur) :
 * trois lignes qui rassurent, puis l'IA. Les mots sont dans `lib/legal/consent.ts`.
 *
 * Consentement explicite aux données de santé (RGPD, articles 6.1.a et 9.2.a),
 * recueilli AVANT la première question sur la peau. Trois règles qui restent non
 * négociables :
 *   - la case n'est jamais pré-cochée, le bouton reste inerte sans elle ;
 *   - la phrase sur les IA est dans le PIED de l'écran, juste au-dessus de la case :
 *     toujours visible sans défiler, même sur un petit téléphone. La toucher ouvre sur
 *     place leurs noms (`_shared/aiClient.ts`) et le mot « santé », AVANT d'accepter
 *     (règle Apple 5.1.2 sur le partage avec une IA tierce) ;
 *   - le texte intégral reste lisible avant de cocher (« Tout lire en détail »).
 *
 * « Passer » vaut refus : le parcours continue sans aucune question de santé.
 */

import { useState, type FC } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated'
import { PaperGrain } from '@/components/design/PaperGrain'
import { EASE_OUT, fadeUp } from '@/components/onboarding/flow/motion'

import { colors } from '@/constants/colors'
import { fontFamilies } from '@/constants/typography'
import { LegalModal, type LegalDoc } from '@/components/legal/LegalModal'
import { ConsentDetails } from '@/components/consent/ConsentDetails'
import { CONSENT } from '@/lib/legal/consent'
import { CONSENT_VERSION } from '@/lib/legal/consentVersion'
import { phCapture } from '@/lib/analytics/posthog'
import { haptic } from '@/lib/haptics'
import { productPart, yours } from '@/lib/onboarding/product'
import { FLOW_MAX_WIDTH, GUTTER, PrimaryButton } from '@/components/onboarding/flow/ui'
import type { StepProps } from '@/components/onboarding/flow/types'

export const ConsentStep: FC<StepProps & { asSheet: boolean }> = ({ draft, update, next, asSheet }) => {
  const part = draft.scanned ? productPart(draft.scanned) : 'visage'
  return (
    <ConsentForm
      asSheet={asSheet}
      why={CONSENT.why(yours(part), Boolean(draft.scanned))}
      where="onboarding"
      onDecide={(granted) => {
        update({ consent: { granted, at: new Date().toISOString(), version: CONSENT_VERSION } })
        next()
      }}
    />
  )
}

const Line: FC<{ icon: keyof typeof Ionicons.glyphMap; text: string; rank: number }> = ({ icon, text, rank }) => (
  <Animated.View entering={fadeUp(200 + rank * 90)} style={styles.line}>
    <View style={styles.lineIcon}>
      <Ionicons name={icon} size={19} color={colors.rose} />
    </View>
    <Text style={styles.lineText}>{text}</Text>
  </Animated.View>
)

/** Le même accord, dans le parcours ou redemandé dans l'appli (`components/consent/ConsentSheet.tsx`). */
export const ConsentForm: FC<{
  /** À quoi servent les questions : « Quelques questions sur ta peau, pour… ». */
  why: string
  asSheet: boolean
  where: 'onboarding' | 'app'
  onDecide: (granted: boolean) => void
}> = ({ why, asSheet, where, onDecide }) => {
  const insets = useSafeAreaInsets()
  const [checked, setChecked] = useState(false)
  const [legalDoc, setLegalDoc] = useState<LegalDoc | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)

  const decide = (granted: boolean) => {
    phCapture('consent_answered', { granted, where })
    if (granted) haptic.success()
    else haptic.selection()
    onDecide(granted)
  }

  const toggle = () => {
    if (checked) haptic.selection()
    else haptic.select()
    setChecked((v) => !v)
  }

  const sheet = (
    <View style={[styles.sheet, asSheet ? styles.sheetFloating : styles.sheetFull]}>
      <ScrollView contentContainerStyle={styles.sheetScroll} showsVerticalScrollIndicator={false}>
        <View style={styles.topRow}>
          <Text style={styles.eyebrow}>{CONSENT.eyebrow}</Text>
          <Pressable
            onPress={() => decide(false)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Passer sans personnaliser"
          >
            <Text style={styles.skip}>Passer</Text>
          </Pressable>
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {CONSENT.title}
        </Text>
        <View style={styles.lines}>
          <Line icon="sparkles-outline" text={why} rank={0} />
          <Line icon="lock-closed-outline" text={CONSENT.never} rank={1} />
          <Line icon="refresh-outline" text={CONSENT.free} rank={2} />
        </View>
        <Pressable onPress={() => setDetailsOpen(true)} hitSlop={6} accessibilityRole="button" style={styles.detailsBtn}>
          <Ionicons name="document-text-outline" size={16} color={colors.rose} />
          <Text style={styles.detailsText}>{CONSENT.details}</Text>
        </Pressable>
        <Text style={styles.links}>
          <Text style={styles.link} onPress={() => setLegalDoc('privacy')} accessibilityRole="link">
            {CONSENT.privacy}
          </Text>
          {'  ·  '}
          <Text style={styles.link} onPress={() => setLegalDoc('cgu')} accessibilityRole="link">
            Conditions d'utilisation
          </Text>
        </Text>
      </ScrollView>

      <View style={[styles.sheetFooter, { paddingBottom: Math.max(insets.bottom, 12) + 4 }]}>
        <Pressable
          onPress={() => {
            haptic.selection()
            setMoreOpen((v) => !v)
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityState={{ expanded: moreOpen }}
          accessibilityLabel={`${CONSENT.ai} ${CONSENT.more}`}
        >
          <Text style={styles.ai}>
            {CONSENT.ai} <Text style={styles.more}>{CONSENT.more}</Text>
          </Text>
        </Pressable>
        {moreOpen ? (
          <ScrollView style={styles.moreScroll} contentContainerStyle={styles.moreBox}>
            <Text style={styles.moreText}>{CONSENT.names}</Text>
            <Text style={styles.moreText}>{CONSENT.health}</Text>
            <Text style={[styles.moreText, styles.link]} onPress={() => setLegalDoc('privacy')} accessibilityRole="link">
              {CONSENT.privacy}
            </Text>
          </ScrollView>
        ) : null}
        <Pressable
          onPress={toggle}
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          accessibilityLabel={CONSENT.box}
          style={styles.checkRow}
        >
          <View style={[styles.checkbox, checked && styles.checkboxOn]}>
            {/* Toujours là, sans animation d'entrée : elle se perdait, la case restait un carré rose. */}
            <Ionicons name="checkmark" size={19} color={colors.surface} style={checked ? undefined : styles.off} />
          </View>
          <Text style={styles.checkText}>{CONSENT.box}</Text>
        </Pressable>
        <PrimaryButton label="Continuer" iconRight="arrow-forward" onPress={() => decide(true)} disabled={!checked} />
        {/* Sa place est gardée : rien ne bouge sous le doigt quand la case se coche. */}
        <Text
          style={[styles.hint, checked && styles.off]}
          accessibilityElementsHidden={checked}
          importantForAccessibility={checked ? 'no-hide-descendants' : 'auto'}
        >
          {CONSENT.hint}
        </Text>
      </View>

      <LegalModal doc={legalDoc} onClose={() => setLegalDoc(null)} />
      <Modal
        visible={detailsOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setDetailsOpen(false)}
      >
        <SafeAreaView style={styles.detailsSafe} edges={['top', 'bottom']}>
          <PaperGrain />
          <View style={styles.detailsHead}>
            <Text style={styles.detailsTitle}>Tes données, en détail</Text>
            <Pressable
              onPress={() => setDetailsOpen(false)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Fermer"
              style={styles.detailsClose}
            >
              <Ionicons name="close" size={22} color={colors.ink} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.detailsScroll}>
            <ConsentDetails />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  )

  if (!asSheet) return sheet
  return (
    <Animated.View style={StyleSheet.absoluteFill} entering={FadeIn.duration(200)}>
      <View style={styles.backdrop} />
      <Animated.View style={styles.sheetHost} entering={SlideInDown.duration(380).easing(EASE_OUT)}>
        {sheet}
      </Animated.View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.scrim },
  sheetHost: { flex: 1, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, width: '100%', alignSelf: 'center' },
  sheetFloating: {
    maxHeight: '92%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxWidth: FLOW_MAX_WIDTH + GUTTER * 2,
  },
  sheetFull: { flex: 1, maxWidth: FLOW_MAX_WIDTH + GUTTER * 2 },
  sheetScroll: { paddingHorizontal: 22, paddingTop: 22, paddingBottom: 8 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { fontFamily: fontFamilies.semiBold, fontSize: 13, letterSpacing: 2, color: colors.rose },
  skip: { fontFamily: fontFamilies.medium, fontSize: 16, color: colors.inkMuted },
  title: {
    fontFamily: fontFamilies.bold,
    fontSize: 26,
    lineHeight: 31,
    letterSpacing: -0.5,
    color: colors.ink,
    marginTop: 10,
  },
  lines: { gap: 16, marginTop: 20 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  lineIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.roseSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lineText: { flex: 1, fontFamily: fontFamilies.regular, fontSize: 16, lineHeight: 22, color: colors.ink },
  detailsBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 18, paddingVertical: 4 },
  detailsText: { fontFamily: fontFamilies.semiBold, fontSize: 15, color: colors.rose },
  links: { fontFamily: fontFamilies.regular, fontSize: 13.5, color: colors.inkMuted, marginTop: 8, lineHeight: 20 },
  link: { color: colors.roseDeep, textDecorationLine: 'underline' },
  sheetFooter: {
    paddingHorizontal: 22,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 10,
    backgroundColor: colors.surface,
  },
  ai: { fontFamily: fontFamilies.regular, fontSize: 14.5, lineHeight: 20, color: colors.ink },
  more: { fontFamily: fontFamilies.semiBold, color: colors.roseDeep, textDecorationLine: 'underline' },
  // En très gros caractères, c'est elle qui défile : la case et le bouton restent à l'écran.
  moreScroll: { flexGrow: 0, maxHeight: 180, borderRadius: 12, backgroundColor: colors.roseSoft },
  moreBox: { gap: 4, paddingHorizontal: 12, paddingVertical: 10 },
  moreText: { fontFamily: fontFamilies.regular, fontSize: 13.5, lineHeight: 19, color: colors.ink },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: colors.gray300,
    alignItems: 'center',
    justifyContent: 'center',
  },
  off: { opacity: 0 },
  checkboxOn: { backgroundColor: colors.rose, borderColor: colors.rose },
  checkText: { flex: 1, fontFamily: fontFamilies.regular, fontSize: 14.5, lineHeight: 20, color: colors.ink },
  hint: { fontFamily: fontFamilies.regular, fontSize: 13.5, color: colors.inkMuted, textAlign: 'center' },

  detailsSafe: { flex: 1, backgroundColor: colors.bg },
  detailsHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: GUTTER,
    paddingVertical: 12,
  },
  detailsTitle: { fontFamily: fontFamilies.bold, fontSize: 20, color: colors.ink },
  detailsClose: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.gray100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailsScroll: { paddingHorizontal: GUTTER, paddingBottom: 32, maxWidth: FLOW_MAX_WIDTH, width: '100%', alignSelf: 'center' },
})
