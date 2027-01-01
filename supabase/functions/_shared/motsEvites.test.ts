/**
 * Le score personnel de la vraie fonction : une chose refusée avec ses mots fait la même
 * baisse qu'un ingrédient coché, sans compter deux fois ni devenir un « actif utile ».
 */
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { enforceCompatibility } from "../personal-insights/lib.ts";
import { motsDuProfil } from "./accordSante.ts";
import { motsTrouves } from "./motsEvites.ts";

const LISTE = ["Aqua", "Glycerin", "Cocos Nucifera Oil"].map((name, i) => ({ position: i + 1, input: name, name }));
const mots = motsDuProfil({ skin: { otherConcerns: "je déteste l'odeur de coco" }, data_consent: { granted: true, version: 4 } });
const IA = {
  contributors: [{ ingredient: "glycérine", need: "ta peau sèche" }, { ingredient: "huile de coco", need: "ta peau sèche" }],
  against: [{ ingredient: "huile de coco", need: "ton odeur détestée" }],
  subtitle: "répond à ta peau sèche",
  relevance: "personal" as const,
};
const score = (restrictionMatches: Parameters<typeof enforceCompatibility>[1]["restrictionMatches"], forcedAgainst: { name: string; need: string }[] = []) =>
  enforceCompatibility(structuredClone(IA), { orange: 0, red: 0, scoreOver20: 19, productOnly: false, restrictionMatches, forcedAgainst })!;

Deno.test("refusé avec ses mots : la même baisse qu'un ingrédient coché, une seule fois", () => {
  const refuse = score(motsTrouves(LISTE, mots));
  const coche = score([{ kind: "ingredient", slug: "cocos-nucifera-oil", label: "Cocos Nucifera Oil", position: 3, inciName: "Cocos Nucifera Oil" }]);
  assertEquals(refuse.score, coche.score);
  assertEquals(refuse.score, 95 + 2 - 8);
  assertEquals(refuse.breakdown?.lines.filter((l) => /coco/i.test(l.label)), [{ label: "Coco : ta restriction", points: -8 }]);
});

Deno.test("sans l'ingrédient dans la liste, rien ne bouge", () => {
  assertEquals(motsTrouves(LISTE.slice(0, 2), mots), []);
  assert(mots.length === 1);
});

Deno.test("allergie écrite : une seule baisse, et elle reste dite", () => {
  const c = score(motsTrouves(LISTE, mots), [{ name: "Cocos Nucifera Oil", need: "ton allergie (coco)" }]);
  assertEquals(c.score, 89);
  assert(c.subtitle.includes("ton allergie"));
});
