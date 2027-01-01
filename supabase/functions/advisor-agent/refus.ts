/**
 * Ce que la personne refuse avec ses mots, en noms que `productGuard.ts` retrouve dans une
 * composition. Perle dit « je n'ai pas retenu les produits avec coco » : c'est le filtre
 * qui le garantit, pas le modèle. Le lexique est partagé : `_shared/motsEvites.ts`.
 */
import { motsDuProfil } from "../_shared/accordSante.ts";

/** Les noms à écarter : sa case « à éviter », et avec l'accord ses refus écrits ailleurs. */
export const nomsRefuses = (prefs: Record<string, unknown> | null | undefined): string[] =>
  motsDuProfil(prefs).flatMap((m) => [...(m.perle ?? m.has ?? [])]);
