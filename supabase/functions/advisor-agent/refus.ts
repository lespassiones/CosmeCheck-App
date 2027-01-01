/**
 * Ce que la personne refuse avec SES mots (« je déteste l'odeur de coco »), en noms que
 * `productGuard.ts` retrouve dans une composition. Perle dit « je n'ai pas retenu les
 * produits avec coco » : c'est le filtre qui le garantit, pas le modèle.
 *
 * Jumeau de `lib/analysis/refusedWords.ts` dans l'appli (remplaçants) : mêmes mots, mêmes
 * réponses, tenus par lib/__tests__/advisorRefus.test.ts. Pur, et rien n'est noté ici.
 */
import { profilPourIA } from "../_shared/accordSante.ts";

const plat = (s: string): string =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, " ");

const MOTS: readonly [RegExp, readonly string[]][] = [
  [/\bcoco\b/, ["cocos nucifera", "coconut"]],
  [/\b(parfums?|parfumee?s?|fragrances?)\b(?! (de|du|des|d|a la|au|aux) )/, ["parfum"]],
  [/\balcools?\b/, ["alcool"]],
  [/\blanoline\b/, ["lanolin"]],
  [/\bkarite\b/, ["butyrospermum"]],
  [/\bargan\b/, ["argania"]],
  [/\bricin\b/, ["ricinus communis", "castor oil"]],
  [/\bavocat\b/, ["persea gratissima"]],
  [/\bamandes?\b/, ["prunus amygdalus"]],
  [/\bolives?\b/, ["olea europaea"]],
  [/\bjojoba\b/, ["simmondsia"]],
  [/\baloe\b/, ["aloe barbadensis"]],
  [/\bcire d abeille\b/, ["cera alba", "beeswax"]],
  [/\bpropolis\b/, ["propolis"]],
  [/\blavande\b/, ["lavandula"]],
  [/\b(tea tree|arbre a the)\b/, ["melaleuca alternifolia"]],
  [/\bmenth(e|ol)\b/, ["mentha", "menthol"]],
  [/\bsilicones?\b/, ["silicone"]],
  [/\bsulfates?\b/, ["sulfate"]],
  [/\bparabenes?\b|\bparabens?\b/, ["paraben"]],
  [/\bretinol\b/, ["retinol"]],
  [/\bvitamine c\b/, ["ascorbic acid", "ascorbyl"]],
  [/\bacide salicylique\b/, ["salicylic acid"]],
  [/\bacide glycolique\b/, ["glycolic acid"]],
  [/\bglycerine\b/, ["glycerin"]],
  [/\b(ble|gluten)\b/, ["triticum"]],
  [/\bsoja\b/, ["glycine soja", "glycine max"]],
  [/\bnoisettes?\b/, ["corylus"]],
  [/\b(arachides?|cacahuetes?)\b/, ["arachis"]],
  [/\bsesame\b/, ["sesamum"]],
  [/\b(huile minerale|paraffine|vaseline)\b/, ["huile-minerale"]],
];

const REFUSE =
  /\b(detest\w*|hais|horreur|allerg\w*|intoleran\w*|evit\w*|sans|fui[st]?|reagi[st]?|irrit\w*|supporte(nt)? (pas|plus|mal)|aime(nt)? (pas|plus)|veu(x|t|lent) (pas|plus)|plus jamais)\b/;
const PAS_REFUSE = /\b(pas|jamais|aucune?) (\w+ )?(allerg|intoleran)\w*|\b(irrite|reagis|reagit) (pas|jamais)\b/;

const noms = (texte: string): string[] => {
  const dit = ` ${plat(texte)} `;
  return MOTS.filter(([mot]) => mot.test(dit)).flatMap(([, n]) => n);
};

/** Les noms à écarter : sa case « à éviter », et avec l'accord ses refus écrits ailleurs. */
export function nomsRefuses(prefs: Record<string, unknown> | null | undefined): string[] {
  const peau = (profilPourIA(prefs)?.skin ?? {}) as Record<string, unknown>;
  const trouves = Object.entries(peau).flatMap(([cle, v]) => {
    if (typeof v !== "string") return [];
    if (cle === "allergiesFreeform") return noms(v);
    if (!cle.startsWith("other")) return [];
    return v.split(/[.,;:!?\n·]|\bmais\b/i)
      .filter((t) => REFUSE.test(plat(t)) && !PAS_REFUSE.test(plat(t)))
      .flatMap(noms);
  });
  return [...new Set(trouves)];
}
