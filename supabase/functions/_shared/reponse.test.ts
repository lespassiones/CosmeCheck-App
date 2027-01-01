/**
 * Une réponse de Perle : jamais perdue si l'IA tombe, jamais prise deux fois pour la même
 * analyse. Les vraies fonctions, avec une IA et des tables simulées, mais le VRAI SQL des
 * réponses, dans une base à part (jamais la base locale partagée ni la vraie) :
 *   ESSAI_PG=postgres://postgres:postgres@127.0.0.1:54799/postgres  (schéma, puis 20270101_2_reponses_reserver.sql)
 *   deno test --no-lock --no-check --allow-env --allow-net --allow-read \
 *     --config supabase/functions/deno.json supabase/functions/_shared/reponse.test.ts
 */
import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import pg from "npm:pg@8";

const PG = Deno.env.get("ESSAI_PG");
const pool = PG ? new pg.Pool({ connectionString: PG, max: 20 }) : null;
// deno-lint-ignore no-explicit-any
const sql = async (q: string, v: unknown[] = []): Promise<any[]> => (await pool!.query(q, v)).rows;

const ID = "00000000-0000-4000-8000-0000000000e1";
const AID = "00000000-0000-4000-8000-0000000000a1";
const BID = "00000000-0000-4000-8000-0000000000b1";
const INCI = ["AQUA", "GLYCERIN", "RETINOL", "PARFUM"];
const items = INCI.map((nom, i) => ({ position: i + 1, input: nom, slug: nom.toLowerCase(), name: nom, tags: [], colorRating: "Vert", primaryFunction: "essai" }));
const BLOC = { title: "Essai", description: "Un texte d'essai.", tone: "neutre" };
const IA_BLOCS = JSON.stringify({ goals: BLOC, skin: BLOC, watch: BLOC, compatibility: { contributors: [], against: [], subtitle: "", relevance: "personal" } });
const IA_PROMESSES = JSON.stringify({ product_type: "serum", promises: [{ label: "Hydrate", excerpt: "hydrate la peau", verdict: "tenue", score: 80, found: [{ slug: "glycerin", evidence: "documented" }], missing: [], is_absence: false }], unverifiable: [] });
const IA_COMPARE = JSON.stringify({ portraitA: "Plus riche.", portraitB: "Plus léger.", common: "Hydratants.", howToChoose: "Selon ta peau." });
const IA_CONFLITS = JSON.stringify({ additional_conflicts: [], overall_note: "Rien de gênant." });
const IA_RANGE = JSON.stringify({ placements: [{ itemId: "p0", timeOfDay: "morning", reason: "léger" }, { itemId: "p1", timeOfDay: "evening", reason: "riche" }] });

type Ia = "bonne" | "panne" | "fige" | "vide" | "illisible" | "rien" | "produits";
// deno-lint-ignore no-explicit-any
const monde = { ia: "bonne" as Ia, delai: 0, appels: 0, baseCoupee: false, analyse: {} as any, coherences: [] as any[], partage: null as any, iaCache: new Map<string, unknown>(), texte: "" };

const rendre = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { "content-type": "application/json" } });
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Une RPC des réponses, jouée pour de vrai. `authenticated` passe par les droits de l'appli. */
async function rpcReelle(nom: string, args: Record<string, unknown>, service: boolean) {
  const c = await pool!.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)", [JSON.stringify({ sub: ID, role: service ? "service_role" : "authenticated" }), ID]);
    await c.query(`set local role ${service ? "service_role" : "authenticated"}`);
    const cles = Object.keys(args);
    const r = await c.query(`select public.${nom}(${cles.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`, cles.map((k) => args[k]));
    await c.query("commit");
    return rendre(r.rows[0].r);
  } catch (e) {
    await c.query("rollback");
    return rendre({ code: "42501", message: (e as Error).message }, 403);
  } finally {
    c.release();
  }
}

const vraiFetch = globalThis.fetch;
globalThis.fetch = async (entree: RequestInfo | URL, init?: RequestInit) => {
  const req = new Request(entree, init);
  const url = new URL(req.url);
  if (!/openai|anthropic|mistral|base\.test/.test(url.host)) return vraiFetch(req);
  const texte = req.method === "GET" || req.method === "HEAD" ? "" : await req.text();
  if (url.host !== "base.test") {
    monde.appels++;
    await pause(monde.delai);
    if (monde.ia === "fige") await new Promise(() => {});
    if (monde.ia === "panne") return rendre({ error: { message: "en panne", code: "server_error" } }, 500);
    // Perle cherche d'abord dans le catalogue, puis répond avec ce qu'elle a trouvé.
    if (monde.ia === "produits") {
      const outil = monde.appels === 1 ? ["search_products", { form: "crème visage", terms: [] }] : ["answer", { text: "Trois crèmes simples pour ta peau sèche.", product_eans: ["3000000000001"], followup_question: null, product_offer: "offer" }];
      return rendre({ id: "c", object: "chat.completion", model: "essai", choices: [{ index: 0, finish_reason: "tool_calls", message: { role: "assistant", content: null, tool_calls: [{ id: `o${monde.appels}`, type: "function", function: { name: outil[0], arguments: JSON.stringify(outil[1]) } }] } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
    }
    const contenu = monde.ia === "vide" ? "" : texte.includes("search_products") ? "Bois de l'eau et mets une crème simple matin et soir." : monde.ia === "illisible" ? "{}" : monde.ia === "rien" ? '{"product_type":"serum","promises":[],"unverifiable":[]}' : texte.includes("json_schema") ? IA_PROMESSES : monde.texte;
    return rendre({ id: "c", object: "chat.completion", model: "essai", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: contenu } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  }
  if (url.pathname === "/auth/v1/user") return rendre({ id: ID, aud: "authenticated", role: "authenticated", email: "essai@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-12-31T00:00:00Z" });
  const rpc = /\/rpc\/(.+)$/.exec(url.pathname)?.[1];
  if (rpc && /credit/.test(rpc)) {
    if (monde.baseCoupee) return rendre({ message: "base injoignable" }, 503);
    return await rpcReelle(rpc, JSON.parse(texte || "{}"), req.headers.get("authorization") === "Bearer cle-service");
  }
  if (rpc === "cosme_check_recommend_products") return rendre([1, 2, 3].map((i) => ({ ean: `300000000000${i}`, brand: "Essai", name: `Crème ${i}`, category: "creme visage", score: 17, score_label: "Excellent", score_tone: "vert", count_total: 9, image_url: null, ingredients_text: "AQUA, GLYCERIN" })));
  if (rpc) return rendre(rpc === "cosme_check_check_rate_limit" ? { ok: true, remaining: 10, reset_at: "" } : []);
  const table = url.pathname.split("/").pop();
  const un = (req.headers.get("accept") ?? "").includes("vnd.pgrst.object");
  if (req.method !== "GET" && req.method !== "HEAD") {
    if (table === "analyses") Object.assign(monde.analyse, JSON.parse(texte));
    if (table === "coherence_cache") monde.partage = JSON.parse(texte);
    if (table === "ai_cache") monde.iaCache.set(JSON.parse(texte).cache_key, JSON.parse(texte).result);
    if (table === "coherence_analyses") {
      monde.coherences.push({ id: `c${monde.coherences.length + 1}`, ...JSON.parse(texte) });
      return rendre({ id: `c${monde.coherences.length}` }, 201);
    }
    return rendre([], 201);
  }
  // deno-lint-ignore no-explicit-any
  const lignes: any[] = table === "analyses" ? [structuredClone(monde.analyse), { ...monde.analyse, id: BID, name: "Crème", product_label: "Crème" }].filter((a) => (url.searchParams.get("id") ?? "").includes(a.id))
    : table === "coherence_cache" ? (monde.partage ? [monde.partage] : [])
    : table === "ai_cache" ? [...monde.iaCache].filter(([k]) => url.searchParams.get("cache_key") === `eq.${k}`).map(([, result]) => ({ result }))
    : table === "user_profiles" ? [{ id: ID, preferences: { skin: { skinTypeFace: "sensible", concerns: ["rougeurs"] }, data_consent: { version: 3, accepted: true } } }]
    : table === "coherence_analyses" ? [...monde.coherences].reverse().slice(0, 1) : [];
  if (un) return lignes.length ? rendre(lignes[0]) : rendre({ code: "PGRST116", message: "0 rows", details: "The result contains 0 rows" }, 406);
  return rendre(lignes);
};

for (const [k, v] of Object.entries({
  OPENAI_API_KEY: "essai", MISTRAL_API_KEY: "essai", SUPABASE_URL: "http://base.test", SUPABASE_SERVICE_ROLE_KEY: "cle-service", SUPABASE_ANON_KEY: "cle-publique",
})) Deno.env.set(k, v);

type Handler = (req: Request) => Response | Promise<Response>;
let attrape: Handler | null = null;
Object.defineProperty(Deno, "serve", {
  configurable: true,
  // deno-lint-ignore no-explicit-any
  value: (a: any, b: any) => { attrape = typeof a === "function" ? a : b; return { finished: Promise.resolve() }; },
});
const charges: Record<string, Handler> = {};
async function appeler(nom: string, corps: unknown): Promise<Response> {
  if (!charges[nom]) { await import(`../${nom}/index.ts`); charges[nom] = attrape!; }
  return await charges[nom](new Request("http://base.test/functions/v1/x", {
    method: "POST", headers: { "content-type": "application/json", Authorization: "Bearer jeton-personne", "x-forwarded-for": "192.0.2.1" }, body: JSON.stringify(corps),
  }));
}
const fiche = () => appeler("personal-insights", { analysisId: AID, compat: true });
const promesse = () => appeler("coherence-analyze", { analysis_id: AID, description: "Ce sérum hydrate la peau et lisse les rides dès la première semaine." });
const perle = (stream = false) => appeler("advisor-agent", { messages: [{ role: "user", content: "Que faire pour ma peau sèche ?" }], stream });
const avec = (texte: string, nom: string, corps: unknown) => () => { monde.texte = texte; return appeler(nom, corps); };
const PRODUITS = [0, 1].map((i) => ({ itemId: `p${i}`, name: `Sérum ${i}`, category: "serum visage", ingredients: INCI, signals: ["retinol"], timeOfDay: "evening", frequency: "daily" }));
const synthese = avec("Un **bon** produit, simple et doux.", "synthesis", { analysisId: AID });
const comparaison = avec(IA_COMPARE, "compare-insights", { aId: AID, bId: BID });
const conflits = avec(IA_CONFLITS, "routine-conflicts-ai", { products: PRODUITS, profileSummary: null, deterministicFindings: [] });
const rangement = avec(IA_RANGE, "routine-organize-ai", { products: PRODUITS });
const UNE_FOIS = { fiche, promesse, synthese, comparaison, conflits, rangement };
const FONCTIONS = { ...UNE_FOIS, "Perle": () => perle() };
/** L'appli lit « synthèse nulle » (200) comme un échec : ce contrat n'a pas changé. */
const echoue = async (r: Response) => r.status >= 500 || (r.ok && (await r.clone().json()).synthesis === null);

/** Repart d'un compte neuf : `limite` réponses par semaine, plus `bonus` versées. */
async function depart(limite = 1, bonus = 0, tier = "free") {
  Object.assign(monde, { ia: "bonne", delai: 0, appels: 0, baseCoupee: false, coherences: [], partage: null, iaCache: new Map(), texte: IA_BLOCS });
  monde.analyse = { id: AID, user_id: ID, name: "Sérum", product_label: "Sérum", brand: "Essai", product_type: "sérum visage", score: 9, category: "serum visage", category_precise: "serum visage", result_json: { items, score: 9, scoreLabel: "Moyen", scoreTone: "orange", observations: [], counts: { vert: 4, jaune: 0, orange: 0, rouge: 0 }, category: "serum visage", catalogCategory: "serum visage", productType: "sérum visage" } };
  await sql("delete from auth.users where id = $1", [ID]);
  await sql("insert into auth.users (id, email) values ($1, 'essai@example.com')", [ID]);
  await sql("insert into cosme_check.user_profiles (id, tier) values ($1, $2) on conflict (id) do update set tier = excluded.tier", [ID, tier]);
  await sql("delete from cosme_check.credit_grants where user_id = $1", [ID]);
  await sql("insert into cosme_check.credit_tiers (tier, credit_amount, renewal_period) values ('free', $1, 'weekly'), ('premium', 50, 'daily') on conflict (tier) do update set credit_amount = excluded.credit_amount, renewal_period = excluded.renewal_period", [limite]);
  if (bonus) await sql("insert into cosme_check.credit_grants (user_id, amount, remaining) values ($1, $2, $2)", [ID, bonus]);
}
const reste = async () => (await (await rpcReelle("cosme_check_get_credits", {}, false)).json()).remaining as number;
const expirer = () => sql("update cosme_check.credit_reservations set expires_at = now() - interval '1 second' where user_id = $1 and status = 'reserved'", [ID]);

const essai = (name: string, fn: () => Promise<void>) => Deno.test({ name, ignore: !PG, sanitizeOps: false, sanitizeResources: false, fn });

for (const [nom, appel] of Object.entries(FONCTIONS)) {
  essai(`${nom} : succès, une réponse prise`, async () => {
    await depart(1, 2);
    const r = await appel();
    assertEquals(r.status, 200, await r.clone().text());
    assertEquals(await reste(), 2);
  });
  essai(`${nom} : IA en panne, réponse rendue, « Réessayer » en prend une seule`, async () => {
    await depart(1);
    monde.ia = "panne";
    for (let i = 0; i < 3; i++) {
      const r = await appel();
      assert(await echoue(r), `${r.status}`);
      assertEquals(await reste(), 1);
    }
    assertEquals([monde.coherences.length, monde.partage, monde.iaCache.size], [0, null, 0], "un échec ne s'enregistre pas");
    monde.ia = "bonne";
    assertEquals((await appel()).status, 200);
    assertEquals(await reste(), 0);
  });
  essai(`${nom} : plus de réponse, refus lu par les applis installées, aucun appel à l'IA`, async () => {
    await depart(0);
    const r = await appel();
    const corps = await r.json();
    if (nom === "rangement") assertEquals([r.status, corps.locked], [200, true]);
    else {
      assertEquals(r.status, 429);
      assertEquals(corps.credits, { used: 0, limit: 0, remaining: 0 });
    }
    assertEquals(monde.appels, 0);
  });
  essai(`${nom} : base injoignable, ni réponse prise ni « plus de réponse »`, async () => {
    await depart(1);
    monde.baseCoupee = true;
    const r = await appel();
    assert(r.status >= 500, `${r.status}`);
    assertEquals(monde.appels, 0);
    monde.baseCoupee = false;
    assertEquals(await reste(), 1);
  });
  essai(`${nom} : Premium, même règle sur ses 50 du jour`, async () => {
    await depart(1, 0, "premium");
    monde.ia = "panne";
    await (await appel()).body?.cancel();
    assertEquals(await reste(), 50);
    monde.ia = "bonne";
    assertEquals((await appel()).status, 200);
    assertEquals(await reste(), 49);
  });
}

/** Demandes à l'IA pour un seul travail (la fiche en fait trois et vote, la promesse conclut). */
const UN_TRAVAIL: Record<string, number> = { fiche: 3, promesse: 2, synthese: 1, comparaison: 1, conflits: 1, rangement: 1 };
for (const [nom, appel] of Object.entries(UNE_FOIS)) {
  essai(`${nom} : deux appels en même temps, une réponse et un seul travail`, async () => {
    await depart(3);
    monde.delai = 300;
    const [a, b] = await Promise.all([appel(), appel()]);
    assertEquals([a.status, b.status], [200, 200]);
    const [x, y] = [await a.json(), await b.json()];
    const contenu = (o: Record<string, unknown>) => { const { credits: _c, cached: _d, cache: _e, ...reste } = o; return reste; };
    assertEquals(contenu(x), contenu(y));
    assertEquals(monde.appels, UN_TRAVAIL[nom]);
    assertEquals(await reste(), 2);
    assertEquals(monde.coherences.length, nom === "promesse" ? 1 : 0);
  });
  essai(`${nom} : le premier échoue, le second prend la suite`, async () => {
    await depart(1);
    monde.ia = "panne";
    monde.delai = 300;
    const a = appel();
    while (!monde.appels) await pause(20);
    const b = appel();
    assert(await echoue(await a));
    monde.ia = "bonne";
    assertEquals((await b).status, 200);
    assertEquals(await reste(), 0);
  });
  essai(`${nom} : relue, rien de pris ; résultat effacé, refait gratuitement`, async () => {
    await depart(1);
    await appel();
    assertEquals((await appel()).status, 200);
    delete monde.analyse.result_json.personalBlocks;
    delete monde.analyse.result_json.synthesis;
    monde.coherences = [];
    monde.iaCache.clear();
    assertEquals((await appel()).status, 200);
    assertEquals(await reste(), 0);
  });
}

essai("promesse : réponse illisible de l'IA, rien de payé, d'enregistré ni de partagé", async () => {
  await depart(1);
  monde.ia = "illisible";
  assertEquals((await promesse()).status, 503);
  assertEquals([await reste(), monde.coherences.length, monde.partage], [1, 0, null]);
});
essai("promesse : « aucune promesse » n'entre jamais dans le cache partagé, et n'en sort plus", async () => {
  await depart(2);
  monde.ia = "rien";
  assertEquals((await promesse()).status, 200);
  assertEquals(monde.partage, null);

  await depart(2);
  monde.partage = { product_type: "autre", result_json: { promises: [], unverifiable: [], outOfScope: [], conclusions: {} } };
  const r = await (await promesse()).json();
  assertEquals(r.result.promises.length, 1);
  assertEquals(monde.partage.result_json.promises.length, 1, "l'entrée vide est remplacée");
});
essai("conflits : réponse illisible de l'IA, rien de payé ni de partagé", async () => {
  await depart(1);
  monde.ia = "illisible";
  assertEquals((await conflits()).status, 503);
  assertEquals([await reste(), monde.iaCache.size], [1, 0]);
});
essai("comparaison : demande refusée (produit introuvable), rien de pris", async () => {
  await depart(1);
  const r = await appeler("compare-insights", { aId: AID, bId: "00000000-0000-4000-8000-0000000000c1" });
  assertEquals([r.status, await reste()], [404, 1]);
});

essai("Perle : dix messages en même temps, deux réponses en poche, deux passent", async () => {
  await depart(2);
  monde.delai = 300;
  const statuts = (await Promise.all(Array.from({ length: 10 }, () => perle()))).map((r) => r.status);
  assertEquals(statuts.filter((s) => s === 200).length, 2);
  assertEquals(statuts.filter((s) => s === 429).length, 8);
  assertEquals(await reste(), 0);
});
essai("Perle au fil de l'eau : succès gardé, panne rendue, appli partie rendue", async () => {
  await depart(1);
  monde.ia = "panne";
  assert((await (await perle(true)).text()).includes('"type":"error"'));
  assertEquals(await reste(), 1);
  monde.ia = "bonne";
  monde.delai = 300;
  await (await perle(true)).body!.cancel();
  await pause(900);
  assertEquals(await reste(), 1);
  assert((await (await perle(true)).text()).includes('"type":"result"'));
  assertEquals(await reste(), 0);
});
for (const direct of [false, true]) {
  essai(`Perle avec des produits${direct ? ", au fil de l'eau" : ""} : une seule réponse prise`, async () => {
    await depart(2);
    monde.ia = "produits";
    const texte = await (await perle(direct)).text();
    const r = JSON.parse(direct ? texte.split("\n").filter((l) => l.startsWith("data: ")).pop()!.slice(6) : texte);
    assertEquals([r.products.length, r.creditsCharged, await reste()], [3, 1, 1]);
  });
}
essai("Perle : réponse vide de l'IA, rendue", async () => {
  await depart(1);
  monde.ia = "vide";
  const r = await perle();
  assertEquals((await r.json()).creditsCharged, 0);
  assertEquals(await reste(), 1);
});

const reserver = async (ref: string | null = null) => await (await rpcReelle("cosme_check_reserve_credit", { p_user: ID, p_feature: "x", p_ref: ref }, true)).json();
const fermer = async (quoi: "settle" | "release", id: string) => await (await rpcReelle(`cosme_check_${quoi}_credit`, { p_id: id }, true)).json();

essai("base : une réponse versée revient au bon versement, une seule fois", async () => {
  await depart(0, 2);
  const { id } = await reserver();
  assertEquals(await reste(), 1);
  assertEquals([await fermer("release", id), await fermer("release", id), await fermer("settle", id)], [true, false, false]);
  assertEquals(await reste(), 2);
  assertEquals((await sql("select remaining from cosme_check.credit_grants where user_id = $1", [ID]))[0].remaining, 2);
});
essai("base : réponse arrivée après l'heure limite, reprise ; jamais deux si un essai a pris la suite", async () => {
  await depart(1);
  const a = await reserver("p");
  await expirer();
  assertEquals(await reste(), 1);
  assertEquals(await fermer("settle", a.id), true);
  assertEquals(await reste(), 0);
  assertEquals((await reserver("p")).state, "paid");

  await depart(2);
  const b = await reserver("p");
  await expirer();
  const c = await reserver("p");
  assertEquals([c.state, await fermer("settle", b.id), await fermer("settle", c.id)], ["reserved", false, true]);
  assertEquals(await reste(), 1);
});
essai("base : une personne ne peut ni réserver, ni garder, ni rendre, ni lire les réservations", async () => {
  await depart(1);
  const { id } = await reserver();
  for (const [f, a] of [["reserve_credit", { p_user: ID, p_feature: "x" }], ["settle_credit", { p_id: id }], ["release_credit", { p_id: id }]] as const) {
    assertEquals((await rpcReelle(`cosme_check_${f}`, a, false)).status, 403, f);
  }
  assertEquals((await sql("select has_table_privilege('authenticated', 'cosme_check.credit_reservations', 'select') as l, has_table_privilege('anon', 'cosme_check.credit_reservations', 'select') as m, has_function_privilege('authenticated', 'cosme_check.credit_take(uuid, integer)', 'execute') as n"))[0], { l: false, m: false, n: false });
});
essai("base : cent débits et réservations mêlés ne dépassent jamais le solde", async () => {
  await depart(5, 2);
  const r = await Promise.all(Array.from({ length: 100 }, async (_, i) =>
    i % 2 ? (await reserver()).state === "reserved" : (await (await rpcReelle("cosme_check_consume_credit", {}, false)).json()).ok));
  assertEquals(r.filter(Boolean).length, 7);
  assertEquals(await reste(), 0);
});

// En dernier : un appel figé finit par se réveiller (délai de l'IA) et brouillerait les comptes des autres.
for (const [nom, appel] of Object.entries(FONCTIONS)) {
  essai(`${nom} : coupée en plein appel, la réponse revient après l'heure limite`, async () => {
    await depart(1);
    monde.ia = "fige";
    void appel();
    while (!monde.appels) await pause(20);
    assertEquals(await reste(), 0);
    await expirer();
    assertEquals(await reste(), 1);
    monde.ia = "bonne";
    assertEquals((await appel()).status, 200);
    assertEquals(await reste(), 0);
  });
}
