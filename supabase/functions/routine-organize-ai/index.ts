/**
 * Edge Function `routine-organize-ai` — réorganise la routine SOIN par IA.
 *
 * Pipeline :
 *   1. Gate : auth Bearer + rate-limit IP (10/min) + débit DIFFÉRÉ (costCredits 0).
 *   2. Validation du body { products: [{ itemId, name, category?, ingredients? }] }.
 *   3. Lecture du profil peau (personnalisation légère).
 *   4. Débit 1 crédit (l'action est explicite : 1 tap = 1 crédit).
 *   5. Appel AI_MODEL (json_object) fallback Mistral : renvoie, par produit,
 *      un créneau binaire 'morning' | 'evening' (règles cosmétiques + profil).
 *   6. Parse défensif -> { ok, placements: [{ itemId, timeOfDay }] }.
 *
 * Le client applique les placements + anime (RoutineSectionList.applyPlacements).
 * Choix binaire matin/soir volontaire (l'utilisateur peut passer un produit en
 * « les deux » manuellement depuis la sous-page de l'item).
 */
import { handleOptions, jsonResponse } from "../_shared/cors.ts";
import { avecReponse, type Ticket } from "../_shared/reponse.ts";
import { gate } from "../_shared/gate.ts";
import { getCached, setCached, sha256Hex, callWithFallback, mistralChat, AI_MODEL } from "../_shared/aiClient.ts";
import { profilPourIA } from "../_shared/accordSante.ts";
import { avecRegle, lignesTextes } from "../_shared/textesLibres.ts";
import { sanitizePromptValue } from "../_shared/sanitizePrompt.ts";

const PROMPT_VERSION = "v2";

type InProduct = { itemId: string; name: string; category: string | null; ingredients: string[] };

function validate(body: unknown): InProduct[] | null {
  if (!body || typeof body !== "object") return null;
  const raw = (body as { products?: unknown }).products;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 60) return null;
  const out: InProduct[] = [];
  for (const p of raw) {
    if (!p || typeof p !== "object") continue;
    const o = p as Record<string, unknown>;
    if (typeof o.itemId !== "string" || !o.itemId) continue;
    const name = typeof o.name === "string" ? o.name : "";
    const category = typeof o.category === "string" ? o.category : null;
    const ingredients = Array.isArray(o.ingredients)
      ? (o.ingredients as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 40)
      : [];
    out.push({ itemId: o.itemId, name, category, ingredients });
  }
  return out.length > 0 ? out : null;
}

function buildPrompt(products: InProduct[], prefs: Record<string, unknown> | null) {
  const skin = (prefs?.skin ?? null) as Record<string, unknown> | null;
  const skinType = typeof skin?.skinType === "string" ? skin.skinType : null;
  const concerns = Array.isArray(skin?.concerns) ? (skin!.concerns as string[]).slice(0, 8) : [];

  const system = [
    "Tu es un dermo-cosmétologue. Tu ranges une routine de SOIN visage en deux créneaux : matin (morning) ou soir (evening).",
    "Règles cosmétiques PRIORITAIRES (elles priment sur ton jugement) :",
    "- Protection solaire (SPF/filtres UV) : TOUJOURS morning.",
    "- Antioxydants (vitamine C, ferulique) : de préférence morning.",
    "- Rétinoïdes (retinol, retinal, rétinaldéhyde) : TOUJOURS evening (photosensibles).",
    "- Exfoliants AHA/BHA/PHA (acide glycolique, lactique, salicylique, mandélique) : de préférence evening.",
    "- Nettoyants : evening si un seul créneau (démaquillage), sinon morning.",
    "ÉVALUATION LIBRE — pour TOUT produit non tranché par les règles ci-dessus (hydratants, sérums, contour des yeux, huiles, masques, actifs non listés) :",
    "- NE retombe JAMAIS sur « morning par défaut ». DÉCIDE d'après les PROPRIÉTÉS RÉELLES des ingrédients fournis :",
    "  - actifs irritants/photosensibilisants (acides doux, actifs éclaircissants) -> evening ;",
    "  - actifs protecteurs/de jour (antioxydants, caféine, niacinamide anti-pollution) -> morning ;",
    "  - actifs réparateurs/occlusifs/riches (céramides, beurres, peptides, panthénol, cica, huiles) -> plutôt evening (régénération nocturne) ;",
    "  - textures légères hydratantes neutres -> le créneau le moins chargé, pour équilibrer.",
    "- Justifie CHAQUE produit par une raison COURTE tirée de SES ingrédients (champ reason), y compris ceux couverts par une règle. Cette raison SERT à fiabiliser et rendre cohérent ton classement (raisonne AVANT de trancher).",
    "Chaque produit reçoit EXACTEMENT un créneau : 'morning' OU 'evening'. Jamais les deux.",
    "Réponds en JSON strict : {\"placements\":[{\"itemId\":\"...\",\"timeOfDay\":\"morning|evening\",\"reason\":\"...\"}]}. Aucun texte hors JSON.",
  ].join("\n");

  const ecrit = prefs ? lignesTextes(prefs, ["otherSkinTypeFace", "otherConcerns", "otherNotes"]) : [];
  const profileLine = skinType || concerns.length
    ? `Profil : type de peau ${skinType ?? "non précisé"}${concerns.length ? `, préoccupations ${concerns.join(", ")}` : ""}.`
    : "Profil : non précisé.";

  const list = products
    .map((p, i) => {
      const ing = p.ingredients.slice(0, 12).join(", ");
      return `${i + 1}. itemId=${p.itemId} | ${p.name}${p.category ? ` (${p.category})` : ""}${ing ? ` | ingrédients: ${ing}` : ""}`;
    })
    .join("\n");

  const user = `${avecRegle([profileLine, ...ecrit].join("\n"))}\n\nProduits à répartir (${products.length}) :\n${list}\n\nRenvoie un placement pour CHAQUE itemId.`;
  return { system, user };
}

function parsePlacements(
  rawText: string,
  known: Set<string>,
): { itemId: string; timeOfDay: "morning" | "evening"; reason: string }[] {
  let obj: unknown;
  try {
    obj = JSON.parse(rawText);
  } catch {
    return [];
  }
  const arr = (obj as { placements?: unknown })?.placements;
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  const out: { itemId: string; timeOfDay: "morning" | "evening"; reason: string }[] = [];
  for (const p of arr) {
    if (!p || typeof p !== "object") continue;
    const o = p as Record<string, unknown>;
    const id = typeof o.itemId === "string" ? o.itemId : "";
    if (!id || !known.has(id) || seen.has(id)) continue;
    const tod = o.timeOfDay === "evening" ? "evening" : "morning";
    // `reason` : raison courte tirée des ingrédients. FORCÉE dans le prompt pour
    // fiabiliser le classement (le modèle raisonne avant de trancher). Non
    // affichée côté front, mais renvoyée pour debug/logs éventuels.
    const reason = typeof o.reason === "string" ? o.reason.trim().slice(0, 160) : "";
    seen.add(id);
    out.push({ itemId: id, timeOfDay: tod, reason });
  }
  return out;
}

type Placements = ReturnType<typeof parsePlacements>;

Deno.serve(avecReponse(routineOrganize));

async function routineOrganize(req: Request, ticket: Ticket): Promise<Response> {
  const pre = handleOptions(req);
  if (pre) return pre;
  if (req.method !== "POST") {
    return jsonResponse({ error: "Méthode non autorisée." }, { status: 405 });
  }

  const g = await gate(req, { feature: "routine_organize", costCredits: 0, rateMax: 10 });
  if (!g.ok) return g.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "Requête invalide." }, { status: 400 });
  }
  const products = validate(body);
  if (!products) {
    return jsonResponse({ error: "Routine vide ou invalide." }, { status: 400 });
  }

  // Anti-injection : noms nettoyés.
  const safe = products.map((p) => ({ ...p, name: sanitizePromptValue(p.name, 120) }));

  // Profil peau (personnalisation légère).
  let prefs: Record<string, unknown> | null = null;
  try {
    const { data } = await g.supabase
      .schema("cosme_check")
      .from("user_profiles")
      .select("preferences")
      .eq("id", g.user.id)
      .maybeSingle();
    const lues = (data as { preferences?: unknown } | null)?.preferences;
    if (lues && typeof lues === "object") prefs = profilPourIA(lues as Record<string, unknown>);
  } catch {
    // profil optionnel
  }

  const { system, user } = buildPrompt(safe, prefs);
  const known = new Set(safe.map((p) => p.itemId));

  // 1 réponse réservée (action explicite), rendue si l'IA échoue. La même routine avec le
  // même profil ne se paie qu'une fois : le rangement est gardé. Crédits épuisés → 200 { locked:true }
  // (PAS un 429 brut) pour que le client affiche « Crédits épuisés → /offre »
  // au lieu du message d'erreur générique « Réorganisation indisponible ».
  const cacheKey = `routine-organize:${PROMPT_VERSION}:${await sha256Hex(`${g.user.id}|${system}|${user}`)}`;
  const prise = await ticket.prendre({
    userId: g.user.id,
    feature: "routine_organize",
    ref: cacheKey,
    dureeMaxSec: 120,
    dejaLa: () => getCached<Placements>(cacheKey),
  });
  if (prise.etat === "deja") {
    return jsonResponse({ ok: true, version: PROMPT_VERSION, placements: prise.valeur, credits: null });
  }
  if (prise.etat === "vide") return jsonResponse({ ok: false, locked: true });
  if (prise.etat === "attendre") {
    return jsonResponse({ error: "Réorganisation indisponible." }, { status: 503 });
  }

  let rawText = "";
  try {
    rawText = await callWithFallback<string>({
      feature: "routine_organize",
      userId: g.user.id,
      personnel: true,
      model: AI_MODEL,
      timeoutMs: 22_000,
      primary: async (ia) => {
        const r = await ia.chat.completions.create({
          model: AI_MODEL,
          temperature: 0.2,
          max_tokens: 1500,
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
          temperature: 0.2,
          maxTokens: 1500,
          responseFormat: { type: "json_object" },
        }),
        provider: "mistral" as const,
      }),
    });
  } catch {
    return jsonResponse({ error: "Réorganisation indisponible." }, { status: 502 });
  }

  const placements = parsePlacements(rawText, known);
  if (placements.length === 0) {
    return jsonResponse({ error: "Réponse IA invalide." }, { status: 502 });
  }

  await setCached(cacheKey, placements);
  await ticket.garder();
  return jsonResponse({
    ok: true,
    version: PROMPT_VERSION,
    placements,
    credits: prise.credits,
  });
}
