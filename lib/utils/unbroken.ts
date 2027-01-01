/**
 * Un nombre ne finit jamais une ligne tout seul : « 2 à remplacer » et « 3 produits »
 * restent entiers. Les espaces deviennent insécables, la longueur du texte ne change pas.
 */
export const unbroken = (text: string): string =>
  text.replace(/\d+ (?:à )?(?=\S)/g, (group) => group.replace(/ /g, '\u00a0'))
