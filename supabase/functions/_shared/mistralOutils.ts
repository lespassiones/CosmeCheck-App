/**
 * Dernier secours d'une conversation avec outils (Perle) : même demande et même
 * réponse que `openai().chat.completions.create`, servies par Mistral.
 */
import type { ArgsIA, ReponseIA } from "./claude.ts";

const DELAI_MS = 20_000;
const REPRISE_MS = 1_500;

type Message = {
  role: string;
  content?: unknown;
  tool_call_id?: string;
  tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
};

/** Mistral veut des identifiants de 9 caractères, et refuse une question juste après un outil. */
export function versMistral(args: ArgsIA): Message[] {
  const ids = new Map<string, string>();
  const court = (id: string) => {
    if (!ids.has(id)) ids.set(id, `outil${String(ids.size).padStart(4, "0")}`);
    return ids.get(id)!;
  };
  const sortie: Message[] = [];
  for (const m of args.messages as Message[]) {
    const avant = sortie.at(-1);
    if (m.role === "user" && avant?.role === "tool") {
      avant.content = `${avant.content}\n\n${m.content}`;
      continue;
    }
    if (m.role === "assistant" && (!avant || avant.role === "system")) {
      sortie.push({ role: "user", content: "(Suite de la conversation.)" });
    }
    sortie.push({
      role: m.role,
      content: m.content ?? "",
      ...(m.tool_call_id ? { tool_call_id: court(m.tool_call_id) } : {}),
      ...(m.tool_calls?.length
        ? { tool_calls: m.tool_calls.map((c) => ({ id: court(c.id), type: c.type, function: c.function })) }
        : {}),
    });
  }
  if (sortie.at(-1)?.role === "assistant") sortie.push({ role: "user", content: "Continue." });
  return sortie;
}

export async function demanderAMistral(args: ArgsIA, url: string, cle: string, modele: string): Promise<ReponseIA> {
  const envoyer = () => fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cle}` },
    body: JSON.stringify({
      model: modele,
      messages: versMistral(args),
      temperature: 0.3,
      ...(args.tools?.length ? { tools: args.tools, tool_choice: args.tool_choice ?? "auto" } : {}),
    }),
    signal: AbortSignal.timeout(DELAI_MS),
  });
  let rep = await envoyer();
  // Le compte Mistral n'accepte qu'un appel à la fois : on laisse passer, une fois.
  if (rep.status === 429) {
    await rep.body?.cancel();
    await new Promise((r) => setTimeout(r, REPRISE_MS));
    rep = await envoyer();
  }
  // Le corps d'une erreur peut répéter la demande : seul le numéro ressort.
  if (!rep.ok) {
    await rep.body?.cancel();
    throw new Error(`mistral http_${rep.status}`);
  }
  return await rep.json() as ReponseIA;
}
