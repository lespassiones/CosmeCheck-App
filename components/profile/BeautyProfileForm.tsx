/**
 * Le formulaire du profil beauté : les mêmes questions que le parcours (Step1Skin,
 * Step2Concerns, Step3Goals), sur une seule page qui défile.
 *
 * Tout s'enregistre tout seul, 800 ms après chaque réponse ; l'écran parent le dit en haut
 * à droite (`onStatusChange`). « Enregistrer » envoie ce qui attend, puis referme. Il n'y a
 * plus d'« Annuler » (01/01/2027) : il promettait de perdre des réponses déjà enregistrées.
 */

import { type FC, useCallback, useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { spacing } from '@/constants/spacing'
import type { SkinProfile } from '@/lib/skin/profile'
import { Step1Skin } from '@/components/onboarding/Step1Skin'
import { Step2Concerns } from '@/components/onboarding/Step2Concerns'
import { Step3Goals } from '@/components/onboarding/Step3Goals'
import { PrimaryButton } from '@/components/onboarding/flow/ui'
import { FormSection } from '@/components/profile/ProfileFormKit'
import { showToast } from '@/components/shared/Toast'
import { fireHaptic } from '@/lib/pressFeedback'

interface Props {
  initialSkin: SkinProfile
  onSave: (next: SkinProfile) => Promise<void>
  /** Tout est enregistré : on referme. */
  onDone: () => void
  /** Où en est l'enregistrement : l'écran parent l'affiche. */
  onStatusChange?: (status: SaveStatus) => void
}

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

const AUTOSAVE_MS = 800
const SAVED_VISIBLE_MS = 2000

export const BeautyProfileForm: FC<Props> = ({ initialSkin, onSave, onDone, onStatusChange }) => {
  const [skin, setSkin] = useState<SkinProfile>(initialSkin)
  const [status, setStatus] = useState<SaveStatus>('idle')
  const [finishing, setFinishing] = useState(false)

  const autosave = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef<SkinProfile>(initialSkin)
  latest.current = skin
  const save = useRef(onSave)
  save.current = onSave

  useEffect(() => {
    onStatusChange?.(status)
  }, [status, onStatusChange])

  // Une réponse donnée puis « Retour » en moins de 800 ms part tout de suite au lieu
  // d'être perdue.
  useEffect(
    () => () => {
      if (autosave.current) {
        clearTimeout(autosave.current)
        void save.current(latest.current).catch(() => {})
      }
      if (hide.current) clearTimeout(hide.current)
    },
    [],
  )

  const send = useCallback(async (): Promise<boolean> => {
    setStatus('saving')
    try {
      await save.current(latest.current)
      setStatus('saved')
      if (hide.current) clearTimeout(hide.current)
      hide.current = setTimeout(() => setStatus('idle'), SAVED_VISIBLE_MS)
      return true
    } catch {
      setStatus('error')
      return false
    }
  }, [])

  const handleChange = useCallback(
    (patch: Partial<SkinProfile>) => {
      setSkin((prev) => {
        const next = { ...prev, ...patch }
        latest.current = next
        return next
      })
      if (autosave.current) clearTimeout(autosave.current)
      autosave.current = setTimeout(() => {
        // Plus rien en attente : le démontage ne doit pas ré-enregistrer.
        autosave.current = null
        void send()
      }, AUTOSAVE_MS)
    },
    [send],
  )

  const finish = useCallback(async () => {
    if (finishing) return
    if (autosave.current) clearTimeout(autosave.current)
    autosave.current = null
    setFinishing(true)
    if (await send()) {
      fireHaptic('success')
      onDone()
      showToast('Ton profil est à jour', 'success')
    } else setFinishing(false)
  }, [finishing, send, onDone])

  return (
    <View style={styles.root}>
      <Step1Skin value={skin} onChange={handleChange} />
      <Step2Concerns value={skin} onChange={handleChange} />
      <FormSection title="Tes objectifs">
        <Step3Goals value={skin} onChange={handleChange} />
      </FormSection>
      <PrimaryButton
        label={status === 'error' ? 'Réessayer' : 'Enregistrer'}
        loading={finishing}
        onPress={() => void finish()}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: spacing.block },
})
