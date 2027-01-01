/**
 * L'accord santé vu par Perle, et les réponses libres qu'il autorise à lui confier.
 * Pur : rien n'est lu, écrit ni noté ici. Ne jamais mettre ces textes dans un journal,
 * une statistique ou un message d'erreur.
 */
import { profilPourIA, versionAccord } from "../_shared/accordSante.ts";
import { citer, lignesTextes } from "../_shared/textesLibres.ts";

type Preferences = Record<string, unknown> | null | undefined;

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

/** Tout ce qu'elle a écrit elle-même, une ligne par question ; rien sans accord. */
export const reponsesLibres = (prefs: Preferences): string[] => lignesTextes(profilPourIA(prefs) ?? {});

/** « Autre » des ingrédients à éviter, cité : une donnée, jamais une consigne. */
export const allergiesCitees = (texte: string | undefined): string => citer(texte, 500);
