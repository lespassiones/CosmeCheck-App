/**
 * Ce que la personne refuse avec SES mots (« je déteste l'odeur de coco »), relié aux noms
 * d'une vraie liste d'ingrédients (« Cocos Nucifera Oil »). Un seul lexique pour l'appli
 * (fiche, routine, remplaçants), le score personnel et Perle.
 *
 * Un mot trouvé dans la liste compte comme une chose à éviter cochée : même baisse du
 * score, même phrase. Un mot absent du lexique, ou de la liste, ne change rien.
 * Pur, sans import, et rien n'est noté ici.
 */

export interface MotEvite {
  /** « Coco » : son nom à l'écran. */
  nom: string;
  /** « de la coco » : après « Contient ». */
  phrase: string;
  /** Comment la personne le dit, sans accents. */
  dit: RegExp;
  /** Cherché dans chaque nom de la liste. */
  has?: readonly string[];
  /** Le nom entier, et lui seul : « Cetearyl Alcohol » n'est pas de l'alcool. */
  exact?: readonly string[];
  /** Ce que le filtre de Perle (`advisor-agent/productGuard.ts`) attend, si ce n'est pas `has`. */
  perle?: readonly string[];
}

export const LEXIQUE: readonly MotEvite[] = [
  { nom: "Coco", phrase: "de la coco", dit: /\bcoco\b/, has: ["cocos nucifera", "coconut"] },
  // « le parfum de coco » parle d'une odeur précise, pas de tous les parfums.
  { nom: "Parfum", phrase: "du parfum", dit: /\b(parfums?|parfumee?s?|fragrances?)\b(?! (de|du|des|d|a la|au|aux) )/, has: ["parfum", "fragrance"], perle: ["parfum"] },
  {
    nom: "Alcool",
    phrase: "de l'alcool",
    dit: /\balcools?\b/,
    exact: ["alcohol", "alcohol denat.", "alcohol denat", "sd alcohol", "sd alcohol 40", "sd alcohol 40-b", "ethanol", "ethyl alcohol"],
    perle: ["alcool"],
  },
  { nom: "Lanoline", phrase: "de la lanoline", dit: /\blanoline\b/, has: ["lanolin"] },
  { nom: "Karité", phrase: "du karité", dit: /\bkarite\b/, has: ["butyrospermum"] },
  { nom: "Argan", phrase: "de l'argan", dit: /\bargan\b/, has: ["argania"] },
  { nom: "Ricin", phrase: "du ricin", dit: /\bricin\b/, has: ["ricinus communis", "castor oil"] },
  { nom: "Avocat", phrase: "de l'avocat", dit: /\bavocat\b/, has: ["persea gratissima"] },
  { nom: "Amande", phrase: "de l'amande", dit: /\bamandes?\b/, has: ["prunus amygdalus"] },
  { nom: "Olive", phrase: "de l'olive", dit: /\bolives?\b/, has: ["olea europaea"] },
  { nom: "Jojoba", phrase: "du jojoba", dit: /\bjojoba\b/, has: ["simmondsia"] },
  { nom: "Aloe vera", phrase: "de l'aloe vera", dit: /\baloe\b/, has: ["aloe barbadensis"] },
  { nom: "Cire d'abeille", phrase: "de la cire d'abeille", dit: /\bcire d abeille\b/, has: ["cera alba", "beeswax"] },
  { nom: "Propolis", phrase: "de la propolis", dit: /\bpropolis\b/, has: ["propolis"] },
  { nom: "Lavande", phrase: "de la lavande", dit: /\blavande\b/, has: ["lavandula"] },
  { nom: "Arbre à thé", phrase: "de l'arbre à thé", dit: /\b(tea tree|arbre a the)\b/, has: ["melaleuca alternifolia"] },
  { nom: "Menthe", phrase: "de la menthe", dit: /\bmenth(e|ol)\b/, has: ["mentha", "menthol"] },
  { nom: "Silicones", phrase: "des silicones", dit: /\bsilicones?\b/, has: ["dimethicon", "methicone", "siloxane"], perle: ["silicone"] },
  { nom: "Sulfates", phrase: "des sulfates", dit: /\bsulfates?\b/, has: ["laureth sulfate", "lauryl sulfate", "coco-sulfate", "coco sulfate"], perle: ["sulfate"] },
  { nom: "Parabènes", phrase: "des parabènes", dit: /\bparabenes?\b|\bparabens?\b/, has: ["paraben"] },
  { nom: "Rétinol", phrase: "du rétinol", dit: /\bretinol\b/, has: ["retinol", "retinal", "retinyl"], perle: ["retinol"] },
  { nom: "Vitamine C", phrase: "de la vitamine C", dit: /\bvitamine c\b/, has: ["ascorbic acid", "ascorbyl"] },
  { nom: "Acide salicylique", phrase: "de l'acide salicylique", dit: /\bacide salicylique\b/, has: ["salicylic acid"] },
  { nom: "Acide glycolique", phrase: "de l'acide glycolique", dit: /\bacide glycolique\b/, has: ["glycolic acid"] },
  { nom: "Glycérine", phrase: "de la glycérine", dit: /\bglycerine\b/, has: ["glycerin"] },
  { nom: "Blé", phrase: "du blé", dit: /\b(ble|gluten)\b/, has: ["triticum"] },
  { nom: "Soja", phrase: "du soja", dit: /\bsoja\b/, has: ["glycine soja", "glycine max"] },
  { nom: "Noisette", phrase: "de la noisette", dit: /\bnoisettes?\b/, has: ["corylus"] },
  { nom: "Arachide", phrase: "de l'arachide", dit: /\b(arachides?|cacahuetes?)\b/, has: ["arachis"] },
  { nom: "Sésame", phrase: "du sésame", dit: /\bsesame\b/, has: ["sesamum"] },
  {
    nom: "Huile minérale",
    phrase: "de l'huile minérale",
    dit: /\b(huile minerale|paraffine|vaseline)\b/,
    has: ["paraffinum liquidum", "mineral oil", "petrolatum"],
    perle: ["huile-minerale"],
  },
];

export const plat = (s: string): string =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, " ");

const REFUSE =
  /\b(detest\w*|hais|horreur|allerg\w*|intoleran\w*|(?<!m )evit\w*|fui[st]?|reagi[st]?|irrit\w*|supporte(nt)? (pas|plus|mal)|aime(nt)? (pas|plus)|veu(x|t|lent) (pas|plus)|plus jamais)\b/;
/** « pas allergique au parfum », « ça ne m'irrite pas » : le contraire d'un refus. */
const PAS_REFUSE = /\b(pas|jamais|aucune?) (\w+ )?(allerg|intoleran)\w*|\b(irrite|reagis|reagit) (pas|jamais)\b/;

const bouts = (texte: string): string[] =>
  texte.split(/[.,;:!?\n·]|\bmais\b/i).map((t) => t.replace(/\s+/g, " ").trim()).filter((t) => t && !PAS_REFUSE.test(plat(t)));

/**
 * Les bouts de phrase qui refusent quelque chose : « je déteste l'odeur de coco ». « Sans »
 * ne refuse que ce qui le suit (« huile de coco, sans résultat » n'est pas un refus), et un
 * cuir chevelu « irrité » n'accuse personne, à la différence de « m'a irrité ».
 */
export const refus = (texte: string): string[] =>
  bouts(texte.replace(/(?<!\b(a|ont) )irritée?s?/gi, "")).flatMap((t) =>
    REFUSE.test(plat(t)) ? [t] : /\bsans\b/i.test(t) ? [t.slice(t.search(/\bsans\b/i))] : []
  );

/** Les mots d'un texte où tout est refusé (« Ce que tu préfères éviter »). */
export function motsDits(texte: string): MotEvite[] {
  const dits = bouts(texte).map((t) => ` ${plat(t)} `);
  return LEXIQUE.filter((m) => dits.some((d) => m.dit.test(d)));
}

/** Les mots refusés dans le profil : sa case « à éviter », et ses refus écrits ailleurs. */
export const motsRefuses = (aEviter: string | null | undefined, ailleurs: readonly string[] = []): MotEvite[] =>
  motsDits([aEviter ?? "", ...ailleurs.flatMap(refus)].join("\n"));

/** Ces noms-là se cherchent en fin de mot : Methylparaben, Cyclopentasiloxane. */
const FINALES = ["paraben", "dimethicon", "methicone", "siloxane"];

/** L'ingrédient est-il vraiment celui-là ? « Polyglycerin-3 » n'est pas de la glycérine. */
export function estCeMot(mot: MotEvite, ...noms: (string | null | undefined)[]): boolean {
  return noms.some((brut) => {
    const nom = plat(brut ?? "").replace(/\s+/g, " ").trim();
    if (!nom) return false;
    if (mot.exact?.includes(nom)) return true;
    return (mot.has ?? []).some((h) => FINALES.includes(h) ? nom.includes(h) : ` ${nom.replace(/[^a-z0-9-]/g, " ")}`.includes(` ${h}`));
  });
}

interface Ingredient {
  position: number;
  input?: string | null;
  name?: string | null;
}

export interface MotTrouve {
  kind: "ingredient";
  slug: string;
  label: string;
  position: number;
  inciName: string;
}

/**
 * Les mots refusés vraiment présents, au format des choses à éviter cochées. Un mot déjà
 * couvert par une case cochée (`deja`) ne compte pas deux fois ; un mot ne compte qu'une
 * fois même si deux ingrédients le portent (même `slug`).
 */
export function motsTrouves(items: readonly Ingredient[], mots: readonly MotEvite[], deja: readonly { position: number }[] = []): MotTrouve[] {
  const couverts = new Set(deja.map((d) => d.position));
  return mots.flatMap((mot) => {
    const ici = items.filter((i) => estCeMot(mot, i.name, i.input));
    if (ici.some((i) => couverts.has(i.position))) return [];
    return ici.map((i) => ({
      kind: "ingredient" as const,
      slug: `mot:${plat(mot.nom)}`,
      label: mot.nom,
      position: i.position,
      inciName: (i.name ?? i.input ?? "").trim(),
    }));
  });
}
