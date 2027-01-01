/**
 * Step1Skin — Étape 1 de l'onboarding : « Parlons de ta peau ».
 *
 * Reproduit à l'identique les questions de l'onboarding web :
 *   - Type de peau VISAGE   (SKIN_TYPES_FACE, choix unique) + « Autre » texte libre
 *   - Type de peau CORPS    (SKIN_TYPES_BODY, choix unique) + « Autre » texte libre
 *   - État des cheveux      (HAIR_STATE_CONCERNS, multi-select)
 *
 * Props (pilotées par BeautyProfileForm) :
 *   - value:    SkinProfile courant
 *   - onChange: (patch: Partial<SkinProfile>) => void — merge + auto-save débounce
 *
 * DA (28/09/2026) : design « Profil beauté » de ProfileFormKit (sections à
 * plat, puces blanches bordées, puce choisie en noir).
 */

import { type FC } from 'react'
import { StyleSheet } from 'react-native'

import {
  HAIR_CONCERN_LABEL,
  HAIR_STATE_CONCERNS,
  SKIN_TYPE_BODY_LABEL,
  SKIN_TYPE_FACE_LABEL,
  SKIN_TYPES_BODY,
  SKIN_TYPES_FACE,
  type HairConcern,
  type SkinProfile,
  type SkinTypeBody,
  type SkinTypeFace,
} from '@/lib/skin/profile'
import { spacing } from '@/constants/spacing'
import { Reveal } from '@/components/design/Reveal'
import { useOther } from '@/components/shared/OtherAnswer'
import { otherHair } from '@/lib/onboarding/other'
import { PackedChips } from '@/components/onboarding/PackedChips'
import { ChoiceChip, FormSection } from '@/components/profile/ProfileFormKit'

interface Props {
  value: SkinProfile
  onChange: (patch: Partial<SkinProfile>) => void
}

export const Step1Skin: FC<Props> = ({ value, onChange }) => {
  // « Autre » s'ajoute au choix fait au-dessus : il le précise, il ne le remplace plus.
  const face = useOther({ question: 'face', value: value.otherSkinTypeFace, onChange: (t) => onChange({ otherSkinTypeFace: t }) })
  const body = useOther({ question: 'body', value: value.otherSkinTypeBody, onChange: (t) => onChange({ otherSkinTypeBody: t }) })
  const hair = useOther({
    question: 'hair',
    value: otherHair(value),
    onChange: (t) => onChange({ otherHair: t, otherHairConcerns: undefined }),
  })

  const hairSelected = value.hairConcerns ?? []

  const toggleHair = (key: HairConcern) => {
    const set = new Set<HairConcern>(hairSelected)
    if (set.has(key)) set.delete(key)
    else set.add(key)
    onChange({ hairConcerns: Array.from(set) })
  }

  const selectFace = (key: SkinTypeFace) =>
    onChange({ skinTypeFace: value.skinTypeFace === key ? undefined : key })

  const selectBody = (key: SkinTypeBody) =>
    onChange({ skinTypeBody: value.skinTypeBody === key ? undefined : key })

  return (
    <Reveal stagger={70} style={styles.root}>
      {/* ── Visage ───────────────────────────────────────────── */}
      <FormSection title="Ton type de peau (visage)" hint="Choisis ce qui te ressemble le plus.">
        <PackedChips>
          {SKIN_TYPES_FACE.map((key) => (
            <ChoiceChip
              key={key}
              label={SKIN_TYPE_FACE_LABEL[key]}
              selected={value.skinTypeFace === key}
              onPress={() => selectFace(key)}
            />
          ))}
          <ChoiceChip
            key="__other__"
            label={face.label}
            selected={face.open}
            onPress={face.toggle}
          />
        </PackedChips>
        {face.field}
      </FormSection>

      {/* ── Corps ────────────────────────────────────────────── */}
      <FormSection title="Ton type de peau (corps)" hint="Comment se comporte la peau de ton corps ?">
        <PackedChips>
          {SKIN_TYPES_BODY.map((key) => (
            <ChoiceChip
              key={key}
              label={SKIN_TYPE_BODY_LABEL[key]}
              selected={value.skinTypeBody === key}
              onPress={() => selectBody(key)}
            />
          ))}
          <ChoiceChip
            key="__other__"
            label={body.label}
            selected={body.open}
            onPress={body.toggle}
          />
        </PackedChips>
        {body.field}
      </FormSection>

      {/* ── Cheveux (état) ───────────────────────────────────── */}
      <FormSection
        title="L'état de tes cheveux"
        hint="Plusieurs choix possibles."
      >
        <PackedChips>
          {HAIR_STATE_CONCERNS.map((key) => (
            <ChoiceChip
              key={key}
              label={HAIR_CONCERN_LABEL[key]}
              selected={hairSelected.includes(key)}
              onPress={() => toggleHair(key)}
            />
          ))}
          <ChoiceChip
            key="__other__"
            label={hair.label}
            selected={hair.open}
            onPress={hair.toggle}
          />
        </PackedChips>
        {hair.field}
      </FormSection>
    </Reveal>
  )
}

const styles = StyleSheet.create({
  // Sections à plat, bien espacées (design « Profil beauté »).
  root: { gap: spacing.xl },
})
