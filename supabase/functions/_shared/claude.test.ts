/**
 * Relais OpenAI → Claude → Mistral, sans réseau : les quatre services sont
 * simulés par leurs vraies formes de réponse.
 *   npx deno test --no-lock --allow-env --allow-net --allow-read \
 *     --config supabase/functions/deno.json supabase/functions/_shared/claude.test.ts
 */
import { assert, assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";

type Ligne = { feature: string; provider: string; status: string; model: string | null; tokens_in: number | null; tokens_out: number | null };
type Demande = Record<string, unknown> & { messages: Array<{ role: string; content: Array<Record<string, unknown>> }> };

const monde = {
  openai: "ok" as "ok" | "credit" | "cle" | "panne" | "refus" | "muet",
  claude: "ok" as "ok" | "panne" | "tronque" | "sans-credit",
  mistral: "ok" as "ok" | "panne",
  reponse: '{"role":"hydrate"}' as string | unknown[],
  personnel: true as boolean | "erreur",
  journal: [] as Ligne[],
  journalLisible: true,
  appels: [] as string[],
  demandes: [] as Demande[],
};

const rendre = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { "content-type": "application/json", "retry-after-ms": "1" } });

const CREDIT_VIDE = {
  error: {
    message: "You exceeded your current quota, please check your plan and billing details. For more information on this error, read the docs: https://platform.openai.com/docs/guides/error-codes/api-errors.",
    type: "insufficient_quota",
    param: null,
    code: "insufficient_quota",
  },
};

function claude(d: Demande): Response {
  if (monde.claude === "panne") return rendre({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }, 529);
  if (monde.claude === "sans-credit") {
    return rendre({ type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } }, 400);
  }
  const content = typeof monde.reponse === "string" ? [{ type: "text", text: monde.reponse, citations: null }] : monde.reponse;
  const message = {
    id: "msg_1", type: "message", role: "assistant", model: "claude-sonnet-5-5", content,
    stop_reason: monde.claude === "tronque" ? "max_tokens" : content.some((b) => (b as { type: string }).type === "tool_use") ? "tool_use" : "end_turn",
    stop_sequence: null, 
    usage: { input_tokens: 1000, output_tokens: 200, server_tool_use: { web_search_requests: content.filter((b) => (b as { type: string }).type === "server_tool_use").length } },
  };
  if (!d.stream) return rendre(message);
  const ev = (type: string, x: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...x })}\n\n`;
  return new Response(
    ev("message_start", { message: { ...message, content: [], stop_reason: null } }) +
      ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }) +
      ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: "Bon" } }) +
      ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: "jour" } }) +
      ev("content_block_stop", { index: 0 }) +
      ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 200 } }) +
      ev("message_stop", {}),
    { headers: { "content-type": "text/event-stream" } },
  );
}

globalThis.fetch = async (entree: RequestInfo | URL, init?: RequestInit) => {
  const req = new Request(entree, init);
  const url = new URL(req.url);
  if (url.host === "api.openai.com") {
    monde.appels.push("openai");
    if (monde.openai === "muet") return await new Promise<Response>(() => {});
    if (monde.openai === "credit") return rendre(CREDIT_VIDE, 429);
    if (monde.openai === "cle") return rendre({ error: { message: "Incorrect API key provided", type: "invalid_request_error", param: null, code: "invalid_api_key" } }, 401);
    if (monde.openai === "panne") return rendre({ error: { message: "The server had an error", type: "server_error" } }, 500);
    if (monde.openai === "refus") return rendre({ error: { message: "Invalid schema", type: "invalid_request_error", code: null } }, 400);
    if (url.pathname.endsWith("/responses")) {
      return rendre({ output: [{ type: "message", content: [{ type: "output_text", text: "openai", annotations: [] }] }], usage: { input_tokens: 1, output_tokens: 1 } });
    }
    return rendre({ id: "c", object: "chat.completion", model: "gpt-4o-mini", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: '{"role":"openai"}' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
  }
  if (url.host === "api.anthropic.com") {
    monde.appels.push("claude");
    const d = await req.json();
    monde.demandes.push(d);
    return claude(d);
  }
  if (url.host === "api.mistral.ai") {
    monde.appels.push("mistral");
    monde.demandes.push(await req.json());
    if (monde.mistral === "panne") return rendre({ message: "trop" }, 500);
    return rendre({ choices: [{ message: { content: '{"role":"mistral"}' } }] });
  }
  if (url.pathname === "/rest/v1/app_config") {
    return monde.personnel === "erreur" ? rendre({ message: "colonne absente" }, 400) : rendre([{ ia_secours_personnel: monde.personnel }]);
  }
  if (url.pathname === "/rest/v1/ai_logs") {
    if (req.method === "POST") {
      monde.journal.push(await req.json());
      return new Response(null, { status: 201 });
    }
    if (!monde.journalLisible) return rendre({ message: "panne" }, 500);
    const lignes = monde.journal.filter((l) => l.provider === "anthropic");
    return new Response(JSON.stringify(lignes), {
      headers: { "content-type": "application/json", "content-range": `0-${lignes.length}/${lignes.length}` },
    });
  }
  throw new Error(`appel imprévu : ${req.url}`);
};

Deno.env.set("OPENAI_API_KEY", "essai");
Deno.env.set("MISTRAL_API_KEY", "essai");
Deno.env.set("SUPABASE_URL", "http://base.test");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "essai");
Deno.env.set("SUPABASE_ANON_KEY", "essai");
const ia = await import("./aiClient.ts");
const c = await import("./claude.ts");
const { versMistral } = await import("./mistralOutils.ts");

const demander = (personnel = false) =>
  ia.callWithFallback<string>({
    feature: "explain",
    personnel,
    primary: async (client) => {
      const r = await client.chat.completions.create({
        model: "gpt-4o-mini", temperature: 0, response_format: { type: "json_object" },
        messages: [{ role: "system", content: "Consigne" }, { role: "user", content: "Question" }],
      });
      return { value: JSON.parse(r.choices[0].message.content!).role, tokensIn: r.usage?.prompt_tokens, tokensOut: r.usage?.completion_tokens };
    },
    fallback: async () => ({ value: JSON.parse(await ia.mistralChat({ messages: [] })).role, provider: "mistral" }),
  });

function essai(nom: string, regler: Partial<typeof monde>, corps: () => Promise<void>) {
  Deno.test({
    name: nom, sanitizeOps: false, sanitizeResources: false,
    fn: async () => {
      Object.assign(monde, { openai: "ok", claude: "ok", mistral: "ok", reponse: '{"role":"hydrate"}', personnel: true, journal: [], journalLisible: true, appels: [], demandes: [] }, regler);
      Deno.env.set("ANTHROPIC_API_KEY", "essai");
      Deno.env.delete("CLAUDE_PLAFOND_JOUR_USD");
      c.oublierFermetures();
      await corps();
      await new Promise((r) => setTimeout(r, 20)); // journaux non attendus
    },
  });
}
const attendreJournal = () => new Promise((r) => setTimeout(r, 20));

essai("ChatGPT répond : Claude n'est jamais appelé", {}, async () => {
  assertEquals(await demander(), "openai");
  await attendreJournal();
  assertEquals(monde.appels, ["openai"]);
  assertEquals(monde.journal.map((l) => [l.provider, l.status, l.tokens_in]), [["openai", "success", 10]]);
});

essai("crédit vide : Claude répond à la même forme, une seule ligne au journal, et on n'insiste pas", { openai: "credit" }, async () => {
  assertEquals(await demander(), "hydrate");
  await attendreJournal();
  assertEquals(monde.journal.length, 1);
  const [l] = monde.journal;
  assertEquals([l.feature, l.provider, l.status, l.model, l.tokens_in, l.tokens_out], ["explain", "anthropic", "fallback", "claude-sonnet-5-5", 1000, 200]);
  const d = monde.demandes[0];
  for (const interdit of ["temperature", "top_p", "tool_choice", "thinking"]) assert(!(interdit in d), interdit);
  assertEquals([d.model, d.max_tokens, d.output_config, d.fallbacks], ["claude-sonnet-5-5", 8000, { effort: "medium" }, "default"]);
  monde.appels = [];
  assertEquals(await demander(), "hydrate");
  assertEquals(monde.appels, ["claude"]);
  // ChatGPT revient tout seul, une fois le répit passé.
  c.oublierFermetures();
  monde.openai = "ok";
  assertEquals(await demander(), "openai");
});

essai("clé refusée : Claude répond", { openai: "cle" }, async () => assertEquals(await demander(), "hydrate"));

essai("panne après les reprises : Claude répond, et ChatGPT est redemandé au coup d'après", { openai: "panne" }, async () => {
  assertEquals(await demander(), "hydrate");
  assertEquals(monde.appels, ["openai", "openai", "openai", "claude"]);
  assert(!c.openaiFerme());
});

essai("ChatGPT muet : passé le délai Claude répond, et l'appel suivant n'attend plus", { openai: "muet" }, async () => {
  const direct = () =>
    ia.iaAvecRelais({ feature: "typo", personnel: false, delaiMs: 50 }).chat.completions.create({ model: "gpt-6-luna", messages: [{ role: "user", content: "x" }] });
  assertEquals((await direct()).relais, true);
  assertEquals((await direct()).relais, true);
  assertEquals(monde.appels, ["openai", "claude", "claude"]);
});

essai("effort de Claude : medium partout, un secret le change sans redéployer", { openai: "credit" }, async () => {
  const demande = { feature: "product_search", personnel: false } as const;
  const passer = async () => {
    monde.demandes = [];
    await demander();
    await ia.openaiWebSearch("s", "q", { demande });
    for await (const _ of c.fluxClaude({ messages: [{ role: "user", content: "x" }] }, demande)) { /* au fil de l'eau */ }
    return monde.demandes.map((d) => (d.output_config as { effort: string }).effort);
  };
  assertEquals(await passer(), ["medium", "medium", "medium"]);
  Deno.env.set("CLAUDE_EFFORT", "low");
  assertEquals(await passer(), ["low", "low", "low"]);
  Deno.env.set("CLAUDE_EFFORT", "n'importe quoi");
  assertEquals(await passer(), ["medium", "medium", "medium"]);
  Deno.env.delete("CLAUDE_EFFORT");
});

essai("demande refusée par ChatGPT (400) : réaction d'avant, Mistral", { openai: "refus" }, async () => {
  assertEquals(await demander(), "mistral");
  assert(!monde.appels.includes("claude"));
});

essai("sans clé Claude : tout marche comme avant", { openai: "credit" }, async () => {
  Deno.env.delete("ANTHROPIC_API_KEY");
  assertEquals(await demander(), "mistral");
  await attendreJournal();
  assertEquals(monde.journal.map((l) => [l.provider, l.status]), [["mistral", "fallback"]]);
  await demander();
  assertEquals(monde.appels.filter((a) => a === "openai").length, 6); // toujours redemandé
});

essai("Claude en panne : Mistral", { openai: "credit", claude: "panne" }, async () => assertEquals(await demander(), "mistral"));
essai("réponse coupée : Mistral, mais la dépense est notée", { openai: "credit", claude: "tronque" }, async () => {
  assertEquals(await demander(), "mistral");
  await attendreJournal();
  assertEquals(monde.journal.find((l) => l.provider === "anthropic")?.status, "error");
  assertEquals(monde.journal.find((l) => l.provider === "anthropic")?.tokens_in, 1000);
});
essai("Claude sans crédit : Mistral, et on n'insiste pas auprès de Claude", { openai: "credit", claude: "sans-credit" }, async () => {
  assertEquals(await demander(), "mistral");
  monde.appels = [];
  assertEquals(await demander(), "mistral");
  assert(!monde.appels.includes("claude"));
});

essai("plafond du jour : Mistral, et le journal illisible ferme aussi", { openai: "credit" }, async () => {
  const ligne = (tokens_out: number) => ({ feature: "x", provider: "anthropic", status: "fallback", model: "claude-sonnet-5-5", tokens_in: 0, tokens_out });
  monde.journal = [ligne(299_000)];
  assertEquals(await demander(), "hydrate"); // 2,99 $
  assertEquals(await demander(), "hydrate"); // 2,994 $
  monde.journal.push(ligne(1_000));
  assertEquals(await demander(), "mistral");
  monde.journal = [];
  monde.journalLisible = false;
  assertEquals(await demander(), "mistral");
});

essai("personnel : le réglage en base ferme sans redéployer, le produit reste ouvert", { openai: "credit", personnel: false }, async () => {
  assertEquals(await demander(true), "mistral");
  assertEquals(await demander(false), "hydrate");
  monde.personnel = "erreur";
  assertEquals(await demander(true), "mistral");
  // Une demande qui oublie de se déclarer est personnelle.
  assertEquals(await c.claudePeut({ feature: "explain" } as Parameters<typeof c.claudePeut>[0]), false);
  monde.personnel = true;
  assertEquals(await demander(true), "hydrate");
});

essai("appel direct, photo : type réel de l'image, image avant le texte, réponse marquée", { openai: "credit", reponse: 'Voici :\n```json\n{"found":true}\n```' }, async () => {
  const r = await ia.iaAvecRelais({ feature: "ocr", personnel: false }).chat.completions.create({
    model: "gpt-4o-mini", response_format: { type: "json_object" },
    messages: [{ role: "user", content: [{ type: "text", text: "Lis" }, { type: "image_url", image_url: { url: "data:image/jpeg;base64,iVBORw0KGgoAAAA" } }] }],
  });
  assertEquals([r.relais, r.choices[0].message.content], [true, '{"found":true}']);
  const [image, texte] = monde.demandes[0].messages[0].content;
  assertEquals([(image.source as { media_type: string }).media_type, texte.type], ["image/png", "text"]);
});

essai("appel direct sans secours possible : l'erreur d'OpenAI ressort telle quelle", { openai: "credit", claude: "panne" }, async () => {
  const err = await assertRejects(() =>
    ia.iaAvecRelais({ feature: "ocr", personnel: false }).chat.completions.create({ model: "gpt-4o-mini", messages: [{ role: "user", content: "x" }] })
  );
  assertEquals((err as unknown as { code: string }).code, "insufficient_quota");
});

essai("conversation avec outils : traduction dans les deux sens", {
  openai: "credit",
  reponse: [{ type: "thinking", thinking: "", signature: "s" }, { type: "tool_use", id: "toolu_1", name: "answer", input: { text: "ok" } }],
}, async () => {
  const outil = (name: string) => ({ type: "function" as const, function: { name, description: name, parameters: { type: "object", properties: {} } } });
  const r = await ia.iaAvecRelais({ feature: "advisor", personnel: true }).chat.completions.create({
    model: "gpt-5.4-mini",
    tools: [outil("search_products"), outil("answer")],
    tool_choice: { type: "function", function: { name: "answer" } },
    messages: [
      { role: "system", content: "Consigne" },
      { role: "assistant", content: "Bonjour" },
      { role: "user", content: "Une crème" },
      { role: "assistant", content: "", tool_calls: [
        { id: "call_1", type: "function", function: { name: "search_products", arguments: '{"form":"creme"}' } },
        { id: "call_2", type: "function", function: { name: "search_products", arguments: "{}" } },
      ] },
      { role: "tool", tool_call_id: "call_1", content: "[1]" },
      { role: "tool", tool_call_id: "call_2", content: "[2]" },
    ],
  });
  assertEquals(r.choices[0].message.tool_calls, [{ id: "toolu_1", type: "function", function: { name: "answer", arguments: '{"text":"ok"}' } }]);
  const d = monde.demandes[0];
  assertEquals(d.messages.map((m) => m.role), ["user", "assistant", "user", "assistant", "user"]);
  assertEquals(d.messages[3].content[0], { type: "tool_use", id: "call_1", name: "search_products", input: { form: "creme" } });
  assertEquals(d.messages[4].content.map((b) => b.type), ["tool_result", "tool_result", "text"]);
  assertEquals((d.tools as { name: string }[]).map((t) => t.name), ["answer"]);
});

const perle = (claudeDevant = true) => ia.iaAvecRelais({ feature: "advisor", personnel: true, claudeDevant, mistral: true });
const poser = async (client: ReturnType<typeof perle>) =>
  JSON.parse((await client.chat.completions.create({
    model: "gpt-5.4-mini",
    messages: [{ role: "system", content: "Consigne" }, { role: "user", content: "x" }],
  })).choices[0].message.content!).role;

essai("Perle, Claude devant : il répond seul, à l'effort medium", {}, async () => {
  assertEquals(await poser(perle()), "hydrate");
  assertEquals(monde.appels, ["claude"]);
  assertEquals(monde.demandes[0].output_config, { effort: "medium" });
});

essai("Perle, réglage éteint : ChatGPT d'abord, comme avant", {}, async () => {
  assertEquals(await poser(perle(false)), "openai");
  assertEquals(monde.appels, ["openai"]);
});

essai("Perle, plafond atteint, journal illisible, interrupteur fermé ou clé absente : ChatGPT répond", {}, async () => {
  Deno.env.set("CLAUDE_PLAFOND_JOUR_USD", "0");
  assertEquals(await poser(perle()), "openai");
  Deno.env.delete("CLAUDE_PLAFOND_JOUR_USD");
  monde.journalLisible = false;
  assertEquals(await poser(perle()), "openai");
  monde.journalLisible = true;
  monde.personnel = false;
  assertEquals(await poser(perle()), "openai");
  monde.personnel = true;
  Deno.env.delete("ANTHROPIC_API_KEY");
  assertEquals(await poser(perle()), "openai");
  assertEquals(monde.appels, ["openai", "openai", "openai", "openai"]);
});

essai("Perle, Claude en panne : ChatGPT finit la conversation sans le redemander", { claude: "panne" }, async () => {
  const client = perle();
  assertEquals(await poser(client), "openai");
  monde.appels = [];
  assertEquals(await poser(client), "openai");
  assertEquals(monde.appels, ["openai"]);
});

essai("Perle, réponse de Claude coupée : ChatGPT répond", { claude: "tronque" }, async () => assertEquals(await poser(perle()), "openai"));

essai("Perle, Claude et ChatGPT en panne : Mistral, avec ou sans Claude devant", { openai: "credit", claude: "panne" }, async () => {
  assertEquals(await poser(perle()), "mistral");
  c.oublierFermetures();
  assertEquals(await poser(perle(false)), "mistral");
  await attendreJournal();
  assertEquals(monde.journal.filter((l) => l.provider === "mistral").map((l) => l.status), ["fallback", "fallback"]);
});

essai("Perle, tout est en panne : l'erreur de ChatGPT ressort, rien de la demande dedans", { openai: "credit", claude: "panne", mistral: "panne" }, async () => {
  const err = await assertRejects(() => poser(perle()));
  assertEquals((err as unknown as { code: string }).code, "insufficient_quota");
});

essai("Perle, demande refusée par ChatGPT (400) : même erreur qu'avant", { openai: "refus" }, async () => {
  await assertRejects(() => poser(perle(false)));
  assertEquals(monde.appels, ["openai"]);
});

Deno.test("Mistral : identifiants de 9 caractères, jamais une question juste après un outil", () => {
  const sortie = versMistral({
    model: "x",
    messages: [
      { role: "system", content: "Consigne" },
      { role: "assistant", content: "Bonjour" },
      { role: "user", content: "Une crème" },
      { role: "assistant", content: null, tool_calls: [{ id: "toolu_01abcdefgh", type: "function", function: { name: "search_products", arguments: "{}" } }] },
      { role: "tool", tool_call_id: "toolu_01abcdefgh", content: "[1]" },
      { role: "user", content: "Complète." },
      { role: "assistant", content: "Je cherche" },
    ],
  });
  assertEquals(sortie.map((m) => m.role), ["system", "user", "assistant", "user", "assistant", "tool", "assistant", "user"]);
  assertEquals([sortie[4].tool_calls![0].id, sortie[5].tool_call_id], ["outil0000", "outil0000"]);
  assertEquals(sortie[5].content, "[1]\n\nComplète.");
});

essai("recherche web : texte d'après la recherche, sources citées, journal marqué", {
  openai: "credit",
  reponse: [
    { type: "text", text: "Je cherche.", citations: null },
    { type: "server_tool_use", id: "srv_1", name: "web_search", input: { query: "x" } },
    { type: "web_search_tool_result", tool_use_id: "srv_1", content: [{ type: "web_search_result", url: "https://a.fr", title: "A", encrypted_content: "e" }] },
    { type: "text", text: '{"ean":', citations: [{ type: "web_search_result_location", url: "https://a.fr", title: "A", cited_text: "t", encrypted_index: "i" }] },
    { type: "text", text: "null}", citations: null },
  ],
}, async () => {
  const r = await ia.openaiWebSearch("s", "q", { demande: { feature: "product_search", personnel: false } });
  assertEquals(r, { text: '{"ean":null}', citations: [{ url: "https://a.fr", title: "A" }], tokensIn: 1000, tokensOut: 200, relais: true });
  assertEquals(monde.journal[0].model, "claude-sonnet-5-5+web_search");
  const cout = (model: string) => c.coutLigne({ model, tokens_in: 1_000_000, tokens_out: 100_000 }).toFixed(2);
  assertEquals(["", "+web_search", "+web_search_x2"].map((x) => cout("claude-sonnet-5-5" + x)), ["3.00", "3.01", "3.02"]);
  assertEquals((monde.demandes[0].tools as { max_uses: number }[])[0].max_uses, 2);
});

essai("recherche web : sans relais, mêmes erreurs qu'avant", { openai: "credit" }, async () => {
  Deno.env.delete("ANTHROPIC_API_KEY");
  await assertRejects(() => ia.openaiWebSearch("s", "q", { demande: { feature: "product_search", personnel: false } }), Error, "web-search http_429");
});

essai("au fil de l'eau : Claude émet morceau par morceau et note sa réponse", { openai: "credit" }, async () => {
  const flux = await ia.fluxDeSecours({ messages: [{ role: "user", content: "x" }] }, { feature: "advisor", personnel: true }, Object.assign(new Error(), { status: 429, code: "insufficient_quota" }));
  const morceaux = [];
  for await (const m of flux!) morceaux.push(m);
  assertEquals(morceaux.join(""), "Bonjour");
  assertEquals(monde.journal.map((l) => [l.provider, l.tokens_in, l.tokens_out]), [["anthropic", 1000, 200]]);
  assertEquals(await ia.fluxDeSecours({ messages: [] }, { feature: "advisor", personnel: true }, new Error("autre")), null);
});

Deno.test("GPT-6 reçoit ses réglages, les autres modèles gardent les leurs", () => {
  const messages = [{ role: "user" as const, content: "x" }];
  assertEquals<unknown>(ia.reglagesOpenAI({ model: "gpt-6-luna", temperature: 0, max_tokens: 700, messages }), {
    model: "gpt-6-luna", reasoning_effort: "none", temperature: 0, max_completion_tokens: 700, messages,
  });
  const avant = { model: "gpt-5.4-mini", reasoning_effort: "low", messages };
  assertEquals(ia.reglagesOpenAI(avant), avant);
  // Le relais lit max_completion_tokens comme max_tokens : même demande à Claude.
  assert(!ia.AI_MODEL.startsWith("gpt-4"));
});
