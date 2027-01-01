/**
 * Une réponse de Perle : réservée AVANT l'appel à l'IA, gardée si la réponse arrive, rendue
 * sinon (supabase/migrations/20270101_2_reponses_reserver.sql).
 *
 * Pourquoi ne pas débiter à la fin : dix appels lancés ensemble passeraient tous avec une
 * seule réponse en poche. Pourquoi ne pas débiter au début : si l'IA tombe, la personne
 * perdait sa réponse, et « Réessayer » en prenait une autre (signalé le 01/01/2027).
 *
 * `avecReponse` entoure la fonction : toute erreur, prévue ou non, rend la réponse. Une
 * fonction coupée net ne rend rien elle-même : la base s'en charge après l'heure limite.
 */
import { serviceClient } from "./auth.ts";
import { jsonResponse } from "./cors.ts";

export type Credits = { used: number; limit: number; remaining: number };

export type Prise<T> =
  /** À toi de produire la réponse (réservée à l'instant, ou déjà payée avant). */
  | { etat: "go"; credits: Credits | null }
  /** Un autre appel vient de la produire : rien n'a été pris. */
  | { etat: "deja"; valeur: T }
  | { etat: "vide"; credits: Credits }
  /** Base injoignable, ou le même travail est encore en cours : réessayer plus tard. */
  | { etat: "attendre" };

const ATTENTE_MAX_MS = 60_000;
const ATTENTE_PAS_MS = 1_500;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class Ticket {
  private id: string | null = null;

  async prendre<T = never>(d: {
    userId: string;
    feature: string;
    /** Ce qui est payé une fois pour toutes. Absent : chaque appel se paie. */
    ref?: string;
    /** Plus long que l'appel le plus long : après, la base croit la fonction coupée. */
    dureeMaxSec: number;
    /** Relit ce qu'un appel jumeau a pu écrire entre-temps. */
    dejaLa?: () => Promise<T | null>;
    attenteMs?: number;
  }): Promise<Prise<T>> {
    const fin = Date.now() + (d.attenteMs ?? ATTENTE_MAX_MS);
    while (true) {
      const { data, error } = await serviceClient().rpc("cosme_check_reserve_credit", {
        p_user: d.userId,
        p_feature: d.feature,
        p_ref: d.ref ?? null,
        p_ttl_sec: d.dureeMaxSec,
      });
      const r = (data ?? null) as ({ state?: string; id?: string } & Partial<Credits>) | null;
      if (error || !r?.state) {
        console.error(`[reponse] réservation impossible (${d.feature}) :`, error?.message);
        return { etat: "attendre" };
      }
      const credits = { used: r.used ?? 0, limit: r.limit ?? 0, remaining: r.remaining ?? 0 };
      if (r.state === "reserved") {
        this.id = r.id ?? null;
        return { etat: "go", credits };
      }
      if (r.state === "empty") return { etat: "vide", credits: { ...credits, remaining: 0 } };
      const valeur = (await d.dejaLa?.()) ?? null;
      if (valeur !== null) return { etat: "deja", valeur };
      if (r.state === "paid") return { etat: "go", credits: null };
      if (Date.now() + ATTENTE_PAS_MS > fin) return { etat: "attendre" };
      await pause(ATTENTE_PAS_MS);
    }
  }

  /** La réponse est prête : elle est payée. À appeler juste avant de la rendre. */
  async garder(): Promise<void> {
    await this.fermer("cosme_check_settle_credit");
  }

  /** Rien à montrer : la réponse revient. Sans effet après `garder`. */
  async rendre(): Promise<void> {
    await this.fermer("cosme_check_release_credit");
  }

  private async fermer(rpc: string): Promise<void> {
    const id = this.id;
    if (!id) return;
    this.id = null;
    for (let essai = 0; essai < 3; essai++) {
      try {
        const { error } = await serviceClient().rpc(rpc, { p_id: id });
        if (!error) return;
        console.error(`[reponse] ${rpc} :`, error.message);
      } catch (err) {
        console.error(`[reponse] ${rpc} :`, (err as Error).message);
      }
      await pause(200 * (essai + 1));
    }
    // La réservation expire seule : au pire la personne y gagne une réponse, jamais l'inverse.
  }
}

/** Toute sortie qui n'est pas un succès rend la réponse réservée. */
export const avecReponse = (fonction: (req: Request, ticket: Ticket) => Promise<Response>) =>
async (req: Request): Promise<Response> => {
  const ticket = new Ticket();
  try {
    const rep = await fonction(req, ticket);
    if (!rep.ok) await ticket.rendre();
    return rep;
  } catch (err) {
    console.error("[reponse] erreur imprévue :", (err as Error)?.message);
    await ticket.rendre();
    return jsonResponse({ error: "Indisponible pour le moment." }, { status: 500 });
  }
};
