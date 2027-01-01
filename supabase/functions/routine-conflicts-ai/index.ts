/**
 * Edge Function `routine-conflicts-ai` — analyse IA APPROFONDIE des conflits de
 * routine (nuance par-dessus le socle déterministe de lib/routine/conflicts.ts).
 *
 * Pipeline (design conflits section 7) :
 *   1. Gate : auth Bearer + rate-limit IP (10/min) + débit DIFFÉRÉ (costCredits 0).
 *   2. validateDeepCheckRequest -> 400 si forme invalide.
 *   3. Clé cache = 'routine-conflicts:v1:' + sha256Hex(buildCacheSeed(req)).
 *      HIT ai_cache serveur -> réponse SANS débit (cross-user, cross-device).
 *   4. MISS -> 1 réponse réservée APRÈS le miss (429 si épuisé), puis appel
 *      modèle (AI_MODEL json_object, fallback Mistral), parse défensif, setCached.
 *      Échec : la réponse est rendue et rien n'entre dans le cache partagé.
 *
 * Le modèle ne peut émettre que des sévérités medium/info (parseAiConflicts
 * coerce le reste en info) : le `high` reste réservé au moteur déterministe.
 * Aucun tiret cadratin, aucun score /20 (nettoyés par parseAiConflicts).
 *
 * Sortie : { additional_conflicts, overall_note, cached, credits }.
 */
import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { avecReponse, type Ticket } from "../_shared/reponse.ts";
import { gate, noCreditsResponse } from "../_shared/gate.ts";
import {
  callWithFallback,
  getCached,
  mistralChat,
  setCached,
  sha256Hex,
  AI_MODEL,
} from "../_shared/aiClient.ts";
import { sanitizePromptValue } from "../_shared/sanitizePrompt.ts";
import {
  buildCacheSeed,
  parseAiConflicts,
  validateDeepCheckRequest,
} from "./lib/normalize.ts";
import { buildPrompt, PROMPT_VERSION } from "./lib/prompt.ts";

type Payload = { additional_conflicts: unknown[]; overall_note: string | null };

Deno.serve(avecReponse(routineConflicts));

async function routineConflicts(req: Request, ticket: Ticket): Promise<Response> {
  const pre = handleOptions(req);
  if (pre) return pre;

  if (req.method !== "POST") {
    return jsonResponse({ error: "Méthode non autorisée." }, { status: 405 });
  }

  // ── 1. Gate : auth + rate-limit. Débit DIFFÉRÉ (costCredits 0). ────────────
  const g = await gate(req, { feature: "routine_conflicts", costCredits: 0, rateMax: 10 });
  if (!g.ok) return g.response;

  // ── 2. Parse + validation. ─────────────────────────────────────────────────
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "Requête invalide." }, { status: 400 });
  }
  const parsed = validateDeepCheckRequest(body);
  if (!parsed || parsed.products.length === 0) {
    return jsonResponse({ error: "Routine vide ou invalide." }, { status: 400 });
  }

  // Anti-injection : les noms de produits sont nettoyés avant insertion prompt.
  parsed.products = parsed.products.map((p) => ({
    ...p,
    name: sanitizePromptValue(p.name, 120),
  }));

  // ── 3. Cache serveur (ai_cache) : hit = 0 crédit. ──────────────────────────
  // PROMPT_VERSION dans le préfixe : bumper la version invalide le cache serveur.
  const cacheKey = `routine-conflicts:${PROMPT_VERSION}:${await sha256Hex(buildCacheSeed(parsed))}`;
  const cached = await getCached<Payload>(cacheKey);
  if (cached) {
    return jsonResponse({ ...cached, cached: true, credits: null });
  }

  // ── 4. Miss -> 1 réponse réservée, puis appel modèle. ──────────────────────
  const prise = await ticket.prendre({
    userId: g.user.id,
    feature: "routine_conflicts",
    ref: cacheKey,
    dureeMaxSec: 120,
    dejaLa: () => getCached<Payload>(cacheKey),
  });
  if (prise.etat === "deja") return jsonResponse({ ...prise.valeur, cached: true, credits: null });
  if (prise.etat === "vide") return noCreditsResponse(prise.credits);
  if (prise.etat === "attendre") return indisponible();

  const { system, user } = buildPrompt(parsed);

  let rawText: string;
  try {
    rawText = await callWithFallback<string>({
      feature: "routine_conflicts",
      userId: g.user.id,
      personnel: true,
      model: AI_MODEL,
      timeoutMs: 22_000,
      primary: async (ia) => {
        const r = await ia.chat.completions.create({
          model: AI_MODEL,
          temperature: 0.3,
          max_tokens: 700,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        });
        return {
          value: r.choices?.[0]?.message?.content ?? "",
          tokensIn: r.usage?.prompt_tokens,
          tokensOut: r.usage?.completion_tokens,
        };
      },
      fallback: async () => ({
        value: await mistralChat({
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          temperature: 0.3,
          maxTokens: 700,
          responseFormat: { type: "json_object" },
        }),
        provider: "mistral" as const,
      }),
    });
  } catch {
    return indisponible();
  }
  // Réponse vide ou illisible : une panne, pas « aucun conflit ».
  if (!reponseLisible(rawText)) return indisponible();

  const payload = parseAiConflicts(rawText);
  await setCached(cacheKey, payload);

  await ticket.garder();
  return jsonResponse({ ...payload, cached: false, credits: prise.credits });
}

const indisponible = () => jsonResponse({ error: "Analyse indisponible pour le moment." }, { status: 503 });

function reponseLisible(texte: string): boolean {
  try {
    const o = JSON.parse(texte) as Record<string, unknown> | null;
    return Array.isArray(o?.additional_conflicts) || typeof o?.overall_note === "string";
  } catch {
    return false;
  }
}
