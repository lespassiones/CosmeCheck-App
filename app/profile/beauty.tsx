/**
 * BeautyProfileScreen — édition CIBLÉE d'une section du profil (peau OU cheveux),
 * ouverte depuis la carte « Score de compatibilité » quand la section manque
 * (`?section=skin|hair`). On NE passe PAS par l'onboarding : un utilisateur déjà
 * onboardé y serait immédiatement rejeté par l'AuthGuard (resolveAuthRoute règle
 * 6). Ce screen vit dans le groupe `profile` (comme /profile/restrictions), donc
 * aucun rebond. « Enregistrer » persiste via saveSkin puis revient AU PRODUIT
 * (router.back) → l'utilisateur n'a plus qu'à toucher « Recharger » sur la carte.
 *
 * Miroir du web (app/profile/beauty + BeautyProfileForm).
 */

import { useCallback, useEffect, useRef, useState, type FC } from 'react'
import { StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useLocalSearchParams, useRouter } from 'expo-router'

import { ConsentSheet } from '@/components/consent/ConsentSheet'
import { PaperGrain } from '@/components/design/PaperGrain'
import { Reveal } from '@/components/design/Reveal'
import { MultiSelectStep, SingleSelectStep } from '@/components/onboarding/OnboardingControls'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { FormSection } from '@/components/profile/ProfileFormKit'
import { KeyboardScroll } from '@/components/shared/KeyboardScroll'
import { PageTop } from '@/components/shared/PageTop'
import { otherHair } from '@/lib/onboarding/other'
import { useProfile } from '@/hooks/useProfile'
import { runAfterModalClose } from '@/lib/navigation/afterModalClose'
import {
  HAIR_CONCERNS,
  HAIR_CONCERN_LABEL,
  SKIN_CONCERNS,
  SKIN_CONCERN_LABEL,
  SKIN_TYPES_BODY,
  SKIN_TYPES_FACE,
  SKIN_TYPE_BODY_LABEL,
  SKIN_TYPE_FACE_LABEL,
  isProfileStarted,
  type HairConcern,
  type SkinConcern,
  type SkinProfile,
  type SkinTypeBody,
  type SkinTypeFace,
} from '@/lib/skin/profile'
import { colors } from '@/constants/colors'
import { spacing } from '@/constants/spacing'

type Section = 'skin' | 'hair'

const toggle = <T,>(arr: T[], key: T): T[] =>
  arr.includes(key) ? arr.filter((k) => k !== key) : [...arr, key]

type Others = Record<'face' | 'body' | 'concerns' | 'hair', string>
const othersOf = (skin: SkinProfile): Others => ({
  face: skin.otherSkinTypeFace ?? '',
  body: skin.otherSkinTypeBody ?? '',
  concerns: skin.otherConcerns ?? '',
  hair: otherHair(skin),
})

const BeautyProfileScreen: FC = () => {
  const router = useRouter()
  const { section: rawSection } = useLocalSearchParams<{ section?: string }>()
  const section: Section = rawSection === 'hair' ? 'hair' : 'skin'
  const { profile, skin, saveSkin, dataConsentGiven } = useProfile()
  // L'accord passe avant la première réponse : Perle, ouverte à côté, lit ce profil.
  const [refused, setRefused] = useState(false)
  const askConsent = Boolean(profile) && !dataConsentGiven && !isProfileStarted(skin)

  const [face, setFace] = useState<SkinTypeFace | undefined>(skin.skinTypeFace)
  const [body, setBody] = useState<SkinTypeBody | undefined>(skin.skinTypeBody)
  const [concerns, setConcerns] = useState<SkinConcern[]>(skin.concerns ?? [])
  const [hairConcerns, setHairConcerns] = useState<HairConcern[]>(skin.hairConcerns ?? [])
  // Un « Autre » par question (components/shared/OtherAnswer.tsx).
  const [others, setOthers] = useState(() => othersOf(skin))
  const other = (key: keyof Others) => ({
    value: others[key],
    onChange: (t: string) => setOthers((prev) => ({ ...prev, [key]: t })),
  })
  const [saving, setSaving] = useState(false)

  // Hydrate une seule fois quand le profil distant arrive (cas édition).
  const hydratedRef = useRef(false)
  useEffect(() => {
    if (hydratedRef.current) return
    if (skin && Object.keys(skin).length > 0) {
      setFace(skin.skinTypeFace)
      setBody(skin.skinTypeBody)
      setConcerns(skin.concerns ?? [])
      setHairConcerns(skin.hairConcerns ?? [])
      setOthers(othersOf(skin))
      hydratedRef.current = true
    }
  }, [skin])

  const canSave =
    section === 'hair'
      ? hairConcerns.length > 0 || Boolean(others.hair.trim())
      : Boolean(face) ||
        Boolean(body) ||
        concerns.length > 0 ||
        [others.face, others.body, others.concerns].some((t) => t.trim())

  const onSave = useCallback(() => {
    if (saving) return
    setSaving(true)
    const patch: Partial<SkinProfile> =
      section === 'hair'
        ? { hairConcerns, otherHair: others.hair, otherHairConcerns: undefined }
        : {
            skinTypeFace: face,
            otherSkinTypeFace: others.face,
            skinTypeBody: body,
            otherSkinTypeBody: others.body,
            concerns,
            otherConcerns: others.concerns,
          }
    void saveSkin(patch)
      .then(() => router.back())
      .catch(() => setSaving(false))
  }, [saving, section, hairConcerns, face, body, concerns, others, saveSkin, router])

  // Barre d'action fixe : elle remonte avec le clavier.
  const footer = (
    <View style={styles.footer}>
      <PaperGrain bar />
      <PrimaryButton label="Enregistrer et revenir" onPress={onSave} disabled={!canSave} loading={saving} />
    </View>
  )

  return (
    <View style={styles.root}>
      <PaperGrain />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <PageTop
          onBack={() => router.back()}
          title={section === 'hair' ? 'Tes cheveux' : 'Ta peau'}
          subtitle={`Pour te dire si un produit ${section === 'hair' ? 'leur' : 'lui'} va.`}
        />

        <KeyboardScroll style={styles.scroll} contentContainerStyle={styles.content} insideSafeBottom footer={footer}>
          {/* Les blocs sont des enfants DIRECTS de Reveal (pas de fragment)
              pour que le stagger s'applique bloc par bloc. */}
          <Reveal stagger={70} style={styles.revealStack}>
            {section === 'hair' ? (
              <FormSection title="Comment sont tes cheveux ?">
                <MultiSelectStep
                  options={HAIR_CONCERNS.map((k) => ({ key: k, label: HAIR_CONCERN_LABEL[k] }))}
                  values={hairConcerns}
                  onToggle={(key) => setHairConcerns((prev) => toggle(prev, key as HairConcern))}
                  other={{ question: 'hair', ...other('hair') }}
                />
              </FormSection>
            ) : null}

            {section !== 'hair' ? (
              <FormSection title="Ton type de peau au visage ?">
                <SingleSelectStep
                  options={SKIN_TYPES_FACE.map((k) => ({ key: k, label: SKIN_TYPE_FACE_LABEL[k] }))}
                  selectedKey={face}
                  onPickKey={(key) =>
                    setFace((prev) => (prev === key ? undefined : (key as SkinTypeFace)))
                  }
                  other={{ question: 'face', ...other('face') }}
                />
              </FormSection>
            ) : null}
            {section !== 'hair' ? (
              <FormSection title="Et la peau de ton corps ?">
                <SingleSelectStep
                  options={SKIN_TYPES_BODY.map((k) => ({ key: k, label: SKIN_TYPE_BODY_LABEL[k] }))}
                  selectedKey={body}
                  onPickKey={(key) =>
                    setBody((prev) => (prev === key ? undefined : (key as SkinTypeBody)))
                  }
                  other={{ question: 'body', ...other('body') }}
                />
              </FormSection>
            ) : null}
            {section !== 'hair' ? (
              <FormSection title="Tes préoccupations (optionnel)">
                <MultiSelectStep
                  options={SKIN_CONCERNS.map((k) => ({ key: k, label: SKIN_CONCERN_LABEL[k] }))}
                  values={concerns}
                  onToggle={(key) => setConcerns((prev) => toggle(prev, key as SkinConcern))}
                  other={{ question: 'concerns', ...other('concerns') }}
                />
              </FormSection>
            ) : null}
          </Reveal>
        </KeyboardScroll>
      </SafeAreaView>
      <ConsentSheet
        visible={askConsent && !refused}
        hair={section === 'hair'}
        onClose={(granted) => {
          if (granted) return
          setRefused(true)
          runAfterModalClose(() => router.back())
        }}
      />
    </View>
  )
}

export default BeautyProfileScreen

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  safe: { flex: 1 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.base, paddingBottom: spacing.xl },
  // Reveal devient l'unique enfant du ScrollView : on y reporte le gap.
  revealStack: { gap: spacing.block },
  footer: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
  },
})

// Erreur de rendu : seule cette page est remplacée (pas toute l'app).
export { RouteErrorBoundary as ErrorBoundary } from '@/components/shared/RouteErrorBoundary'
