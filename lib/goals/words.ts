/**
 * Les phrases des objectifs, à UN SEUL endroit (`OBJECTIFS.md`, 9.3). Un nombre y est
 * toujours compté sur ce qui s'ouvre. « tes objectifs » seulement quand elle les a choisis.
 *
 * Pur, essayé dans `lib/__tests__/goalWords.test.ts`.
 */
export const GOALS = {
  page: 'Pour toi',
  change: 'Changer',
  edit: {
    page: 'Tes objectifs',
    intro: 'On cherche des produits pour ça, et qui te vont.',
    /** Elle n'a coché que la routine : rien ne se cherche avec ça seul. */
    hint: 'Ajoute ce que tu veux pour ta peau ou tes cheveux.',
    button: 'Trouver mes produits',
  },
  waiting: 'On cherche les produits qui te vont…',
  searching: "On lit les listes d'ingrédients…",
  failed: { text: "On n'a pas pu chercher. Vérifie ta connexion, puis réessaie.", button: 'Réessayer' },
  empty: {
    title: "On n'a rien trouvé d'assez bon pour toi.",
    text: 'On préfère te le dire plutôt que te proposer un produit qui ne te va pas.',
    button: 'Changer mes objectifs',
  },
  noConsent: {
    text: 'Cette page se sert de tes réponses. Tu peux donner ton accord dans ton profil.',
    button: 'Ouvrir mon profil',
  },
  mine: 'Le tien',
  compare: 'Compare-les',
  composition: 'Sa composition',
  legend: "Une coche : il a un bon ingrédient pour ça. Deux : c'est un de ses ingrédients principaux, ou il est fait pour ça.",
  notPromise: "Cocher, c'est avoir un ingrédient connu pour ça. Ce n'est pas une promesse de résultat.",
  sheet: 'Voir sa fiche',
  add: 'Ajouter à ma routine',
  added: 'Dans ta routine',
  addFailed: "Je n'ai pas pu l'ajouter. Réessaie.",
  next: (n: number): string => (n > 1 ? `Voir les ${n} suivants` : 'Voir le suivant'),
  first: 'Revenir aux premiers',
}
