/**
 * Efface le contact Brevo d'une personne qui vient de supprimer son compte.
 *
 * `brevo-sync` copie l'e-mail et le prénom de chaque inscrit chez Brevo, et la
 * page /suppression-compte du site promet l'effacement : le contact part en
 * entier, donc de toutes ses listes (inscrits, newsletter, bêta).
 *
 * Ne jette JAMAIS et rend la main vite : une panne de Brevo ne doit pas gêner la
 * suppression du compte. Sans Deno ni variable d'environnement ici, pour être
 * testable par Jest.
 */
const CONTACTS_URL = "https://api.brevo.com/v3/contacts";

export type BrevoDeletion = { ok: true } | { ok: false; reason: string };

export async function deleteBrevoContact(
  email: string | null | undefined,
  apiKey: string | undefined,
  opts: { timeoutMs?: number; attempts?: number } = {},
): Promise<BrevoDeletion> {
  const address = (email ?? "").trim();
  if (!address) return { ok: true }; // compte sans e-mail : jamais copié chez Brevo
  if (!apiKey) return { ok: false, reason: "BREVO_API_KEY manquante" };

  let reason = "";
  for (let i = 0; i < (opts.attempts ?? 2); i++) {
    try {
      const res = await fetch(
        `${CONTACTS_URL}/${encodeURIComponent(address)}?identifierType=email_id`,
        {
          method: "DELETE",
          headers: { "api-key": apiKey, "Accept": "application/json" },
          signal: AbortSignal.timeout(opts.timeoutMs ?? 4_000),
        },
      );
      if (res.ok || res.status === 404) return { ok: true }; // 404 = déjà absent
      reason = `HTTP ${res.status}`;
      // Refus net : réessayer n'y changera rien.
      if (res.status < 500 && res.status !== 429) break;
    } catch (err) {
      reason = err instanceof Error ? err.name : "erreur réseau";
    }
  }
  return { ok: false, reason };
}
