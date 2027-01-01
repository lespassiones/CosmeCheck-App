/**
 * L'accord santé vu par Perle, et les réponses libres qu'il autorise à lui confier.
 * Pur : rien n'est lu, écrit ni noté ici. Ne jamais mettre ces textes dans un journal,
 * une statistique ou un message d'erreur.
 */
import { versionAccord } from "../_shared/accordSante.ts";
import { sanitizePromptValue } from "../_shared/sanitizePrompt.ts";

type Preferences = Record<string, unknown> | null | undefined;
const objet = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {};

/**
 * Premier texte qui dit partout que Claude peut répondre en premier. Avant lui, il n'était
 * pas nommé (1), ou donné « en secours » (2, et encore dans le détail de la version 3).
 */
const ACCORD_CLAUDE_DEVANT = 4;

/**
 * Claude répond-il avant ChatGPT à cette personne ? Secret PERLE_CLAUDE_DEVANT=1 pour
 * ouvrir, le retirer pour revenir en arrière, sans rien redéployer.
 */
export const claudeDevant = (prefs: Preferences, reglage: string | undefined): boolean =>
  reglage?.trim() === "1" && versionAccord(prefs) >= ACCORD_CLAUDE_DEVANT;

/** « Autre préoccupation » et « Autres précisions », une ligne chacune ; rien sans accord. */
export function reponsesLibres(prefs: Preferences): string[] {
  if (versionAccord(prefs) === 0) return [];
  const peau = objet(objet(prefs).skin);
  const ligne = (titre: string, cle: string, max: number) => {
    const v = peau[cle];
    const texte = typeof v === "string" ? sanitizePromptValue(v, max) : "";
    return texte ? [`${titre} : ${texte}`] : [];
  };
  return [...ligne("Autre préoccupation", "otherConcerns", 300), ...ligne("Autres précisions", "otherNotes", 500)];
}
