/**
 * Edge Function `delete-account` — suppression DÉFINITIVE et IMMÉDIATE du
 * compte de l'utilisateur authentifié (RGPD art. 17 + Apple §5.1.1 + Play).
 *
 * Sécurité : `gate()` exige un Bearer valide → on ne supprime QUE
 * `g.user.id` (l'appelant ne peut pas supprimer le compte d'autrui).
 *
 * Mécanique : on supprime l'utilisateur dans `auth.users` via le client
 * service-role (`auth.admin.deleteUser`). Toutes les tables métier
 * (analyses, coherence_analyses, routine_items, user_credits, user_feedback,
 * user_profiles, profiles) sont en ON DELETE CASCADE depuis auth.users → elles
 * sont purgées automatiquement. `ai_logs` est en SET NULL (logs anonymisés).
 * Puis on efface son contact Brevo (copié par `brevo-sync`), avec l'e-mail lu
 * sur le compte authentifié, jamais dans la requête. Une panne de Brevo est
 * journalisée et ne bloque pas la suppression.
 *
 * Crédit : 0.
 */
import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { gate } from "../_shared/gate.ts";
import { serviceClient } from "../_shared/auth.ts";
import { deleteBrevoContact } from "./brevo.ts";

Deno.serve(async (req: Request): Promise<Response> => {
  // Pas `handleOptions` : il met un corps sur un 204, ce que Deno refuse (500 sans CORS).
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Méthode non autorisée." }, { status: 405 });
  }

  // Auth obligatoire (Bearer). Pas de crédit débité.
  const g = await gate(req, { feature: "delete_account", costCredits: 0 });
  if (!g.ok) return g.response;
  const userId = g.user.id;

  try {
    const svc = serviceClient();
    // Cascade DB → purge toutes les données liées au compte.
    const { error } = await svc.auth.admin.deleteUser(userId);
    if (error) {
      console.warn("[delete-account] deleteUser error:", error.message);
      return jsonResponse(
        { error: "Suppression impossible pour le moment. Réessaie." },
        { status: 500 },
      );
    }

    // Le compte n'existe plus : quoi que réponde Brevo, la suppression est réussie.
    const brevo = await deleteBrevoContact(g.user.email, Deno.env.get("BREVO_API_KEY"));
    if (!brevo.ok) {
      console.error(
        `[delete-account] contact Brevo NON supprimé (compte ${userId}) : ${brevo.reason}. ` +
          "À retirer à la main : contact Brevo dont l'adresse n'a plus de compte.",
      );
    }
    return jsonResponse({ ok: true });
  } catch (err) {
    console.warn("[delete-account] exception:", err);
    return jsonResponse(
      { error: "Suppression impossible pour le moment. Réessaie." },
      { status: 500 },
    );
  }
});
