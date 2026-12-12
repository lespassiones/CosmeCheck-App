/**
 * subscription-sync : rattache un abonnement au compte connecté.
 *
 * Le paywall passe AVANT la création du compte : l'achat part sous un
 * identifiant anonyme, le webhook ne peut donc pas savoir à qui le donner. Une
 * fois la personne connectée, l'app a rattaché l'achat à son identifiant chez
 * RevenueCat (`logIn` / `syncPurchases`) puis appelle cette fonction, qui
 * DEMANDE À REVENUECAT et n'écoute jamais l'app sur le fait qu'elle ait payé.
 *
 *   - ne travaille que pour le compte du jeton reçu ;
 *   - ACCORDE seulement, ne retire jamais (les retraits viennent du webhook, et
 *     des comptes Premium offerts à la main n'existent pas chez RevenueCat) ;
 *   - rejouable sans risque, l'app l'appelle jusqu'à obtenir « premium ».
 */
import { getUserFromRequest, serviceClient } from "../_shared/auth.ts"
import { corsHeaders } from "../_shared/cors.ts"
import { decideFromSubscriber, fetchSubscriber } from "../_shared/rcSubscriber.ts"

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } })

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405)

  const auth = await getUserFromRequest(req)
  if (!auth.ok) return auth.response
  const { user } = auth

  const secret = Deno.env.get("REVENUECAT_SECRET_API_KEY") ?? ""
  if (!secret) {
    console.error("[subscription-sync] REVENUECAT_SECRET_API_KEY absente")
    return reply({ error: "server_misconfigured" }, 500)
  }

  try {
    const decision = decideFromSubscriber(await fetchSubscriber(user.id, secret), Date.now())
    console.log(`[subscription-sync] ${user.id} : ${decision.reason}`)
    if (!decision.active || !decision.patch) return reply({ premium: false, reason: decision.reason })

    const db = serviceClient()
    const { error: tierError } = await db.rpc("cosme_check_update_tier_with_credits", {
      p_user_id: user.id,
      p_new_tier: "premium",
    })
    if (tierError) throw tierError
    const { data, error } = await db
      .schema("cosme_check")
      .from("user_profiles")
      .update(decision.patch)
      .eq("id", user.id)
      .select("tier")
      .maybeSingle()
    if (error) throw error
    // Profil pas encore créé : on ne dit surtout pas « c'est fait ».
    if (data?.tier !== "premium") return reply({ error: "profil_introuvable" }, 409)
    return reply({ premium: true, reason: decision.reason })
  } catch (err) {
    console.error("[subscription-sync]", err instanceof Error ? err.message : JSON.stringify(err))
    return reply({ error: "sync_failed" }, 502)
  }
})
