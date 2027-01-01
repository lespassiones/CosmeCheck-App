/**
 * Le rayon choisi par l'IA, dans la vraie fonction `analyser`, avec une IA et une base simulées :
 * ce qui est écrit, quand, et ce que l'appli reçoit (celles déjà installées comprises).
 *   npx deno test --no-lock --no-check --allow-env --allow-net --allow-read \
 *     --config supabase/functions/deno.json supabase/functions/analyser/rayon.test.ts
 */
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";

const SHAMPOOING = "coiffure/shampooing/shampooing-classique";
const DEO = "hygiene-du-corps/deodorant/deodorant-spray";
const CHOIX = [{ dire: "Un shampooing", rayon: SHAMPOOING }, { dire: "Un déodorant", rayon: DEO }];
const INCI = ["AQUA", "GLYCERIN", "SODIUM LAURETH SULFATE", "PARFUM", "ALCOHOL DENAT."];
const CODE = "3600000000001";
const ID = "00000000-0000-4000-8000-000000000001";
/** Ce que les applis installées lisent : ni une clé de moins, ni une de plus. */
const CLES = [
  "addedToRoutine", "aliasesUsed", "analysisId", "category", "counts", "euFragranceAllergens", "items", "observations",
  "productType", "score", "scoreLabel", "scoreTone", "spectrum", "suggestions", "synthesis",
];

const items = INCI.map((nom, i) => ({
  position: i + 1, input: nom, slug: nom.toLowerCase(), name: nom, tags: [], colorRating: "Vert", primaryFunction: "essai",
  allFunctions: [], translationFr: nom, casNumber: null, thresholdLabel: null, confidence: 1,
}));

// deno-lint-ignore no-explicit-any
type Ligne = Record<string, any>;
const neuf = () => ({
  /** Ce que l'IA répond quand on lui demande le rayon. */
  ia: { rayon: SHAMPOOING, sur: true } as unknown,
  delai: 0,
  panne: false,
  /** La ligne du catalogue, et l'analyse déjà calculée du produit. */
  catalogue: null as Ligne | null,
  calcule: null as Ligne | null,
  garde: new Map<string, unknown>(),
  demandes: [] as string[],
  ecrits: [] as string[],
  analyse: null as Ligne | null,
  partage: null as Ligne | null,
});
let monde = neuf();

const rendre = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { "content-type": "application/json" } });
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ici = (m: typeof monde) => m === monde;

globalThis.fetch = async (entree: RequestInfo | URL, init?: RequestInit) => {
  const m = monde, req = new Request(entree, init), url = new URL(req.url);
  const texte = req.method === "GET" || req.method === "HEAD" ? "" : await req.text();
  if (/openai/.test(url.host)) {
    const rayon = texte.includes("Tu ranges un produit");
    if (rayon) {
      m.demandes.push(JSON.parse(texte).messages[1].content);
      await pause(m.delai);
      if (m.panne) return rendre({ error: { message: "en panne" } }, 400);
    }
    const contenu = JSON.stringify(rayon ? m.ia : { category: "shampooing" });
    return rendre({ id: "c", object: "chat.completion", model: "essai", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: contenu } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  }
  if (url.host !== "base.test" || !ici(m)) return rendre([], 404);
  if (url.pathname === "/auth/v1/user") return rendre({ id: ID, aud: "authenticated", role: "authenticated", email: "essai@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-12-31T00:00:00Z" });
  const quoi = url.pathname.split("/").pop();
  const corps = texte ? JSON.parse(texte) : {};
  if (url.pathname.includes("/rpc/")) {
    if (quoi === "cosme_check_check_rate_limit") return rendre({ ok: true, remaining: 10, reset_at: "" });
    if (quoi === "cosme_check_get_product_analysis") return rendre(m.calcule);
    if (quoi === "cosme_check_upsert_analysis") { m.analyse = corps; return rendre("00000000-0000-4000-8000-0000000000a1"); }
    if (quoi === "cosme_check_upsert_product_analysis") { m.partage = corps; return rendre(null); }
    return rendre([]);
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    if (quoi === "analyses" && corps.category_precise) m.ecrits.push(corps.category_precise);
    if (quoi === "ai_cache") m.garde.set(corps.cache_key, corps.result);
    return rendre([], 201);
  }
  const cle = (url.searchParams.get("cache_key") ?? "").replace(/^eq\./, "");
  const lignes = quoi === "catalog" && m.catalogue ? [m.catalogue] : quoi === "ai_cache" && m.garde.has(cle) ? [{ result: m.garde.get(cle) }] : [];
  if ((req.headers.get("accept") ?? "").includes("vnd.pgrst.object")) return lignes.length ? rendre(lignes[0]) : rendre({ code: "PGRST116", message: "0 rows", details: "The result contains 0 rows" }, 406);
  return rendre(lignes);
};

for (const [k, v] of Object.entries({ OPENAI_API_KEY: "essai", SUPABASE_URL: "http://base.test", SUPABASE_SERVICE_ROLE_KEY: "essai", SUPABASE_ANON_KEY: "essai" })) Deno.env.set(k, v);
for (const k of ["ANTHROPIC_API_KEY", "MISTRAL_API_KEY"]) Deno.env.delete(k);

let handler: ((req: Request) => Promise<Response>) | null = null;
// `Deno.serve` n'a qu'un lecteur depuis Deno 2.8 : il se remplace, il ne s'affecte pas.
// deno-lint-ignore no-explicit-any
Object.defineProperty(Deno, "serve", { configurable: true, value: (a: any, b: any) => { handler = typeof a === "function" ? a : b; return { finished: Promise.resolve() }; } });
await import("./index.ts");

const catalogue = (category: string | null) => ({ score: 15, category, ingredients_text: INCI.join(", ") });
const calcule = (category: string) => ({ items, category, catalogCategory: category, score: 15, scoreLabel: "Bon", scoreTone: "vert", observations: [], spectrum: { top5: ["Vert"], top10: ["Vert"] } });

const essai = (nom: string, reglages: Partial<typeof monde>, corps: Ligne, verifier: (r: { lu: Ligne; ms: number }) => void | Promise<void>) =>
  Deno.test({
    name: nom, sanitizeOps: false, sanitizeResources: false,
    fn: async () => {
      monde = Object.assign(neuf(), reglages);
      const debut = Date.now();
      const rep = await handler!(new Request("http://base.test/functions/v1/analyser", {
        method: "POST", headers: { "content-type": "application/json", Authorization: "Bearer essai", "x-forwarded-for": "192.0.2.1" },
        body: JSON.stringify({ text: INCI.join(", "), withSynthesis: false, ...corps }),
      }));
      const lu = await rep.json();
      assertEquals(rep.status, 200, JSON.stringify(lu));
      await verifier({ lu, ms: Date.now() - debut });
    },
  });
const cles = (o: Ligne) => Object.keys(o).sort();
const NOMME = { productLabel: "Lait lavant", brand: "Essai" };

essai("avec un nom : un vrai rayon, écrit avant de répondre, et rien de plus dans la réponse", {}, NOMME, ({ lu }) => {
  assertEquals(monde.ecrits, [SHAMPOOING]);
  assertEquals(cles(lu), CLES);
  assertEquals(monde.demandes, [`Produit : Essai Lait lavant\nPremiers ingrédients : ${INCI.join(", ")}`]);
});

essai("un rayon inventé n'est jamais écrit", { ia: { rayon: "coiffure/soins-capillaires/lait", sur: true } }, NOMME, ({ lu }) => {
  assertEquals(monde.ecrits, []);
  assertEquals(cles(lu), CLES);
});

essai("sans nom, elle hésite : rien d'écrit, ses choix dans l'analyse et la réponse, pas dans le cache partagé",
  { ia: { rayon: SHAMPOOING, sur: false, choix: CHOIX } }, { productEan: CODE }, ({ lu }) => {
    assertEquals(monde.ecrits, []);
    assertEquals([lu.choix, monde.analyse!.p_result_json.choix], [CHOIX, CHOIX]);
    assertEquals(cles(lu), [...CLES, "choix"].sort());
    assert(monde.partage, "le produit est bien gardé pour les autres");
    assert(!JSON.stringify(monde.partage).includes("choix"));
  });

essai("IA lente : la réponse part à 1,5 s, le rayon s'écrit après", { delai: 2200 }, NOMME, async ({ lu, ms }) => {
  assert(ms >= 1400 && ms < 2100, `${ms} ms`);
  assertEquals([monde.ecrits, lu.choix], [[], undefined]);
  await pause(1100);
  assertEquals(monde.ecrits, [SHAMPOOING]);
});

essai("IA en panne : l'analyse est rendue, rien n'est écrit ni gardé", { panne: true }, NOMME, ({ lu }) => {
  assertEquals([monde.ecrits, cles(lu)], [[], CLES]);
  assert(![...monde.garde.keys()].some((k) => k.startsWith("rayon:")));
});

for (const [nom, dejaCalcule] of [["jamais analysé", false], ["déjà analysé", true]] as const) {
  const produit = (category: string) => ({ catalogue: catalogue(category), calcule: dejaCalcule ? calcule(category) : null });
  essai(`produit du catalogue dans un vrai rayon, ${nom} : aucun appel à l'IA`, produit(DEO), { ...NOMME, productEan: CODE }, ({ lu }) => {
    assertEquals([monde.demandes, monde.ecrits, lu.category], [[], [], DEO]);
    assertEquals(monde.partage === null, dejaCalcule, "le bon chemin : un produit déjà calculé n'est pas recalculé");
  });
  essai(`produit du catalogue dans un fourre-tout, ${nom} : le rayon est demandé, la catégorie du catalogue reste`, produit("parapharmacie"), { ...NOMME, productEan: CODE }, ({ lu }) => {
    assertEquals([monde.demandes.length, monde.ecrits, lu.category, lu.choix], [1, [SHAMPOOING], "parapharmacie", undefined]);
  });
}

essai("le même produit, redemandé : la réponse gardée sert, sans nouvel appel", {}, NOMME, async () => {
  const garde = monde.garde;
  assertEquals([...garde.keys()].filter((k) => k.startsWith("rayon:1:")).length, 1);
  monde = Object.assign(neuf(), { garde });
  await handler!(new Request("http://base.test/functions/v1/analyser", {
    method: "POST", headers: { "content-type": "application/json", Authorization: "Bearer essai", "x-forwarded-for": "192.0.2.1" },
    body: JSON.stringify({ text: INCI.join(", "), withSynthesis: false, ...NOMME }),
  }));
  assertEquals([monde.demandes, monde.ecrits], [[], [SHAMPOOING]]);
});
