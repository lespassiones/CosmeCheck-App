/**
 * Limites du jour, sans réseau.
 *   npx deno test --no-lock --allow-env --allow-net --allow-read \
 *     --config supabase/functions/deno.json supabase/functions/_shared/dailyLimit.test.ts
 */
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DAILY_LIMITS, parisDay, takeDaily, takeStep } from "./dailyLimit.ts";

/** Fausse base : un palier, et le même compteur que `cosme_check_check_rate_limit`. */
function fakeSvc(tier: string | null, broken = false) {
  const counters: Record<string, number> = {};
  const svc = {
    schema: () => ({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: () => Promise.resolve({ data: tier ? { tier } : null }),
          }),
        }),
      }),
    }),
    rpc: (_name: string, args: { p_key: string; p_max: number }) => {
      if (broken) return Promise.resolve({ data: null, error: { message: "panne" } });
      counters[args.p_key] = (counters[args.p_key] ?? 0) + 1;
      const count = counters[args.p_key];
      return Promise.resolve({
        data: count > args.p_max ? { ok: false, remaining: 0 } : { ok: true, remaining: args.p_max - count },
      });
    },
  } as unknown as SupabaseClient;
  return { svc, counters };
}

Deno.test("le jour est celui de Paris, pas celui de Londres", () => {
  assertEquals(parisDay(new Date("2026-12-31T22:59:00Z")), "2026-12-31");
  assertEquals(parisDay(new Date("2026-12-31T23:01:00Z")), "2027-01-01");
  assertEquals(parisDay(new Date("2027-07-01T22:30:00Z")), "2027-07-02");
});

Deno.test("gratuit : 1 recherche internet par jour, puis demain", async () => {
  const { svc } = fakeSvc("free");
  const jour = new Date("2027-01-04T12:00:00Z");
  const a = await takeDaily(svc, "u", "deep_search", jour);
  assertEquals(a.ok && [a.limit, a.remaining], [1, 0]);
  const b = await takeDaily(svc, "u", "deep_search", jour);
  assertEquals([b.ok, b.limit], [false, 1]);
  if (!b.ok) {
    assertEquals(b.response.status, 429);
    const corps = await b.response.json();
    assertEquals([corps.code, corps.limit, "credits" in corps], ["daily_limit", 1, false]);
  }
  assertEquals((await takeDaily(svc, "u", "deep_search", new Date("2027-01-05T12:00:00Z"))).ok, true);
  assertEquals((await takeDaily(svc, "autre", "deep_search", jour)).ok, true);
});

Deno.test("vingt demandes en même temps : une seule passe", async () => {
  const { svc } = fakeSvc("free");
  const r = await Promise.all(Array.from({ length: 20 }, () => takeDaily(svc, "u", "deep_search")));
  assertEquals(r.filter((x) => x.ok).length, 1);
});

Deno.test("Premium : 10 recherches internet", async () => {
  const { svc } = fakeSvc("premium");
  const r = [];
  for (let i = 0; i < 12; i++) r.push((await takeDaily(svc, "p", "deep_search")).ok);
  assertEquals(r.filter(Boolean).length, 10);
});

Deno.test("les anciennes versions ne voient jamais leur plafond", () => {
  // 5 crédits par semaine (avant l'offre) et 2 offerts ; 50 par jour en Premium.
  assertEquals(DAILY_LIMITS.deep_search_paid.free >= 5 + 2, true);
  assertEquals(DAILY_LIMITS.deep_search_paid.premium >= 50, true);
});

Deno.test("compte sans profil lu : traité comme gratuit ; compteur en panne : on laisse passer", async () => {
  const a = await takeDaily(fakeSvc(null).svc, "u", "ocr");
  assertEquals(a.ok && a.limit, 3);
  const b = await takeDaily(fakeSvc("free", true).svc, "u", "ocr");
  assertEquals(b.ok, true);
});

/** Faux client de la personne : son solde, comme `cosme_check_get_credits`. */
const solde = (data: unknown) =>
  ({ rpc: () => Promise.resolve({ data, error: data ? null : { message: "panne" } }) }) as unknown as SupabaseClient;

Deno.test("promesse : sans réponse en réserve, on ne cherche pas et la limite du jour n'est pas touchée", async () => {
  const { svc, counters } = fakeSvc("free");
  const r = await takeStep(solde({ used: 3, limit: 1, remaining: 0 }), svc, "u", "promise_find");
  assertEquals(r.ok, false);
  if (!r.ok) {
    assertEquals(r.response.status, 429);
    const corps = await r.response.json();
    assertEquals([corps.code, corps.credits], ["no_credits", { used: 3, limit: 1, remaining: 0 }]);
  }
  assertEquals(counters, {});
});

Deno.test("promesse : avec une réponse, 3 recherches puis demain, chaque étape compte à part", async () => {
  const { svc } = fakeSvc("free");
  const une = solde({ used: 0, limit: 1, remaining: 1 });
  const r = [];
  for (let i = 0; i < 5; i++) r.push((await takeStep(une, svc, "u", "promise_find")).ok);
  assertEquals(r, [true, true, true, false, false]);
  assertEquals((await takeStep(une, svc, "u", "promise_read")).ok, true);
});

Deno.test("promesse : solde illisible, on laisse passer sous la limite du jour", async () => {
  const { svc } = fakeSvc("free");
  assertEquals((await takeStep(solde(null), svc, "u", "promise_find")).ok, true);
});
