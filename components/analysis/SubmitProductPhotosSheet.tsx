/**
 * SubmitProductPhotosSheet — modale « Ajouter une photo de ce produit ».
 *
 * Reformulation de « Envoyer de nouvelles photos ». N'apparaît que lorsque le
 * produit analysé n'a pas d'image. L'utilisateur peut joindre 1 OU 2 photos
 * (caméra ou galerie) ; elles sont compressées en WebP, envoyées dans le bucket
 * et mises en file de modération (catalog_photo_submissions). Un admin les
 * valide ensuite côté web → la photo retenue devient l'image du produit.
 */
import { useState, type FC } from 'react'
import { Alert, Modal, StyleSheet, Text, View } from 'react-native'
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
import { submitProductPhotos } from '@/lib/productTools/photoSubmission'

interface Props {
  visible: boolean
  onClose: () => void
  productEan: string | null
  brand: string | null
  productName: string | null
  category: string | null
}

type Phase = 'form' | 'sending' | 'done' | 'error'

export const SubmitProductPhotosSheet: FC<Props> = ({
  visible,
  onClose,
  productEan,
  brand,
  productName,
  category,
}) => {
  const [uris, setUris] = useState<string[]>([])
  const [phase, setPhase] = useState<Phase>('form')

  function reset() {
    setUris([])
    setPhase('form')
  }

  function handleClose() {
    reset()
    onClose()
  }

  async function pickFromCamera() {
    const perm = await ImagePicker.requestCameraPermissionsAsync()
    if (!perm.granted) {
      Alert.alert(
        'Caméra non autorisée',
        "Autorise l'accès à la caméra dans les réglages pour ajouter une photo.",
      )
      return
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 1 })
    if (!result.canceled && result.assets[0]) {
      setUris((prev) => [...prev, result.assets[0].uri].slice(0, 2))
    }
  }

  async function pickFromLibrary() {
    const result = await ImagePicker.launchImageLibraryAsync({
      quality: 1,
      mediaTypes: ['images'],
    })
    if (!result.canceled && result.assets[0]) {
      setUris((prev) => [...prev, result.assets[0].uri].slice(0, 2))
    }
  }

  function addPhoto() {
    Alert.alert('Ajouter une photo', undefined, [
      { text: 'Prendre une photo', onPress: () => void pickFromCamera() },
      { text: 'Choisir dans la galerie', onPress: () => void pickFromLibrary() },
      { text: 'Annuler', style: 'cancel' },
    ])
  }

  function removePhoto(index: number) {
    setUris((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleSend() {
    if (uris.length === 0) return
    setPhase('sending')
    const res = await submitProductPhotos({
      ean: productEan,
      brand,
      name: productName,
      category,
      localUris: uris,
    })
    setPhase(res.ok ? 'done' : 'error')
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <SafeAreaView style={styles.safe}>
        <PaperGrain />
        <SheetTop title="Ajouter une photo" onClose={handleClose} />

        {phase === 'done' ? (
          <SheetDone
            title="Merci !"
            text="On vérifie ta photo avant de l'afficher. Grâce à toi, ce produit se reconnaîtra plus vite."
            onClose={handleClose}
          />
        ) : (
          <View style={styles.body}>
            <Text style={styles.intro}>
              {productName ? `Photographie « ${productName} » de face, bien net.` : "L'emballage de face, bien net."}
            </Text>

            <View style={styles.slots}>
              {[0, 1].map((i) => {
                const uri = uris[i]
                if (uri) {
                  return (
                    <View key={i} style={styles.slot}>
                      <Image source={{ uri }} style={styles.slotImage} contentFit="cover" />
                      <Pressable
                        style={styles.slotRemove}
                        onPress={() => removePhoto(i)}
                        haptic="warning"
                        accessibilityRole="button"
                        accessibilityLabel="Retirer la photo"
                      >
                        <View style={styles.cross}>
                          <Ionicons name="close" size={18} color={colors.surface} />
                        </View>
                      </Pressable>
                    </View>
                  )
                }
                // La deuxième case n'apparaît qu'une fois la première photo prise.
                if (i > uris.length) return <View key={i} style={styles.slot} />
                return (
                  <Pressable
                    key={i}
                    style={[styles.slot, styles.slotEmpty]}
                    onPress={addPhoto}
                    disabled={phase === 'sending'}
                    accessibilityRole="button"
                    accessibilityLabel={i === 0 ? 'Ajouter une photo' : 'Ajouter une deuxième photo'}
                  >
                    <Ionicons name="camera-outline" size={28} color={colors.roseDeep} />
                    <Text style={styles.slotEmptyText}>{i === 0 ? 'Ajouter' : 'Une autre ?'}</Text>
                  </Pressable>
                )
              })}
            </View>

            {phase === 'error' ? (
              <Text style={styles.error}>L'envoi a échoué. Vérifie ta connexion et réessaie.</Text>
            ) : null}

            <View style={styles.send}>
              <PrimaryButton
                label="Envoyer"
                onPress={() => void handleSend()}
                disabled={uris.length === 0}
                loading={phase === 'sending'}
              />
            </View>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1, padding: spacing.base, paddingTop: spacing.xs, gap: spacing.lg },
  intro: { ...typography.small, color: colors.inkMuted },
  // Deux cases de même largeur, quel que soit le téléphone.
  slots: { flexDirection: 'row', gap: spacing.md },
  slot: { flex: 1, aspectRatio: 1, maxWidth: 220, borderRadius: radius.card, overflow: 'hidden' },
  slotImage: { width: '100%', height: '100%' },
  slotRemove: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cross: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotEmpty: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.gray300,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  slotEmptyText: { ...typography.smallSemiBold, color: colors.roseDeep },
  error: { ...typography.smallMedium, color: colors.rating.rouge.text },
  send: { marginTop: 'auto' },
})
