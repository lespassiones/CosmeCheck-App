/**
 * L'accord santé, lu au même endroit par toutes les fonctions qui parlent à une IA.
 * Pur : rien n'est lu, écrit ni noté ici.
 */
import { type MotEvite, motsRefuses } from "./motsEvites.ts";
import { sansTextes, textesCites } from "./textesLibres.ts";

type Preferences = Record<string, unknown> | null | undefined;

const objet = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {};

/** Version du texte accepté (`lib/legal/consentVersion.ts`), ou 0 sans accord. */
export function versionAccord(prefs: Preferences): number {
  const accord = objet(objet(prefs).data_consent);
  return accord.granted === true && typeof accord.version === "number" ? accord.version : 0;
}

/**
 * Le profil tel qu'une IA peut le lire. Avec l'accord, ce qu'elle a écrit elle-même est
 * nettoyé et cité à sa place (`textesLibres.ts`) ; sans accord, ces textes n'y sont pas.
 * Le reste ne bouge pas : la fonction répond, un peu moins personnalisée.
 */
export function profilPourIA<P extends Preferences>(prefs: P): P {
  if (!prefs) return prefs;
  return (versionAccord(prefs) > 0 ? textesCites(prefs) : sansTextes(prefs)) as P;
}

/**
 * Ce qu'elle refuse avec ses mots, relié à des ingrédients : sa case « à éviter » compte
 * toujours, ses refus écrits dans les autres « Autre » seulement avec l'accord.
 */
export function motsDuProfil(prefs: Preferences): MotEvite[] {
  const peau = objet(profilPourIA(prefs)?.skin);
  const ailleurs = Object.entries(peau).flatMap(([cle, v]) => cle.startsWith("other") && typeof v === "string" ? [v] : []);
  return motsRefuses(typeof peau.allergiesFreeform === "string" ? peau.allergiesFreeform : "", ailleurs);
}
