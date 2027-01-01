/**
 * Client IA centralisé pour les Edge Functions (Deno). Port de
 * `lib/ai/client.ts` (CosmetWiki web).
 *
 * Stratégie provider : OpenAI gpt-6-luna en primaire pour tout (texte +
 * vision), Claude en secours quand OpenAI ne répond plus (voir claude.ts),
 * Mistral en tout dernier. Tous les appels passent ici pour centraliser :
 * sélection du modèle, timeout, fallback, cache, logging.
 *
 * Clés lues via Deno.env : OPENAI_API_KEY, MISTRAL_API_KEY. Le client
 * service-role (logs + cache) provient de auth.ts -> serviceClient().
 */
import OpenAI from "openai";
import { serviceClient } from "./auth.ts";
import {
  type ArgsIA,
  chercherAvecClaude,
  claudePeut,
  type Demande,
  demanderAClaude,
  fluxClaude,
  noterOpenAIFerme,
  openaiFerme,
  type ReponseIA,
} from "./claude.ts";
import { demanderAMistral } from "./mistralOutils.ts";

const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
const MISTRAL_API_KEY = Deno.env.get("MISTRAL_API_KEY");

/**
 * Modèles - inchangés vs web. gpt-4o-mini et gpt-4.1 s'arrêtent le 14/01/2027 ;
 * leur remplaçant est gpt-6-luna. Retour arrière (avant cette date) : remettre
 * les anciens noms ici, `reglagesOpenAI` s'adapte au modèle.
 */
export const AI_MODEL = "gpt-6-luna";
/**
 * Modèle utilisé pour les recherches web.
 *
 * ⚠️ Les modèles `*-search-preview` (Chat Completions + `web_search_options`)
 * ont été RETIRÉS par OpenAI : depuis début septembre 2026 l'API répond
 * `404 model_not_found — has been deprecated`. Tous les appels web-search
 * passent donc désormais par l'API **Responses** avec l'outil `web_search`
 * (`openaiWebSearch` ci-dessous), disponible sur les modèles standards.
 */
export const AI_MODEL_SEARCH = AI_MODEL;
export const MISTRAL_MODEL = "ministral-14b-latest";
// Analyse de cohérence "Promesses vs Formule". Mesuré le 28/12/2026 sur 13
// descriptions : gpt-6-luna juste comme gpt-4.1, plus rapide, 30 fois moins cher.
export const AI_MODEL_COHERENCE = AI_MODEL;

export const MISTRAL_API_URL = "https://api.mistral.ai/v1/chat/completions";

let _openai: OpenAI | null = null;
export function openai(): OpenAI {
  if (!OPENAI_API_KEY) throw new Error("OPENAI_API_KEY missing");
  if (!_openai) _openai = new OpenAI({ apiKey: OPENAI_API_KEY });
  return _openai;
}

export function hasOpenAI(): boolean {
  return Boolean(OPENAI_API_KEY);
}

export function hasMistral(): boolean {
  return Boolean(MISTRAL_API_KEY);
}

// ── Relais OpenAI → Claude ─────────────────────────────────────────────────

export type { ArgsIA };

/** Un client de chat : OpenAI, ou Claude au même contrat quand il prend le relais. */
export type ClientIA = {
  /** true quand c'est Claude qui répond (son appel est déjà noté au journal). */
  readonly relais: boolean;
  readonly chat: {
    readonly completions: {
      create(args: ArgsIA, options?: { timeout?: number; maxRetries?: number }): Promise<ReponseIA>;
    };
  };
};

/** Temps minimum laissé à Claude : plus lent que gpt-6-luna, il vaut mieux que rien. */
const CLAUDE_DELAI_MIN_MS = 25_000;
/** OpenAI muet : au-delà, Claude répond. Le plus lent vu en 30 jours : 12,8 s. */
const OPENAI_DELAI_MAX_MS = 20_000;
/** OpenAI vient de faire attendre pour rien : les appels qui suivent ne l'attendent plus. */
const REPIT_MUET_MS = 60_000;

class DelaiDepasse extends Error {}

/** Codes OpenAI qui veulent dire « plus d'argent sur le compte ». */
export const CODES_SANS_CREDIT = new Set([
  "insufficient_quota",
  "billing_hard_limit_reached",
  "billing_not_active",
  "account_deactivated",
]);

/**
 * OpenAI est-il hors service, et pourquoi ? `compte` : crédit vide ou clé
 * refusée, on n'insiste pas quelques minutes. `panne` : débit dépassé, erreur
 * du service, réseau ou délai, après les reprises habituelles. null : OpenAI a
 * répondu (demande refusée, réponse illisible), la réaction reste celle d'avant.
 */
export function panneOpenAI(err: unknown): "compte" | "panne" | null {
  const e = (err ?? {}) as { status?: number; code?: string | null; type?: string | null };
  if (CODES_SANS_CREDIT.has(e.code ?? "") || CODES_SANS_CREDIT.has(e.type ?? "")) return "compte";
  if (e.status === 401 || e.status === 402) return "compte";
  if (e.status === 403) return e.code === "model_not_found" ? null : "compte";
  if (e.status === 408 || e.status === 429 || (e.status ?? 0) >= 500) return "panne";
  if (err instanceof DelaiDepasse || err instanceof OpenAI.APIConnectionError) return "panne";
  return null;
}

/** Laisse sa chance à Claude après cet échec d'OpenAI ? */
async function claudePrend(err: unknown, d: Demande): Promise<boolean> {
  const panne = panneOpenAI(err);
  if (panne === "compte") noterOpenAIFerme();
  else if (err instanceof DelaiDepasse) noterOpenAIFerme(REPIT_MUET_MS);
  return panne !== null && await claudePeut(d);
}

async function avecDelai<T>(appel: Promise<T>, ms: number | undefined, message: string): Promise<T> {
  if (ms === undefined) return await appel;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      appel,
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new DelaiDepasse(message)), ms); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Une demande écrite pour gpt-4o-mini, telle que GPT-6 l'accepte : `max_tokens`
 * y est refusé (`max_completion_tokens`), et sans consigne le modèle réfléchit
 * avant de répondre, donc plus lent, plus cher, et sans `temperature`.
 */
export function reglagesOpenAI<
  T extends { model: string; max_tokens?: number | null; reasoning_effort?: unknown },
>(args: T): T {
  if (!args.model.startsWith("gpt-6")) return args;
  const { max_tokens, ...reste } = args;
  return {
    reasoning_effort: "none",
    ...reste,
    ...(max_tokens ? { max_completion_tokens: max_tokens } : {}),
  } as unknown as T;
}

/** GPT-6 écrit « l’eau » ; les garde-fous et les textes déjà en cache ont « l'eau ». */
function apostrophesDroites(r: ReponseIA): ReponseIA {
  for (const { message } of r.choices ?? []) message.content = message.content?.replaceAll("’", "'") ?? null;
  return r;
}

const clientOpenAI: ClientIA = {
  relais: false,
  chat: {
    completions: {
      create: async (args, options) =>
        apostrophesDroites(await openai().chat.completions.create(reglagesOpenAI(args), options)),
    },
  },
};

const clientClaude = (d: Demande): ClientIA => ({
  relais: true,
  chat: { completions: { create: (args) => demanderAClaude(args, d) } },
});

/**
 * Remplace `openai()` dans un appel direct : même demande, même réponse. Si
 * OpenAI est hors service, Claude répond (`relais: true` sur la réponse, déjà
 * notée au journal). `delaiMs` borne OpenAI (20 s sans rien dire).
 * `personnel` : false seulement si rien dans la demande ne vient de la personne.
 * `claudeDevant` : Claude répond d'abord, OpenAI prend la suite s'il échoue ou s'il est
 * fermé (plafond du jour, interrupteur, clé absente) ; la personne ne voit rien.
 * `mistral` : quand ni l'un ni l'autre ne répond, Mistral essaie avant l'erreur.
 */
export function iaAvecRelais(
  d: Omit<Demande, "delaiMs"> & { delaiMs?: number; claudeDevant?: boolean; mistral?: boolean },
): ClientIA {
  const { claudeDevant, mistral, ...reste } = d;
  const demande: Demande = { ...reste, delaiMs: Math.max(d.delaiMs ?? 0, CLAUDE_DELAI_MIN_MS) };
  /** Claude a échoué devant : le reste de la conversation ne l'attend plus. */
  let claudeTombe = false;

  const parMistral = async (args: ArgsIA, echec: unknown): Promise<ReponseIA> => {
    if (!mistral || !MISTRAL_API_KEY) throw echec;
    const debut = Date.now();
    try {
      const r = await demanderAMistral(args, MISTRAL_API_URL, MISTRAL_API_KEY, MISTRAL_MODEL);
      logAI({
        feature: d.feature, provider: "mistral", status: "fallback", model: MISTRAL_MODEL,
        tokens_in: r.usage?.prompt_tokens ?? null, tokens_out: r.usage?.completion_tokens ?? null,
        duration_ms: Date.now() - debut, user_id: d.userId ?? null,
      });
      return r;
    } catch {
      throw echec;
    }
  };

  const create = async (args: ArgsIA, options?: { timeout?: number; maxRetries?: number }): Promise<ReponseIA> => {
    if (claudeDevant && !claudeTombe && await claudePeut(demande)) {
      try {
        return await demanderAClaude(args, demande);
      } catch {
        claudeTombe = true;
      }
    }
    let echec: unknown;
    if (claudeTombe || !(openaiFerme() && await claudePeut(demande))) {
      try {
        return await avecDelai(clientOpenAI.chat.completions.create(args, options), d.delaiMs ?? OPENAI_DELAI_MAX_MS, "AI timeout");
      } catch (err) {
        const claudePret = await claudePrend(err, demande);
        if (panneOpenAI(err) === null) throw err;
        if (claudeTombe || !claudePret) return await parMistral(args, err);
        echec = err;
      }
    }
    try {
      return await demanderAClaude(args, demande);
    } catch (err) {
      return await parMistral(args, echec ?? err);
    }
  };
  return { relais: false, chat: { completions: { create } } };
}

/**
 * Même chose pour une réponse au fil de l'eau. Rend le flux de Claude si
 * OpenAI est hors service (`err` : son échec, ou undefined s'il n'a pas été
 * essayé), sinon null : l'appelant garde sa réaction d'avant.
 */
export async function fluxDeSecours(
  args: Parameters<typeof fluxClaude>[0],
  d: Demande,
  err?: unknown,
): Promise<AsyncGenerator<string, void, void> | null> {
  const prend = err === undefined ? openaiFerme() && await claudePeut(d) : await claudePrend(err, d);
  return prend ? fluxClaude(args, d) : null;
}

export type WebSearchCitation = { url: string; title: string | null };

/** Résultat brut d'un appel web-search (texte + sources + usage tokens). */
export type WebSearchRaw = {
  text: string;
  citations: WebSearchCitation[];
  tokensIn: number | null;
  tokensOut: number | null;
  /** true quand Claude a cherché à la place d'OpenAI (déjà noté au journal). */
  relais?: true;
};

/**
 * Un appel de recherche web via l'API Responses d'OpenAI (`tools:[web_search]`).
 *
 * Remplace l'ancien `chat.completions.create({ model: "*-search-preview",
 * web_search_options })`, mort depuis le retrait des modèles search-preview.
 * Contrat conservé à l'identique pour les appelants : on renvoie le texte du
 * message et les `url_citation` extraites des annotations.
 *
 * Jette `openai_unavailable` sans clé, `web-search timeout` au timeout, et
 * `web-search http_<code>` sur erreur API (l'appelant mappe vers 503/504/500).
 *
 * Si OpenAI est hors service, Claude cherche à sa place (`relais: true`).
 */
export async function openaiWebSearch(
  system: string,
  userMsg: string,
  opts: Parameters<typeof rechercheOpenAI>[2] & { demande: Omit<Demande, "delaiMs"> },
): Promise<WebSearchRaw> {
  if (!OPENAI_API_KEY) throw new Error("openai_unavailable");
  const d = {
    ...opts.demande,
    delaiMs: Math.max(opts.timeoutMs ?? 30_000, CLAUDE_DELAI_MIN_MS),
    jetonsMax: opts.maxOutputTokens,
  };
  let echec: unknown;
  if (!(openaiFerme() && await claudePeut(d))) {
    try {
      return await rechercheOpenAI(system, userMsg, opts);
    } catch (err) {
      if (!(await claudePrend(err, d))) throw err;
      echec = err;
    }
  }
  try {
    return await chercherAvecClaude(system, userMsg, d);
  } catch (err) {
    throw echec ?? err;
  }
}

async function rechercheOpenAI(
  system: string,
  userMsg: string,
  opts: {
    timeoutMs?: number;
    model?: string;
    searchContextSize?: "low" | "medium" | "high";
    maxOutputTokens?: number;
  } = {},
): Promise<WebSearchRaw> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 30_000);
  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: opts.model ?? AI_MODEL_SEARCH,
        instructions: system,
        input: userMsg,
        tools: [
          { type: "web_search", search_context_size: opts.searchContextSize ?? "medium" },
        ],
        tool_choice: "auto",
        // Sans consigne, GPT-6 réfléchit longuement et relance des recherches payantes.
        ...((opts.model ?? AI_MODEL_SEARCH).startsWith("gpt-6") ? { reasoning: { effort: "low" } } : {}),
        ...(opts.maxOutputTokens ? { max_output_tokens: opts.maxOutputTokens } : {}),
      }),
      signal: ctl.signal,
    });
  } catch (err) {
    if (ctl.signal.aborted) throw new DelaiDepasse("web-search timeout");
    // Pas de réponse du tout (réseau) : même suite qu'une panne du service.
    throw Object.assign(err instanceof Error ? err : new Error(String(err)), { status: 503 });
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    let code: string | null = null;
    try { code = JSON.parse(detail)?.error?.code ?? null; } catch { /* corps non JSON */ }
    throw Object.assign(new Error(`web-search http_${res.status}: ${detail.slice(0, 300)}`), { status: res.status, code });
  }

  type OutContent = {
    type?: string;
    text?: string;
    annotations?: Array<{ type?: string; url?: string; title?: string }>;
  };
  const json = (await res.json()) as {
    output?: Array<{ type?: string; content?: OutContent[] }>;
    usage?: { input_tokens?: number; output_tokens?: number };
  };

  let text = "";
  const citations: WebSearchCitation[] = [];
  const seen = new Set<string>();
  for (const item of json.output ?? []) {
    if (item.type !== "message") continue;
    for (const part of item.content ?? []) {
      if (part.type !== "output_text") continue;
      text += part.text ?? "";
      for (const a of part.annotations ?? []) {
        if (a.type !== "url_citation" || !a.url || seen.has(a.url)) continue;
        seen.add(a.url);
        citations.push({ url: a.url, title: a.title ?? null });
      }
    }
  }

  return {
    text,
    citations,
    tokensIn: json.usage?.input_tokens ?? null,
    tokensOut: json.usage?.output_tokens ?? null,
  };
}

export type AIFeature =
  | "synthesis"
  | "ocr"
  | "typo"
  | "categorize"
  | "coherence"
  | "validate"
  | "product_search"
  | "explain"
  | "parse_inci"
  | "compare"
  | "routine_conflicts"
  | "routine_organize"
  | "goals_coverage"
  | "face_scan"
  | "voice_correct"
  | "personal-insights"
  | "restriction_inference"
  | "advisor"
  | "surveillance";

export type AIProvider = "openai" | "anthropic" | "mistral" | "tesseract" | "cache";

type LogEntry = {
  feature: AIFeature;
  provider: AIProvider;
  status: "success" | "fallback" | "error";
  /** Modèle exact (ex. "gpt-6-luna+web_search") → coût précis côté admin. */
  model?: string | null;
  tokens_in?: number | null;
  tokens_out?: number | null;
  duration_ms?: number | null;
  user_id?: string | null;
};

/** Log fire-and-forget vers cosme_check.ai_logs. Ne casse jamais le flux. */
export function logAI(entry: LogEntry): void {
  try {
    const sb = serviceClient();
    void sb
      .schema("cosme_check")
      .from("ai_logs")
      .insert({
        feature: entry.feature,
        provider: entry.provider,
        status: entry.status,
        model: entry.model ?? null,
        tokens_in: entry.tokens_in ?? null,
        tokens_out: entry.tokens_out ?? null,
        duration_ms: entry.duration_ms ?? null,
        user_id: entry.user_id ?? null,
      })
      .then(() => undefined);
  } catch {
    // ne jamais laisser le logging casser le flux réel
  }
}

/** Hash SHA-256 hex d'une chaîne (clé de cache). Remplace le hash Node web. */
export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Lookup cache. Renvoie le payload `result` mis en cache ou null. */
export async function getCached<T = unknown>(cacheKey: string): Promise<T | null> {
  try {
    const sb = serviceClient();
    const { data } = await sb
      .schema("cosme_check")
      .from("ai_cache")
      .select("result")
      .eq("cache_key", cacheKey)
      .maybeSingle();
    if (!data) return null;
    // Compteur de hits (fire-and-forget) → alimente le « cache hit rate » admin.
    void sb
      .schema("cosme_check")
      .rpc("cosme_check_bump_ai_cache_hit", { p_key: cacheKey })
      .then(() => undefined);
    return data.result as T;
  } catch {
    return null;
  }
}

export async function setCached(cacheKey: string, result: unknown): Promise<void> {
  try {
    const sb = serviceClient();
    await sb
      .schema("cosme_check")
      .from("ai_cache")
      .upsert({ cache_key: cacheKey, result }, { onConflict: "cache_key" });
  } catch {
    // ignore - un cache miss est acceptable
  }
}

/**
 * Appel Mistral minimal (fallback texte). Renvoie le contenu du 1er choix.
 * Utilisé par les `fallback` de callWithFallback.
 */
export async function mistralChat(opts: {
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  model?: string;
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  responseFormat?: { type: "json_object" | "text" };
}): Promise<string> {
  if (!MISTRAL_API_KEY) throw new Error("MISTRAL_API_KEY missing");
  const res = await fetch(MISTRAL_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${MISTRAL_API_KEY}`,
    },
    body: JSON.stringify({
      model: opts.model ?? MISTRAL_MODEL,
      messages: opts.messages,
      temperature: opts.temperature ?? 0.3,
      ...(opts.topP !== undefined ? { top_p: opts.topP } : {}),
      ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
      ...(opts.responseFormat ? { response_format: opts.responseFormat } : {}),
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Mistral error ${res.status}: ${body}`);
  }
  const json = await res.json() as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return json.choices?.[0]?.message?.content ?? "";
}

/**
 * Encapsule un appel OpenAI avec timeout + try/fallback. Le caller fournit
 * une fonction `primary` async et un `fallback` optionnel. Les erreurs,
 * timeouts et rate limits déclenchent le fallback.
 *
 * `primary` reçoit le client à utiliser : OpenAI d'abord ; si OpenAI est hors
 * service, il est rejoué avec Claude, avant le `fallback` (Mistral).
 */
export async function callWithFallback<T>(opts: {
  feature: AIFeature;
  userId?: string | null;
  /** Modèle OpenAI primaire (défaut AI_MODEL) → coût précis côté admin. */
  model?: string;
  /** false seulement si rien dans la demande ne vient de la personne. */
  personnel: boolean;
  primary: (ia: ClientIA) => Promise<{ value: T; tokensIn?: number; tokensOut?: number }>;
  fallback?: () => Promise<{ value: T; provider: AIProvider }>;
  timeoutMs?: number;
}): Promise<T> {
  const { feature, primary, fallback } = opts;
  const primaryModel = opts.model ?? AI_MODEL;
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const t0 = Date.now();
  const demande: Demande = {
    feature,
    personnel: opts.personnel,
    userId: opts.userId,
    delaiMs: Math.max(timeoutMs, CLAUDE_DELAI_MIN_MS),
  };
  const parClaude = async () =>
    (await avecDelai(primary(clientClaude(demande)), demande.delaiMs, "AI timeout")).value;

  try {
    if (openaiFerme() && await claudePeut(demande)) return await parClaude();
    let result: { value: T; tokensIn?: number; tokensOut?: number };
    try {
      result = await avecDelai(primary(clientOpenAI), timeoutMs, "AI timeout");
    } catch (err) {
      if (!(await claudePrend(err, demande))) throw err;
      try {
        return await parClaude();
      } catch {
        throw err;
      }
    }
    logAI({
      feature,
      provider: "openai",
      status: "success",
      model: primaryModel,
      tokens_in: result.tokensIn ?? null,
      tokens_out: result.tokensOut ?? null,
      duration_ms: Date.now() - t0,
      user_id: opts.userId ?? null,
    });
    return result.value;
  } catch (err) {
    if (!fallback) {
      logAI({
        feature,
        provider: "openai",
        status: "error",
        model: primaryModel,
        duration_ms: Date.now() - t0,
        user_id: opts.userId ?? null,
      });
      throw err;
    }
    try {
      const result = await fallback();
      logAI({
        feature,
        provider: result.provider,
        status: "fallback",
        model: result.provider === "mistral" ? MISTRAL_MODEL : primaryModel,
        duration_ms: Date.now() - t0,
        user_id: opts.userId ?? null,
      });
      return result.value;
    } catch (err2) {
      logAI({
        feature,
        provider: "openai",
        status: "error",
        model: primaryModel,
        duration_ms: Date.now() - t0,
        user_id: opts.userId ?? null,
      });
      throw err2;
    }
  }
}
