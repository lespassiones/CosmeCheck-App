/**
 * Le haut de la fiche : le produit, sa note, et ce qu'on peut en faire (01/01/2027).
 *
 * Une seule carte, avec le même en-tête et les mêmes étoiles que l'écran de verdict du
 * parcours. Avant : deux cartes, une marque en doré (l'or est réservé à Premium) et deux
 * boutons verts qui passaient devant la vraie question, « est-ce qu'il te va ? ».
 *
 * La photo s'agrandit d'un toucher ; sans photo, sa place sert à en ajouter une. Dessous,
 * sa bande : le dos du flacon, qui ouvre la liste de ses ingrédients.
 *
 * `tight` : le produit ne va pas, ou il a 3 étoiles ou moins. Ses étoiles passent à côté de
 * la photo, pour que les alternatives soient visibles sans défiler.
 *
 * Sa bande et ses deux boutons (`ProductActions`) sont dedans, sauf quand elle est venue
 * pour son score (« Voir mon score ») : le score passe devant, eux suivent.
 */
import { useRef, useState, type FC, type ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'

import { Band } from '@/components/design/Band'
import { FilledPhoto } from '@/components/design/FilledPhoto'
import { QuietButton } from '@/components/design/QuietButton'
import { WhiteCard } from '@/components/design/WhiteCard'
import { QualityStars } from '@/components/onboarding/flow/product'
import { HapticPressable as Pressable } from '@/components/shared/HapticPressable'
import { ImageViewerModal, type ViewerRect } from '@/components/shared/ImageViewerModal'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'
import { fontFamilies } from '@/constants/typography'
import type { BandTone } from '@/lib/analysis/band'
import { scoreLabelFromScore } from '@/lib/analysis/scoreCap'
import { verdictToneFromScore } from '@/lib/essentiel/engine'
import { COMPOSITION } from '@/lib/offer/words'

const PHOTO = 98
const PHOTO_TIGHT = 84
const PHOTO_RADIUS = 20

const firstUpper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/** Le dos du flacon, qui ouvre la liste de ses ingrédients, et ce qu'on peut faire de lui. */
export const ProductActions: FC<{
  tight?: boolean
  /** Un trait par ingrédient. `null` : pas de liste lue, pas de bande. */
  band: BandTone[] | null
  inRoutine: boolean
  routineBusy: boolean
  onPromise: () => void
  onRoutine: () => void
  onIngredients: () => void
}> = ({ tight = false, band, inRoutine, routineBusy, onPromise, onRoutine, onIngredients }) => (
  <View style={tight ? styles.underTight : styles.under}>
    {band ? (
      <Pressable
        onPress={onIngredients}
        hitSlop={{ top: 6, bottom: 6 }}
        pressScale={false}
        style={[styles.back, tight && styles.backTight]}
        accessibilityRole="button"
        accessibilityLabel={`Voir ses ${COMPOSITION.count(band.length)}`}
      >
        <Band band={band} height={tight ? 12 : 14} draw={tight ? undefined : 200} silent style={styles.fill} />
        <Text style={styles.count}>{COMPOSITION.count(band.length)}</Text>
        <Ionicons name="chevron-forward" size={15} color={colors.inkMuted} />
      </Pressable>
    ) : null}
    <View style={styles.actions}>
      <QuietButton
        label="Sa promesse"
        accessibilityLabel="Vérifier sa promesse"
        icon="megaphone-outline"
        onPress={onPromise}
        style={[styles.action, tight && styles.actionTight]}
      />
      <QuietButton
        // Le même mot dans les deux cas : la coche dit le reste, et il tient en entier.
        label="Ma routine"
        accessibilityLabel={inRoutine ? 'Dans ma routine' : 'Ajouter à ma routine'}
        icon={inRoutine ? 'checkmark' : 'add'}
        iconColor={inRoutine ? colors.rating.vert.DEFAULT : colors.ink}
        disabled={inRoutine || routineBusy}
        onPress={onRoutine}
        style={[styles.action, tight && styles.actionTight]}
      />
    </View>
  </View>
)

export const ProductTopCard: FC<{
  tight?: boolean
  title: string
  brand: string | null
  category: string | null
  imageUrl: string | null
  /** Note sur 20 affichée, déjà plafonnée. `null` : produit sans note. */
  score: number | null
  onAddPhoto: () => void
  /** Sous lui, dans la même carte : `ProductActions`. */
  children?: ReactNode
}> = ({ tight = false, title, brand, category, imageUrl, score, onAddPhoto, children }) => {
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

  const stars = (size: number) =>
    score === null ? null : (
      <QualityStars size={size} quality={{ starTone: verdictToneFromScore(score), scoreLabel: scoreLabelFromScore(score) }} />
    )

  return (
    <WhiteCard padding={tight ? spacing.base : spacing.lg}>
      <View style={styles.row}>
        <View ref={slot} collapsable={false} style={[styles.photo, tight && styles.photoTight]}>
          {imageUrl ? (
            <Pressable
              onPress={openViewer}
              style={[styles.photoPress, viewerOpen && styles.hidden]}
              accessibilityRole="imagebutton"
              accessibilityLabel="Agrandir la photo du produit"
            >
              <FilledPhoto uri={imageUrl} onSize={setImageSize} />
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
          <Text style={styles.title} numberOfLines={tight ? 2 : 3} accessibilityRole="header">{title}</Text>
          {tight ? <View style={styles.starsTight}>{stars(18)}</View> : null}
          {category && !tight ? <Text style={styles.small} numberOfLines={1}>{firstUpper(category)}</Text> : null}
        </View>
      </View>

      {score !== null && !tight ? (
        <View style={styles.quality}>
          <Text style={styles.small}>Qualité de sa composition</Text>
          {stars(30)}
        </View>
      ) : null}

      {children ? <View style={tight ? styles.belowTight : styles.below}>{children}</View> : null}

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
  photoTight: { width: PHOTO_TIGHT, height: PHOTO_TIGHT },
  photoPress: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  hidden: { opacity: 0 },
  addPhoto: { fontFamily: fontFamilies.medium, fontSize: 12, lineHeight: 15, color: colors.inkMuted, textAlign: 'center' },
  texts: { flex: 1, minWidth: 0, gap: 3 },
  small: { fontFamily: fontFamilies.medium, fontSize: 13.5, lineHeight: 18, color: colors.inkMuted },
  title: { fontFamily: fontFamilies.bold, fontSize: 18, lineHeight: 23, letterSpacing: -0.3, color: colors.ink },
  quality: { marginTop: 14, gap: 6 },
  starsTight: { marginTop: 2 },
  below: { marginTop: spacing.md },
  belowTight: { marginTop: 10 },
  under: { gap: spacing.md },
  underTight: { gap: spacing.sm },
  back: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 6 },
  backTight: { minHeight: 26 },
  fill: { flex: 1, minWidth: 0 },
  count: { fontFamily: fontFamilies.medium, fontSize: 13.5, lineHeight: 18, color: colors.ink, marginLeft: 6 },
  actions: { flexDirection: 'row', gap: 10 },
  action: { flex: 1 },
  actionTight: { height: 44 },
})
