/**
 * Ce qui ne coûte aucun crédit à la personne, mais nous coûte un peu : une
 * limite PAR JOUR, tenue ici (offre du 31/12/2026).
 *
 * Un produit absent de NOTRE base ne doit pas lui prendre sa réponse de la
 * semaine. En échange, on borne : une recherche sur internet coûte 0,011 $ avec
 * ChatGPT et 0,042 $ quand Claude prend le relais, une photo d'étiquette
 * 0,0003 $ (mesures du 31/12/2026).
 *
 * `takeDaily()` se demande JUSTE AVANT ce qui coûte, pas à l'entrée de la
 * fonction : une recherche que notre base ou Open Beauty Facts suffit à remplir
 * ne compte pas. La prise est atomique (le compteur monte dans la base avant de
 * répondre), donc dix appels en même temps n'en font jamais passer dix.
 *
 * Le jour est celui de Paris : « reviens demain » veut dire demain.
 *
 * Refus : 429 `{ code: "daily_limit", limit }`, SANS bloc `credits` ni
 * `no_credits`, pour que l'appli n'ouvre pas la feuille « plus de crédits ».
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { corsHeaders } from "./cors.ts";

export const DAILY_LIMITS = {
  deep_search: { free: 1, premium: 10 },
  /**
   * Versions jusqu'à la 1.0.10 : elles débitent 1 crédit elles-mêmes avant
   * d'appeler. Plafond au-dessus de tout ce que leurs crédits permettent (5 par
   * semaine et 2 offerts, 50 par jour en Premium) : elles ne le voient jamais,
   * mais un appel direct sans crédit s'arrête là.
   */
  deep_search_paid: { free: 7, premium: 50 },
  ocr: { free: 3, premium: 100 },
  /** Les deux recherches qui précèdent le verdict d'une promesse, voir `takeStep()`. */
  promise_find: { free: 3, premium: 20 },
  promise_read: { free: 3, premium: 20 },
} as const;

export type DailyFeature = keyof typeof DAILY_LIMITS;

export type DailyTake =
  | { ok: true; limit: number; remaining: number }
  | { ok: false; limit: number; response: Response };

/** Plus long qu'un jour : le compteur change de nom à minuit, il n'expire pas en route. */
const WINDOW_SEC = 26 * 3600;

/** Jour de Paris, « 2026-12-31 ». */
export function parisDay(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export async function takeDaily(
  svc: SupabaseClient,
  userId: string,
  feature: DailyFeature,
  now: Date = new Date(),
): Promise<DailyTake> {
  const { data: profile } = await svc
    .schema("cosme_check")
    .from("user_profiles")
    .select("tier")
    .eq("id", userId)
    .maybeSingle();
  // Profil illisible : on compte comme gratuit, le plus serré des deux.
  const tier = (profile as { tier?: string } | null)?.tier ?? "free";
  const limit = DAILY_LIMITS[feature][tier === "free" ? "free" : "premium"];

  const { data } = await svc.rpc("cosme_check_check_rate_limit", {
    p_key: `day:${feature}:${parisDay(now)}:${userId}`,
    p_max: limit,
    p_window_sec: WINDOW_SEC,
  });
  // Compteur en panne : on laisse passer, la limite par minute borne le reste.
  const taken = data as { ok?: boolean; remaining?: number } | null;
  if (taken?.ok === false) {
    return {
      ok: false,
      limit,
      response: new Response(
        JSON.stringify({ error: "Limite du jour atteinte. Reviens demain.", code: "daily_limit", limit }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      ),
    };
  }
  return { ok: true, limit, remaining: taken?.remaining ?? limit };
}

/**
 * Étape d'une vérification qui coûte UNE réponse en tout, prise au verdict.
 *
 * Retrouver le produit, puis lire ce que la marque promet, débitaient chacun 1
 * crédit, et le verdict un troisième. Avec 1 réponse par semaine en gratuit,
 * elle partait à la première étape et le verdict n'arrivait jamais. Ces étapes
 * ne prennent donc plus rien, mais il faut avoir une réponse en réserve : sinon
 * on chercherait pour rien, à nos frais.
 *
 * `user` : client lié au jeton de la personne (son solde) ; `svc` : service-role.
 */
export async function takeStep(
  user: SupabaseClient,
  svc: SupabaseClient,
  userId: string,
  feature: DailyFeature,
): Promise<DailyTake> {
  const { data } = await user.rpc("cosme_check_get_credits");
  const balance = data as { used?: number; limit?: number; remaining?: number } | null;
  // Solde illisible : on laisse passer, la limite du jour borne le reste.
  if (typeof balance?.remaining === "number" && balance.remaining < 1) {
    return {
      ok: false,
      limit: 0,
      response: new Response(
        JSON.stringify({
          error: "Tu as utilisé tous tes crédits pour le moment.",
          code: "no_credits",
          credits: { used: balance.used ?? 0, limit: balance.limit ?? 0, remaining: 0 },
        }),
        {
          status: 429,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
            "Retry-After": "86400",
            "X-Credits-Remaining": "0",
          },
        },
      ),
    };
  }
  return await takeDaily(svc, userId, feature);
}
