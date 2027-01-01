/**
 * L'accord santé, lu au même endroit par toutes les fonctions qui parlent à une IA.
 * Pur : rien n'est lu, écrit ni noté ici.
 */
type Preferences = Record<string, unknown> | null | undefined;

const objet = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {};

/** Version du texte accepté (`lib/legal/consentVersion.ts`), ou 0 sans accord. */
export function versionAccord(prefs: Preferences): number {
  const accord = objet(objet(prefs).data_consent);
  return accord.granted === true && typeof accord.version === "number" ? accord.version : 0;
}

/** Ce que la personne a écrit avec ses mots : « Autre préoccupation » et « Autres précisions ». */
const TEXTES_LIBRES = ["otherConcerns", "otherNotes"];

/**
 * Le profil tel qu'une IA peut le lire : entier avec l'accord, sans les textes libres
 * sinon. Le reste ne bouge pas : la fonction répond, un peu moins personnalisée.
 */
export function profilPourIA<P extends Preferences>(prefs: P): P {
  const peau = objet(prefs).skin;
  if (!prefs || versionAccord(prefs) > 0 || !TEXTES_LIBRES.some((c) => c in objet(peau))) return prefs;
  const reste = Object.fromEntries(Object.entries(objet(peau)).filter(([c]) => !TEXTES_LIBRES.includes(c)));
  return { ...prefs, skin: reste };
}
