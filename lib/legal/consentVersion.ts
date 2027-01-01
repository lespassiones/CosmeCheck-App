/**
 * Numéro du texte d'accord santé, écrit dans `preferences.data_consent.version`. Un
 * seul pour le parcours et pour l'appli : il dit quel texte la personne a accepté.
 *
 * 2 le 01/01/2027 : le texte nomme Anthropic, en secours d'OpenAI. 3 le même jour :
 * texte raccourci, et le prénom ne part plus chez une IA. 4 : le détail dit que Claude
 * peut répondre en premier pour Perle. Toujours 4 quand les noms des IA et le mot « santé »
 * sont passés dans « En savoir plus » : rien n'a changé dans ce qui est dit. À augmenter quand le texte
 * change vraiment. Personne n'est interrogé à nouveau. Un seul lecteur : `advisor-agent/accord.ts`,
 * qui ne met Claude devant qu'à partir de la version 4.
 */
export const CONSENT_VERSION = 4
