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
