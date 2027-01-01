/**
 * ContributeProductSheet — « Ajouter ce produit » après un scan d'un produit
 * ABSENT du catalogue. L'utilisateur aide à référencer le produit en 2 photos :
 *   1. le DEVANT du produit (en main),
 *   2. la LISTE DES INGRÉDIENTS au dos (bien nette → lue par OCR côté admin).
 * + un nom facultatif. On a déjà le code-barres (scan). Rien n'est publié ici :
 * un admin valide, lance l'OCR + le calcul, puis publie (catalog_photo_submissions).
 *
 * Réutilise submitProductPhotos (hiRes pour la photo ingrédients). Gratuit.
 */
import { type FC, useState } from 'react'
import { Alert, Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'
import * as ImagePicker from 'expo-image-picker'

import { PaperGrain } from '@/components/design/PaperGrain'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { SheetDone, SheetTop } from '@/components/shared/SheetParts'
import { colors } from '@/constants/colors'
import { radius, spacing } from '@/constants/spacing'
import { typography } from '@/constants/typography'
import { keyboardPadding, useKeyboardAwareScroll } from '@/hooks/useKeyboardHeight'
import { submitProductPhotos } from '@/lib/productTools/photoSubmission'

interface Props {
  visible: boolean
  onClose: () => void
  ean: string
}

type Phase = 'form' | 'sending' | 'done' | 'error'

export const ContributeProductSheet: FC<Props> = ({ visible, onClose, ean }) => {
  const [frontUri, setFrontUri] = useState<string | null>(null)
  const [ingUri, setIngUri] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [phase, setPhase] = useState<Phase>('form')
  const { scrollRef, keyboardHeight, onScroll, onContentSizeChange } = useKeyboardAwareScroll(88)

  function reset() {
    setFrontUri(null)
    setIngUri(null)
    setName('')
    setPhase('form')
  }
  function handleClose() {
    reset()
    onClose()
  }

  async function pick(setter: (uri: string) => void) {
    Alert.alert('Ajouter une photo', undefined, [
      {
        text: 'Prendre une photo',
        onPress: async () => {
          const perm = await ImagePicker.requestCameraPermissionsAsync()
          if (!perm.granted) {
            Alert.alert('Caméra non autorisée', "Autorise l'accès à la caméra dans les réglages.")
            return
          }
          const r = await ImagePicker.launchCameraAsync({ quality: 1 })
          if (!r.canceled && r.assets[0]) setter(r.assets[0].uri)
        },
      },
      {
        text: 'Choisir dans la galerie',
        onPress: async () => {
          const r = await ImagePicker.launchImageLibraryAsync({ quality: 1, mediaTypes: ['images'] })
          if (!r.canceled && r.assets[0]) setter(r.assets[0].uri)
        },
      },
      { text: 'Annuler', style: 'cancel' },
    ])
  }

  async function handleSend() {
    if (!frontUri || !ingUri) return
    setPhase('sending')
    const res = await submitProductPhotos({
      ean,
      brand: null,
      name: name.trim() || null,
      category: null,
      localUris: [frontUri, ingUri],
      hiRes: true,
    })
    setPhase(res.ok ? 'done' : 'error')
  }

  const sending = phase === 'sending'

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={handleClose}>
      <SafeAreaView style={styles.safe}>
        <PaperGrain />
        <SheetTop title="Ajouter ce produit" onClose={handleClose} />

        {phase === 'done' ? (
          <SheetDone
            title="Merci !"
            text="On vérifie tes photos, puis on ajoute le produit. Tu aides toute la communauté."
            action="Terminé"
            onClose={handleClose}
          />
        ) : (
          <View style={[styles.fill, { paddingBottom: keyboardPadding(keyboardHeight, 0, true) }]}>
            <ScrollView
              ref={scrollRef}
              onScroll={onScroll}
              onContentSizeChange={onContentSizeChange}
              scrollEventThrottle={16}
              contentContainerStyle={styles.body}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.intro}>Prends 2 photos : on lira sa composition pour le noter.</Text>

              <PhotoSlot
                label="Le devant"
                hint="Bien cadré, avec son nom."
                icon="cube-outline"
                uri={frontUri}
                onPick={() => void pick(setFrontUri)}
                disabled={sending}
              />
              <PhotoSlot
                label="Les ingrédients, au dos"
                hint="La liste entière, bien nette."
                icon="list-outline"
                uri={ingUri}
                onPick={() => void pick(setIngUri)}
                disabled={sending}
              />

              <View>
                <Text style={styles.label}>Nom du produit (facultatif)</Text>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder="Crème hydratante visage"
                  placeholderTextColor={colors.inkLight}
                  selectionColor={colors.textSelection}
                  maxLength={120}
                  editable={!sending}
                  accessibilityLabel="Nom du produit, facultatif"
                />
              </View>

              {phase === 'error' ? (
                <Text style={styles.error}>L'envoi a échoué. Vérifie ta connexion et réessaie.</Text>
              ) : null}

              <PrimaryButton
                label="Envoyer"
                onPress={() => void handleSend()}
                disabled={!frontUri || !ingUri}
                loading={sending}
              />
            </ScrollView>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  )
}

/** Une photo à prendre : toute la ligne se touche, et une coche verte dit qu'elle est faite. */
const PhotoSlot: FC<{
  label: string
  hint: string
  icon: keyof typeof Ionicons.glyphMap
  uri: string | null
  onPick: () => void
  disabled: boolean
}> = ({ label, hint, icon, uri, onPick, disabled }) => (
  <Pressable
    onPress={onPick}
    disabled={disabled}
    style={styles.slot}
    accessibilityRole="button"
    accessibilityLabel={`${label}. ${uri ? 'Photo prise, toucher pour la changer' : hint}`}
  >
    {uri ? (
      <Image source={{ uri }} style={styles.thumb} contentFit="cover" />
    ) : (
      <View style={[styles.thumb, styles.thumbEmpty]}>
        <Ionicons name={icon} size={26} color={colors.inkLight} />
      </View>
    )}
    <View style={styles.slotTexts}>
      <Text style={styles.label}>{label}</Text>
      {uri ? null : <Text style={styles.hint}>{hint}</Text>}
      <Text style={styles.action}>{uri ? 'Changer la photo' : 'Prendre la photo'}</Text>
    </View>
    {uri ? <Ionicons name="checkmark-circle" size={24} color={colors.success} /> : null}
  </Pressable>
)

const THUMB = 80

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  fill: { flex: 1 },
  body: { padding: spacing.base, paddingTop: spacing.xs, gap: spacing.md },
  intro: { ...typography.small, color: colors.inkMuted },
  slot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: spacing.md,
    paddingRight: spacing.base,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.lg },
  thumbEmpty: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.gray300,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotTexts: { flex: 1, minWidth: 0, gap: 2 },
  label: { ...typography.smallSemiBold, color: colors.ink },
  hint: { ...typography.xs, color: colors.inkMuted },
  action: { ...typography.smallSemiBold, color: colors.roseDeep, marginTop: 2 },
  input: {
    ...typography.body,
    minHeight: 52,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
    color: colors.ink,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
  },
  error: { ...typography.smallMedium, color: colors.rating.rouge.text },
})
