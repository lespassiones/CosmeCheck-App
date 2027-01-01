/**
 * Claude (Anthropic) en clé de secours, derrière OpenAI et devant Mistral.
 * Une seule exception, réglable : Perle peut demander à Claude d'abord.
 *
 * Hors de là, rien de ce fichier ne s'exécute tant qu'OpenAI répond : le SDK n'est
 * chargé qu'au premier relais. Les appelants gardent leurs demandes au format OpenAI ;
 * ici on les traduit pour Claude, puis on remet la réponse à la forme OpenAI.
 *
 * Réglages (secrets Supabase) :
 *   - ANTHROPIC_API_KEY       sans elle, aucun relais : tout marche comme avant ;
 *   - CLAUDE_MODELE           défaut claude-sonnet-5-5 ;
 *   - CLAUDE_EFFORT           défaut medium (low, medium ou high) ;
 *   - CLAUDE_PLAFOND_JOUR_USD défaut 3 (jour UTC, appli et site ensemble) ;
 *     au-delà, on passe directement à Mistral (Perle : ChatGPT répond) ;
 *   - PERLE_CLAUDE_DEVANT     1 = Claude répond d'abord aux questions à Perle, pour les
 *     personnes dont l'accord le nomme ; retiré = ChatGPT d'abord (voir advisor-agent).
 * Réglage en base : cosme_check.app_config.ia_secours_personnel. À false, les
 * demandes qui portent des données de la personne ne partent plus chez Claude,
 * sans rien redéployer. Une demande non déclarée est comptée personnelle.
 *
 * Chaque réponse payée est notée dans cosme_check.ai_logs (provider
 * « anthropic »), et c'est ce journal qui sert de compteur au plafond.
 */
import type OpenAI from "openai";
import type { Anthropic } from "npm:@anthropic-ai/sdk@1.25.0";
import { serviceClient } from "./auth.ts";
import type { AIFeature, WebSearchCitation, WebSearchRaw } from "./aiClient.ts";

type Beta = typeof Anthropic.prototype.beta.messages;
type MessageClaude = Anthropic.Beta.Messages.BetaMessage;
type BlocClaude = Anthropic.Beta.Messages.BetaContentBlockParam;
type EntreeClaude = Anthropic.Beta.Messages.BetaMessageParam;

export type ArgsIA = OpenAI.Chat.ChatCompletionCreateParamsNonStreaming;
/** Réponse à la forme OpenAI ; `relais` dit que c'est Claude qui a répondu. */
export type ReponseIA = OpenAI.Chat.ChatCompletion & { relais?: true };

/** Ce qu'une demande doit dire d'elle-même pour pouvoir passer chez Claude. */
export type Demande = {
  feature: AIFeature;
  /** false seulement si rien ne vient de la personne (fiche, étiquette, INCI). */
  personnel: boolean;
  userId?: string | null;
  /** Temps laissé à Claude, reprise comprise. */
  delaiMs?: number;
};

const variable = (nom: string) => Deno.env.get(nom)?.trim() || "";
export const claudePret = () => Boolean(variable("ANTHROPIC_API_KEY"));
const modele = () => variable("CLAUDE_MODELE") || "claude-sonnet-5-5";
/** Mesuré le 31/12/2026 dans chaque fonction : medium répond aussi vite que low, l'appli attend toujours bien assez. */
const effort = () => {
  const choix = variable("CLAUDE_EFFORT");
  return choix === "low" || choix === "high" ? choix : "medium";
};
const plafondJour = () => {
  const n = Number(variable("CLAUDE_PLAFOND_JOUR_USD") || "3");
  return Number.isFinite(n) && n >= 0 ? n : 3;
};

/** Réflexion comprise : une réponse courte n'en consomme qu'une petite part. */
const JETONS_MIN = 8_000;
const DELAI_DEFAUT_MS = 25_000;
const RECHERCHES_MAX = 2;

// ── Prix et plafond ────────────────────────────────────────────────────────

/** Dollars par million de jetons (lu, écrit), relevés le 27/12/2026. */
const PRIX: Array<[prefixe: string, lu: number, ecrit: number]> = [
  ["claude-sonnet-5", 2, 10],
  ["claude-opus-5-6", 4, 20],
  ["claude-opus-5-5", 4, 20],
  ["claude-opus", 5, 25],
];
const PRIX_RECHERCHE = 0.01;
/** Réponse jamais revenue (délai dépassé) : peut-être facturée, comptée au large. */
const COUT_INCONNU = 0.03;

type LigneJournal = { model: string | null; tokens_in: number | null; tokens_out: number | null };

/** Coût d'une ligne du journal. Un modèle inconnu se compte au plus cher. */
export function coutLigne(l: LigneJournal): number {
  if (l.tokens_in == null && l.tokens_out == null) return COUT_INCONNU;
  const nom = l.model ?? "";
  const [, lu, ecrit] = PRIX.find(([p]) => nom.startsWith(p)) ?? ["", 10, 50];
  const recherche = /\+web_search(?:_x(\d+))?$/.exec(nom);
  const recherches = recherche ? Number(recherche[1] ?? 1) : 0;
  return ((l.tokens_in ?? 0) * lu + (l.tokens_out ?? 0) * ecrit) / 1e6 + recherches * PRIX_RECHERCHE;
}

/** Dépense que le journal n'a pas voulu prendre : on la garde quand même en tête. */
let depenseHorsJournal = 0;

/** Dépense Claude du jour, ou null si le journal est illisible. */
export async function depenseDuJour(): Promise<number | null> {
  try {
    const { data, count, error } = await serviceClient()
      .schema("cosme_check")
      .from("ai_logs")
      .select("model, tokens_in, tokens_out", { count: "exact" })
      .eq("provider", "anthropic")
      .gte("created_at", `${new Date().toISOString().slice(0, 10)}T00:00:00Z`)
      .limit(1000);
    if (error || !data) return null;
    // Plus de lignes que la page n'en rend : on ne sait plus compter, on s'arrête.
    if ((count ?? 0) > data.length) return Infinity;
    return (data as LigneJournal[]).reduce((s, l) => s + coutLigne(l), depenseHorsJournal);
  } catch {
    return null;
  }
}

async function personnelOuvert(): Promise<boolean> {
  try {
    const { data, error } = await serviceClient()
      .schema("cosme_check")
      .from("app_config")
      .select("ia_secours_personnel")
      .eq("id", 1)
      .maybeSingle();
    return !error && (data as { ia_secours_personnel?: unknown } | null)?.ia_secours_personnel === true;
  } catch {
    return false;
  }
}

// ── Mémoire de la fonction ─────────────────────────────────────────────────

const REPIT_MS = 5 * 60_000;
let openaiFermeJusqua = 0;
let claudeFermeJusqua = 0;

/** Crédit OpenAI vide ou clé refusée : on n'insiste pas pendant 5 minutes. */
export const noterOpenAIFerme = (ms = REPIT_MS) => { openaiFermeJusqua = Date.now() + ms; };
export const openaiFerme = () => Date.now() < openaiFermeJusqua;
export const oublierFermetures = () => { openaiFermeJusqua = 0; claudeFermeJusqua = 0; };

/** Claude peut-il prendre cette demande, maintenant ? Lecture impossible = non. */
export async function claudePeut(d: Demande): Promise<boolean> {
  if (!claudePret() || Date.now() < claudeFermeJusqua) return false;
  const [depense, ouvert] = await Promise.all([
    depenseDuJour(),
    d.personnel === false ? Promise.resolve(true) : personnelOuvert(),
  ]);
  if (!ouvert) return false;
  if (depense == null || depense >= plafondJour()) {
    console.warn(`[claude] ${depense == null ? "journal illisible" : "plafond du jour atteint"} : relais suspendu`);
    return false;
  }
  return true;
}

// ── Traduction des demandes ────────────────────────────────────────────────

const JSON_SEUL =
  "Réponds uniquement avec l'objet JSON demandé : aucun texte avant ni après, aucun bloc de code.";

/** Type réel de l'image, lu dans ses premiers octets : Claude refuse un type faux. */
export function typeImage(base64: string, annonce: string): "image/jpeg" | "image/png" | "image/webp" | "image/gif" {
  if (base64.startsWith("/9j/")) return "image/jpeg";
  if (base64.startsWith("iVBORw0KGgo")) return "image/png";
  if (base64.startsWith("UklGR")) return "image/webp";
  if (base64.startsWith("R0lGOD")) return "image/gif";
  return annonce === "image/png" || annonce === "image/webp" || annonce === "image/gif" ? annonce : "image/jpeg";
}

type Partie = { type: string; text?: string; image_url?: { url: string } };

function versBlocs(contenu: unknown): BlocClaude[] {
  if (typeof contenu === "string") return contenu.trim() ? [{ type: "text", text: contenu }] : [];
  if (!Array.isArray(contenu)) return [];
  const images: BlocClaude[] = [];
  const textes: BlocClaude[] = [];
  for (const p of contenu as Partie[]) {
    if (p.type === "text" && p.text?.trim()) textes.push({ type: "text", text: p.text });
    if (p.type === "image_url" && p.image_url) {
      const m = /^data:([^;,]+);base64,(.*)$/s.exec(p.image_url.url);
      images.push({
        type: "image",
        source: m
          ? { type: "base64", media_type: typeImage(m[2], m[1]), data: m[2] }
          : { type: "url", url: p.image_url.url },
      });
    }
  }
  return [...images, ...textes]; // l'image d'abord : Claude lit mieux ainsi
}

type Traduction = Pick<
  Anthropic.Beta.Messages.MessageCreateParamsNonStreaming,
  "system" | "messages" | "tools" | "output_config" | "max_tokens"
>;

/** Demande OpenAI (chat.completions) → demande Claude (messages). */
export function versClaude(
  args: Pick<ArgsIA, "messages" | "tools" | "tool_choice" | "response_format" | "max_tokens" | "max_completion_tokens">,
  schemaClaude: (schema: Record<string, unknown>) => Record<string, unknown> = (s) => s,
): Traduction {
  const systeme: string[] = [];
  const messages: EntreeClaude[] = [];
  const ajouter = (role: "user" | "assistant", blocs: BlocClaude[]) => {
    if (blocs.length === 0) return;
    const dernier = messages.at(-1);
    if (dernier?.role === role) (dernier.content as BlocClaude[]).push(...blocs);
    else messages.push({ role, content: blocs });
  };

  for (const m of args.messages) {
    if (m.role === "system" || m.role === "developer") {
      const texte = versBlocs(m.content).map((b) => (b.type === "text" ? b.text : "")).join("\n");
      if (messages.length === 0) systeme.push(texte);
      else ajouter("user", versBlocs(texte));
    } else if (m.role === "assistant") {
      const appels = (m.tool_calls ?? []).map((c): BlocClaude => {
        let input: unknown = {};
        try { input = JSON.parse(c.function.arguments || "{}"); } catch { /* arguments illisibles */ }
        return { type: "tool_use", id: c.id, name: c.function.name, input };
      });
      ajouter("assistant", [...versBlocs(m.content), ...appels]);
    } else if (m.role === "tool") {
      const contenu = versBlocs(m.content).map((b) => (b.type === "text" ? b.text : "")).join("\n");
      ajouter("user", [{ type: "tool_result", tool_use_id: m.tool_call_id, content: contenu }]);
    } else if (m.role === "user") {
      ajouter("user", versBlocs(m.content));
    }
  }

  // Un historique coupé peut commencer par une réponse : Claude veut une question d'abord.
  if (messages[0]?.role === "assistant") messages.unshift({ role: "user", content: [{ type: "text", text: "(Suite de la conversation.)" }] });

  // Claude ne prend ni outil imposé ni réponse préremplie : on le lui demande.
  const force = typeof args.tool_choice === "object" ? args.tool_choice.function.name : null;
  if (force) ajouter("user", [{ type: "text", text: `Appelle maintenant l'outil ${force} pour donner ta réponse finale complète.` }]);
  else if (messages.at(-1)?.role === "assistant") ajouter("user", [{ type: "text", text: "Continue." }]);

  const format = args.response_format;
  if (format?.type === "json_object") systeme.push(JSON_SEUL);
  const schema = format?.type === "json_schema" ? format.json_schema.schema : undefined;

  const outils = (args.tools ?? []).filter((o) => !force || o.function.name === force);
  return {
    max_tokens: Math.max(JETONS_MIN, 3 * (args.max_completion_tokens ?? args.max_tokens ?? 0)),
    messages,
    output_config: {
      effort: effort(),
      ...(schema ? { format: { type: "json_schema" as const, schema: schemaClaude(schema) } } : {}),
    },
    ...(systeme.some((s) => s.trim()) ? { system: systeme.join("\n\n") } : {}),
    ...(outils.length > 0
      ? {
        tools: outils.map((o) => ({
          name: o.function.name,
          description: o.function.description,
          input_schema: (o.function.parameters ?? { type: "object", properties: {} }) as { type: "object" },
        })),
      }
      : {}),
  };
}

/** Garde l'objet JSON d'une réponse, même entouré de texte ou d'un bloc de code. */
export function jsonSeul(texte: string): string {
  const debut = texte.indexOf("{");
  const fin = texte.lastIndexOf("}");
  const objet = debut >= 0 && fin > debut ? texte.slice(debut, fin + 1) : texte;
  JSON.parse(objet); // illisible : l'erreur fait passer au secours suivant
  return objet;
}

/** Réponse Claude → forme OpenAI. Jette si la réponse n'est pas complète. */
export function versOpenAI(m: MessageClaude, veutJson: boolean): ReponseIA {
  if (m.stop_reason !== "end_turn" && m.stop_reason !== "tool_use") {
    throw new Error(`claude: réponse inutilisable (${m.stop_reason})`);
  }
  const appels = m.content.flatMap((b) =>
    b.type === "tool_use"
      ? [{ id: b.id, type: "function" as const, function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }]
      : []
  );
  const texte = m.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  const { lus, ecrits } = jetons(m.usage);
  return {
    id: m.id,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: m.model,
    relais: true,
    choices: [{
      index: 0,
      finish_reason: appels.length > 0 ? "tool_calls" : "stop",
      logprobs: null,
      message: {
        role: "assistant",
        refusal: null,
        content: veutJson ? jsonSeul(texte) : texte,
        ...(appels.length > 0 ? { tool_calls: appels } : {}),
      },
    }],
    usage: { prompt_tokens: lus, completion_tokens: ecrits, total_tokens: lus + ecrits },
  };
}

// ── Appels ─────────────────────────────────────────────────────────────────

type Usage = MessageClaude["usage"];

/** Les recherches se paient à l'unité : leur nombre est noté au bout du modèle. */
function nomNote(m: MessageClaude): string {
  const n = m.usage.server_tool_use?.web_search_requests ?? 0;
  return n === 0 ? m.model : n === 1 ? `${m.model}+web_search` : `${m.model}+web_search_x${n}`;
}

/** Jetons facturés : une demande déclinée puis reprise se paie deux fois. */
function jetons(u: Usage): { lus: number; ecrits: number } {
  const lire = (x: { input_tokens?: number | null; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null }) =>
    (x.input_tokens ?? 0) + (x.cache_creation_input_tokens ?? 0) + (x.cache_read_input_tokens ?? 0);
  const tours = u.iterations ?? [];
  return {
    lus: Math.max(lire(u), tours.reduce((s, t) => s + lire(t), 0)),
    ecrits: Math.max(u.output_tokens ?? 0, tours.reduce((s, t) => s + (t.output_tokens ?? 0), 0)),
  };
}

type Note = { model: string; status: "fallback" | "error"; lus: number | null; ecrits: number | null; debut: number };

/** Une ligne de journal par appel, attendue : le plafond se lit dedans. */
async function noter(d: Demande, n: Note): Promise<void> {
  const ligne = { model: n.model, tokens_in: n.lus, tokens_out: n.ecrits };
  try {
    const { error } = await serviceClient().schema("cosme_check").from("ai_logs").insert({
      feature: d.feature,
      provider: "anthropic",
      status: n.status,
      ...ligne,
      duration_ms: Date.now() - n.debut,
      user_id: d.userId ?? null,
    });
    if (error) throw error;
  } catch {
    depenseHorsJournal += coutLigne(ligne);
    console.error("[claude] réponse non notée au journal");
  }
}

const COMMUN = {
  // Si le modèle décline une demande, un autre la reprend dans le même appel.
  betas: ["server-side-fallback-2026-07-01" as const],
  fallbacks: "default" as const,
};

/** Un appel à Claude, noté dans le journal quoi qu'il arrive. */
async function appeler(
  d: Demande,
  envoyer: (messages: Beta, options: { signal: AbortSignal }) => Promise<MessageClaude>,
): Promise<MessageClaude> {
  const debut = Date.now();
  const signal = AbortSignal.timeout(d.delaiMs ?? DELAI_DEFAUT_MS);
  try {
    const { default: SDK } = await import("npm:@anthropic-ai/sdk@1.25.0");
    const client = new SDK({ apiKey: variable("ANTHROPIC_API_KEY"), maxRetries: 1 });
    const m = await envoyer(client.beta.messages, { signal });
    const { lus, ecrits } = jetons(m.usage);
    const complete = ["end_turn", "tool_use", "pause_turn"].includes(m.stop_reason ?? "");
    await noter(d, { model: nomNote(m), status: complete ? "fallback" : "error", lus, ecrits, debut });
    return m;
  } catch (err) {
    const { status, message } = err as { status?: number; message?: string };
    const compte = status === 401 || status === 402 || status === 403 || /credit balance/i.test(message ?? "");
    if (compte) claudeFermeJusqua = Date.now() + REPIT_MS;
    // Une erreur du service ne coûte rien ; un délai dépassé a pu être facturé.
    const cout = signal.aborted ? null : 0;
    await noter(d, { model: modele(), status: "error", lus: cout, ecrits: cout, debut });
    console.warn(`[claude] ${d.feature} : ${signal.aborted ? "délai dépassé" : `erreur ${status ?? "de connexion"}`}`);
    throw err;
  }
}

async function traduire(args: Parameters<typeof versClaude>[0]): Promise<Traduction> {
  if (args.response_format?.type !== "json_schema") return versClaude(args);
  const { transformJSONSchema } = await import("npm:@anthropic-ai/sdk@1.25.0/lib/transform-json-schema");
  return versClaude(args, (s) => transformJSONSchema(s) as Record<string, unknown>);
}

/** Même demande et même réponse que `openai().chat.completions.create`. */
export async function demanderAClaude(args: ArgsIA, d: Demande): Promise<ReponseIA> {
  const corps = await traduire(args);
  const m = await appeler(d, (messages, options) =>
    messages.create({ model: modele(), ...COMMUN, ...corps }, options));
  return versOpenAI(m, args.response_format?.type === "json_object");
}

/** Réponse au fil de l'eau : chaque morceau de texte, puis la vérification de fin. */
export async function* fluxClaude(
  args: Pick<ArgsIA, "messages" | "max_tokens">,
  d: Demande,
): AsyncGenerator<string, void, void> {
  const corps = versClaude(args);
  const morceaux: string[] = [];
  let reveiller = () => {};
  let fini = false;
  const appel = appeler(d, (messages, options) => {
    const flux = messages.stream({ model: modele(), ...COMMUN, ...corps }, options);
    flux.on("text", (t) => { morceaux.push(t); reveiller(); });
    return flux.finalMessage();
  }).finally(() => { fini = true; reveiller(); });
  appel.catch(() => {}); // l'erreur est relue plus bas

  while (!fini || morceaux.length > 0) {
    if (morceaux.length === 0) await new Promise<void>((r) => { reveiller = r; if (fini) r(); });
    while (morceaux.length > 0) yield morceaux.shift()!;
  }
  const { stop_reason } = await appel;
  if (stop_reason !== "end_turn") throw new Error(`claude: réponse inutilisable (${stop_reason})`);
}

/** Recherche web, rendue comme celle d'OpenAI : texte, sources citées, jetons. */
export async function chercherAvecClaude(
  systeme: string,
  question: string,
  d: Demande & { jetonsMax?: number },
): Promise<WebSearchRaw> {
  const conversation: EntreeClaude[] = [{ role: "user", content: question }];
  const limite = Date.now() + (d.delaiMs ?? DELAI_DEFAUT_MS);
  let lus = 0;
  let ecrits = 0;
  let m: MessageClaude;
  let tour = 0;
  do {
    m = await appeler({ ...d, delaiMs: Math.max(1_000, limite - Date.now()) }, (messages, options) =>
      messages.create({
        model: modele(),
        ...COMMUN,
        max_tokens: Math.max(JETONS_MIN, 3 * (d.jetonsMax ?? 0)),
        output_config: { effort: effort() },
        system: systeme,
        messages: conversation,
        tools: [{ type: "web_search_20260318", name: "web_search", max_uses: RECHERCHES_MAX, allowed_callers: ["direct"] }],
      }, options));
    const j = jetons(m.usage);
    lus += j.lus;
    ecrits += j.ecrits;
    if (m.stop_reason === "pause_turn") conversation.push({ role: "assistant", content: m.content as BlocClaude[] });
  } while (m.stop_reason === "pause_turn" && ++tour < 3);
  if (m.stop_reason !== "end_turn") throw new Error(`claude: réponse inutilisable (${m.stop_reason})`);

  const resultats = m.content.filter((b) => b.type === "web_search_tool_result");
  if (resultats.length > 0 && resultats.every((b) => !Array.isArray(b.content))) {
    throw new Error("claude: recherche web en échec");
  }
  // Le texte d'avant la dernière recherche n'est qu'une annonce.
  const dernier = m.content.findLastIndex((b) => b.type === "web_search_tool_result");
  let text = "";
  const citations: WebSearchCitation[] = [];
  const vues = new Set<string>();
  for (const b of m.content.slice(dernier + 1)) {
    if (b.type !== "text") continue;
    text += b.text;
    for (const c of b.citations ?? []) {
      if (c.type !== "web_search_result_location" || vues.has(c.url)) continue;
      vues.add(c.url);
      citations.push({ url: c.url, title: c.title ?? null });
    }
  }
  return { text, citations, tokensIn: lus, tokensOut: ecrits, relais: true };
}
