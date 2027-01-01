/**
 * Le rayon d'un produit, choisi par l'IA dans NOTRE liste, jamais inventé.
 *
 * Avant le 01/01/2027, elle écrivait le chemin qu'elle voulait : 108 fois sur 109 il n'existait
 * pas au catalogue, et l'appli cherchait des alternatives dans un rayon vide.
 *
 * Ici la partie pure : la consigne, la demande, la lecture stricte de la réponse. L'appel est
 * dans `ai.ts` (`choisirRayon`). Essais : `lib/__tests__/rayon.test.ts`, et la fonction entière
 * avec une IA simulée dans `rayon.test.ts`.
 */
import { LISTE_RAYONS, RAYONS } from "../_shared/rayons.ts";

/** À monter si la consigne ou la liste change : les réponses gardées sont alors redemandées. */
export const RAYON_VERSION = 1;

/** Ce que la personne reconnaît sur son flacon, et le rayon où ça mène. */
export type Choix = { dire: string; rayon: string };

export type Rayon = {
  /** `null` : rien d'assez sûr, on n'écrit rien. */
  rayon: string | null;
  /** L'IA hésite : de quoi demander « C'est quoi ? » (`kindsFor` dans l'appli). */
  choix?: Choix[];
};

export type Produit = {
  nom: string | null | undefined;
  marque: string | null | undefined;
  /** Le type écrit par la personne ou lu sur l'étiquette. */
  type: string | null | undefined;
  /** La liste d'ingrédients, telle quelle. */
  inci: string;
};

export const CONSIGNE_RAYON = `Tu ranges un produit cosmétique dans UN rayon de cette liste, et un seul.
Chaque ligne : chemin de la famille, puis ses rayons. Tu rends le chemin complet, écrit exactement comme ici, par exemple "coiffure/shampooing/shampooing-classique".

${LISTE_RAYONS}

Règles :
- Ce que le nom dit du produit passe avant ses ingrédients. « Lait capillaire » va avec les cheveux, jamais avec le corps.
- Un produit qui protège du soleil (SPF, IP, solaire) va toujours dans produit-solaire/creme-solaire, même s'il est teinté ou anti-âge. Un fond de teint ou une BB crème avec SPF reste dans le maquillage.
- Un produit pour bébé ou enfant va dans un rayon bébé ou enfant.
- Avec un nom clair, "sur": true et pas de "choix".
- Sans nom, ou si tu hésites entre des gestes différents (laver, hydrater, coiffer) : "sur": false, ton meilleur rayon, et "choix" : 2 à 4 possibilités, de la plus probable à la moins probable. "dire" est ce que la personne reconnaît en regardant son flacon, trois mots au plus : « Un shampooing », « Un gel douche », « Une crème visage ».
- Ce n'est pas un cosmétique, ou le texte n'est pas une liste d'ingrédients : "rayon": null, "choix": [].
Réponds en JSON : {"rayon":"...","sur":false,"choix":[{"dire":"...","rayon":"..."}]}`;

const net = (v: string | null | undefined): string => (v ?? "").replace(/\s+/g, " ").trim();

/** Le produit, tel que l'IA le voit. Rien sur la personne. */
export function demandeRayon(p: Produit): string {
  const nom = net([p.marque, p.nom].filter(Boolean).join(" ")).slice(0, 200) || "(sans nom)";
  const type = net(p.type).slice(0, 80);
  const premiers = p.inci.split(/[,;•·]/).slice(0, 12).map(net).join(", ").slice(0, 400);
  return `Produit : ${nom}${type ? `\nType annoncé : ${type}` : ""}\nPremiers ingrédients : ${premiers}`;
}

/** Une marque seule ne dit pas ce qu'est le produit. */
export function aUnNom(p: Produit): boolean {
  const nom = net(p.nom).toLowerCase();
  return nom !== "" && nom !== net(p.marque).toLowerCase();
}

/**
 * Lit la réponse : un rayon absent de la liste ne compte pas, ni pour elle ni dans ses choix.
 * Jette si ce n'est pas une réponse : une panne ne se garde pas.
 */
export function lireRayon(reponse: string, nomme: boolean): Rayon {
  const lu = JSON.parse(reponse) as { rayon?: unknown; sur?: unknown; choix?: unknown };
  if (lu?.rayon === undefined) throw new Error("réponse sans rayon");
  const existe = (v: unknown): string | null => (typeof v === "string" && RAYONS.has(v.trim()) ? v.trim() : null);
  const rayon = existe(lu.rayon);
  // Le nom est là : son meilleur rayon suffit, même quand elle hésite.
  if (rayon && (nomme || lu.sur !== false)) return { rayon };
  const choix: Choix[] = [];
  for (const c of Array.isArray(lu.choix) ? lu.choix : []) {
    const la = existe(c?.rayon), dire = typeof c?.dire === "string" ? net(c.dire) : "";
    // L'appli n'affiche ni un libellé trop long ni un tiret long.
    if (la && dire && dire.length <= 28 && !/[—–]/.test(dire) && !choix.some((d) => d.rayon === la)) choix.push({ dire, rayon: la });
  }
  return choix.length > 1 ? { rayon: null, choix: choix.slice(0, 4) } : { rayon: null };
}
