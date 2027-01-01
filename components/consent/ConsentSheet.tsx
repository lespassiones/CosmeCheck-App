/**
 * L'accord santé, redemandé au moment où il sert : sur la fiche d'un produit qu'elle
 * veut vérifier, ou dans son profil avant d'y parler de sa peau. Le même texte et la
 * même case que dans le parcours, en feuille. « Passer » reste un refus : la feuille se
 * ferme, rien n'est écrit, et une fiche garde sa note, ses ingrédients et ses alertes.
 */
import type { FC } from 'react'
import { Modal } from 'react-native'

import { ConsentForm } from '@/components/onboarding/flow/steps/Consent'
import { useProfile } from '@/hooks/useProfile'
import { CONSENT } from '@/lib/legal/consent'
import { yours } from '@/lib/onboarding/product'

export const ConsentSheet: FC<{
  visible: boolean
  hair?: boolean
  /** Ouverte depuis la fiche d'un produit. */
  product?: boolean
  onClose: (granted: boolean) => void
}> = ({ visible, hair = false, product = false, onClose }) => {
  const { giveDataConsent } = useProfile()
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => onClose(false)}
    >
      <ConsentForm
        asSheet
        why={CONSENT.why(yours(hair ? 'cheveux' : 'visage'), product)}
        where="app"
        onDecide={(granted) => {
          // Optimiste : la carte change tout de suite. Un échec d'écriture a déjà son message.
          if (granted) void giveDataConsent().catch(() => {})
          onClose(granted)
        }}
      />
    </Modal>
  )
}
