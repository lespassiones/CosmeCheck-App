/**
 * Numéro du texte d'accord santé, écrit dans `preferences.data_consent.version`. Un
 * seul pour le parcours et pour l'appli : il dit quel texte la personne a accepté.
 *
 * 2 depuis le 01/01/2027 : le texte nomme Anthropic, en secours d'OpenAI. À augmenter
 * quand le texte change vraiment. Personne n'est interrogé à nouveau : rien ne relit
 * ce numéro.
 */
export const CONSENT_VERSION = 2
