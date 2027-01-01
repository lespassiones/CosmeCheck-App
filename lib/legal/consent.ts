/**
 * L'accord santé : ses mots, et son retrait. Pur, essayé dans `consent.test.ts`.
 *
 * Écran raccourci le 01/01/2027 à la demande de Brian : il faisait peur. Ce qui rassure
 * d'abord, l'IA ensuite. Trois choses ne bougent pas :
 *   - la phrase sur les IA est collée à la case, toujours visible sans défiler ;
 *   - « En savoir plus » est dans cette phrase : un toucher, avant la case, et on lit sur
 *     place le nom des IA (règle Apple 5.1.2) et le mot « santé » (RGPD, article 9) ;
 *   - chaque phrase est vraie dans le code. « Sans ton nom » : aucune fonction qui parle
 *     à une IA ne lit le prénom. « Quand tu veux » : `withoutConsent`, plus bas. « Déjà
 *     essayé » : ses mots à cette question partent aussi (`_shared/textesLibres.ts`).
 */
import { CONSENT_VERSION } from '@/lib/legal/consentVersion'

export const CONSENT = {
  eyebrow: 'CONFIDENTIALITÉ',
  title: 'Tes données restent à toi.',
  /** `about` : « ta peau » ou « tes cheveux ». */
  why: (about: string, product: boolean): string =>
    `Quelques questions sur ${about}, pour ${product ? 'savoir si ce produit te va' : 'te dire ce qui te va'}.`,
  never: 'Tes réponses ne sont jamais vendues, ni utilisées pour de la publicité.',
  free: "Tu changes d'avis quand tu veux, dans ton profil.",
  ai: 'Des IA analysent tes réponses sur ta peau, tes cheveux et ce que tu évites, sans ton nom ni ton e\u2011mail.',
  more: 'En\u00a0savoir\u00a0plus',
  names: 'Les IA : OpenAI (ChatGPT), Anthropic (Claude) et Mistral.',
  health: 'Certaines réponses touchent à ta santé, par exemple tes allergies ou ce que tu as déjà essayé.',
  privacy: 'Politique de confidentialité',
  box: "J'accepte cette analyse pour personnaliser mes résultats.",
  hint: 'Coche la case pour continuer.',
  details: 'Tout lire en détail',
} as const

/** L'interrupteur du profil : aussi simple à retirer qu'à donner (RGPD, article 7.3). */
export const CONSENT_SWITCH = {
  label: 'Analyses personnalisées',
  title: 'Retirer ton accord ?',
  message: "J'efface tes réponses : ta peau, tes cheveux et ce que tu évites. Ta routine et ton historique restent.",
  confirm: 'Tout effacer',
  failed: "Ton accord n'a pas pu être retiré. Vérifie ta connexion et réessaie.",
} as const

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Ce qu'il faut écrire pour retirer l'accord. Les réponses partent avec lui : le serveur
 * lit le profil sans regarder l'accord, un simple « non » n'aurait rien changé. Vider
 * `skin` et `restrictions` remet aussi à zéro ce que le serveur en avait déduit
 * (déclencheur `trg_enqueue_profile_inference`).
 */
export function withoutConsent(current: Record<string, unknown>, nowIso: string): Record<string, unknown> {
  return {
    data_consent: { granted: false, at: nowIso, version: CONSENT_VERSION },
    skin: {},
    restrictions: { families: [], ingredients: [] },
    // Un ancien compte sans ce repère, au profil vidé, repartirait au questionnaire.
    onboardingShown: true,
    ...(isObject(current.onboarding)
      ? { onboarding: { ...current.onboarding, since: null, tried: [], otherPains: null, otherTried: null, consent: 'withdrawn' } }
      : {}),
  }
}
