/**
 * L'accord santé, redemandé au moment où il sert : sur la fiche d'un produit qu'elle
 * veut vérifier. Le même texte et la même case que dans le parcours, en feuille.
 * « Passer » reste un refus : la feuille se ferme, rien n'est écrit, et la fiche garde
 * sa note, ses ingrédients et ses alertes.
 */
import type { FC } from 'react'
import { Modal } from 'react-native'

import { ConsentForm } from '@/components/onboarding/flow/steps/Consent'
import { useProfile } from '@/hooks/useProfile'
import { yours } from '@/lib/onboarding/product'

export const ConsentSheet: FC<{ visible: boolean; hair: boolean; onClose: () => void }> = ({ visible, hair, onClose }) => {
  const { giveDataConsent } = useProfile()
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <ConsentForm
        asSheet
        title={`Pour te répondre, j'ai quelques questions sur ${yours(hair ? 'cheveux' : 'visage')}.`}
        where="app"
        onDecide={(granted) => {
          // Optimiste : la carte change tout de suite. Un échec d'écriture a déjà son message.
          if (granted) void giveDataConsent().catch(() => {})
          onClose()
        }}
      />
    </Modal>
  )
}
