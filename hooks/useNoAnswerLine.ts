/**
 * Ce qu'on dit sous un refus faute de réponse de Perle, dans un écran qui ne peut pas
 * ouvrir la feuille du bilan (fenêtre déjà ouverte, bloc d'une page). Une seule
 * phrase partout, avec le vrai jour du retour (`lib/offer/words.ts`).
 */
import { useIsPremium } from '@/hooks/useIsPremium'
import { useOfferRules } from '@/hooks/useOfferRules'
import { nextFreeAnswer } from '@/lib/offer/rules'
import { noAnswerLine, premiumUsedLine } from '@/lib/offer/words'

export function useNoAnswerLine(): string {
  const rules = useOfferRules()
  const premium = useIsPremium()
  return premium ? premiumUsedLine(rules) : noAnswerLine(nextFreeAnswer(rules, new Date()))
}
