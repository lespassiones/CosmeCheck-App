/**
 * Le score personnel de la vraie fonction : une chose refusée avec ses mots fait la même
 * baisse qu'un ingrédient coché, sans compter deux fois ni devenir un « actif utile ».
 */
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { habiller } from "../personal-insights/lib.ts";
import { calculer, type ScoreItem } from "../personal-insights/score.ts";
import { motsDuProfil } from "./accordSante.ts";
import { motsTrouves } from "./motsEvites.ts";
import type { RestrictionMatch } from "./restrictions.ts";

const LISTE: ScoreItem[] = ["Aqua", "Glycerin", "Cocos Nucifera Oil"].map((name, i) => ({ position: i + 1, input: name, name, slug: null, colorRating: "Vert", tags: null }));
const mots = motsDuProfil({ skin: { otherConcerns: "je déteste l'odeur de coco" }, data_consent: { granted: true, version: 4 } });
const score = (evitees: RestrictionMatch[], contre: { name: string; need: string }[] = []) => {
  const calcul = calculer({ items: LISTE, note: 19, trouvees: { evitees, deduites: [] }, contre, productOnly: false });
  return habiller(calcul, "répond à ta peau sèche", { productOnly: false, orange: 0, red: 0, forcedAgainst: contre });
};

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
