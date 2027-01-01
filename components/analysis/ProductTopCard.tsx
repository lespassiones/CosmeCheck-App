/**
 * Le haut de la fiche : le produit, sa note, et ce qu'on peut en faire (01/01/2027).
 *
 * Une seule carte, avec le même en-tête et les mêmes étoiles que l'écran de verdict du
 * parcours. Avant : deux cartes, une marque en doré (l'or est réservé à Premium) et deux
 * boutons verts qui passaient devant la vraie question, « est-ce qu'il te va ? ».
 *
 * La photo s'agrandit d'un toucher ; sans photo, sa place sert à en ajouter une.
 */
import { useRef, useState, type FC } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Image } from 'expo-image'
import { Ionicons } from '@expo/vector-icons'

import { QuietButton } from '@/components/design/QuietButton'
import { WhiteCard } from '@/components/design/WhiteCard'
import { QualityStars } from '@/components/onboarding/flow/product'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { ImageViewerModal, type ViewerRect } from '@/components/shared/ImageViewerModal'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies } from '@/constants/typography'
import { scoreLabelFromScore } from '@/lib/analysis/scoreCap'
import { verdictToneFromScore } from '@/lib/essentiel/engine'

const PHOTO = 98
const PHOTO_RADIUS = 20

const firstUpper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

export const ProductTopCard: FC<{
  title: string
  brand: string | null
  category: string | null
  imageUrl: string | null
  /** Note sur 20 affichée, déjà plafonnée. `null` : produit sans note. */
  score: number | null
  inRoutine: boolean
  routineBusy: boolean
  onAddPhoto: () => void
  onPromise: () => void
  onRoutine: () => void
}> = ({ title, brand, category, imageUrl, score, inRoutine, routineBusy, onAddPhoto, onPromise, onRoutine }) => {
  const slot = useRef<View>(null)
  const [viewerOpen, setViewerOpen] = useState(false)
  const [origin, setOrigin] = useState<ViewerRect | null>(null)
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null)

  // La photo s'agrandit depuis sa vignette, qui est masquée pendant ce temps.
  const openViewer = () =>
    slot.current?.measureInWindow((x, y, width, height) => {
      setOrigin(width > 0 ? { x, y, width, height } : null)
      setViewerOpen(true)
    })

  return (
    <WhiteCard padding={spacing.lg}>
      <View style={styles.row}>
        <View ref={slot} collapsable={false} style={styles.photo}>
          {imageUrl ? (
            <Pressable
              onPress={openViewer}
              style={[styles.photoPress, viewerOpen && styles.hidden]}
              accessibilityRole="imagebutton"
              accessibilityLabel="Agrandir la photo du produit"
            >
              <Image
                source={{ uri: imageUrl }}
                style={styles.image}
                contentFit="contain"
                cachePolicy="memory-disk"
                transition={150}
                onLoad={(e) => setImageSize({ width: e.source.width, height: e.source.height })}
                accessibilityIgnoresInvertColors
              />
            </Pressable>
          ) : (
            <Pressable
              onPress={onAddPhoto}
              style={styles.photoPress}
              accessibilityRole="button"
              accessibilityLabel="Ajouter une photo de ce produit"
            >
              <Ionicons name="camera-outline" size={26} color={colors.inkLight} />
              <Text style={styles.addPhoto}>Ajouter{'\n'}une photo</Text>
            </Pressable>
          )}
        </View>
        <View style={styles.texts}>
          {brand ? <Text style={styles.small} numberOfLines={1}>{brand}</Text> : null}
          <Text style={styles.title} numberOfLines={3} accessibilityRole="header">{title}</Text>
          {category ? <Text style={styles.small} numberOfLines={1}>{firstUpper(category)}</Text> : null}
        </View>
      </View>

      {score !== null ? (
        <View style={styles.quality}>
          <Text style={styles.small}>Qualité de sa composition</Text>
          <QualityStars
            size={30}
            quality={{ starTone: verdictToneFromScore(score), scoreLabel: scoreLabelFromScore(score) }}
          />
        </View>
      ) : null}

      <View style={styles.actions}>
        <QuietButton
          label="Sa promesse"
          accessibilityLabel="Vérifier sa promesse"
          icon="megaphone-outline"
          onPress={onPromise}
          style={styles.action}
        />
        <QuietButton
          // Le même mot dans les deux cas : la coche dit le reste, et il tient en entier.
          label="Ma routine"
          accessibilityLabel={inRoutine ? 'Dans ma routine' : 'Ajouter à ma routine'}
          icon={inRoutine ? 'checkmark' : 'add'}
          iconColor={inRoutine ? colors.rating.vert.DEFAULT : colors.ink}
          disabled={inRoutine || routineBusy}
          onPress={onRoutine}
          style={styles.action}
        />
      </View>

      <ImageViewerModal
        uri={imageUrl}
        visible={viewerOpen}
        onClose={() => setViewerOpen(false)}
        originRect={origin}
        imageSize={imageSize}
        originRadius={PHOTO_RADIUS}
      />
    </WhiteCard>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  photo: {
    width: PHOTO,
    height: PHOTO,
    flexShrink: 0,
    borderRadius: PHOTO_RADIUS,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  photoPress: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  hidden: { opacity: 0 },
  image: { width: '90%', height: '90%' },
  addPhoto: { fontFamily: fontFamilies.medium, fontSize: 12, lineHeight: 15, color: colors.inkMuted, textAlign: 'center' },
  texts: { flex: 1, minWidth: 0, gap: 3 },
  small: { fontFamily: fontFamilies.medium, fontSize: 13.5, lineHeight: 18, color: colors.inkMuted },
  title: { fontFamily: fontFamilies.bold, fontSize: 18, lineHeight: 23, letterSpacing: -0.3, color: colors.ink },
  quality: { marginTop: 14, gap: 6 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  action: { flex: 1 },
})
