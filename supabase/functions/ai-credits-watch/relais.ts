/**
 * Vérification réservée au service : le relais OpenAI → Claude marche-t-il en
 * vrai, sur le code en ligne ? On injecte ici, et ici seulement, la réponse
 * exacte d'OpenAI quand le crédit est vide. Les autres fonctions, et donc les
 * utilisateurs, gardent ChatGPT. Aucune donnée d'utilisateur : tout est inventé.
 */
import OpenAI from "openai";
import { AI_MODEL, type ArgsIA, callWithFallback, fluxDeSecours, iaAvecRelais, openaiWebSearch } from "../_shared/aiClient.ts";
import { oublierFermetures } from "../_shared/claude.ts";

export type Verification = { ok: boolean; sorte: string; modele?: string; extrait?: string; detail: string };

/** Ce qu'OpenAI renvoie, mot pour mot, quand le compte n'a plus de crédit. */
export const creditVide = () =>
  OpenAI.APIError.generate(
    429,
    {
      error: {
        message: "You exceeded your current quota, please check your plan and billing details.",
        type: "insufficient_quota",
        param: null,
        code: "insufficient_quota",
      },
    },
    undefined,
    {},
  );

const demande = { feature: "surveillance", personnel: true } as const;
const json = (contenu: ArgsIA["messages"][number]["content"]): ArgsIA =>
  ({ model: AI_MODEL, response_format: { type: "json_object" }, messages: [{ role: "user", content: contenu }] }) as ArgsIA;

/** Le crédit vide fait passer cette fonction, et elle seule, sur Claude. */
async function texte(): Promise<Partial<Verification>> {
  return await callWithFallback({
    ...demande,
    primary: async (ia) => {
      if (!ia.relais) throw creditVide();
      const r = await ia.chat.completions.create(json('À quoi sert la glycérine dans une crème ? JSON : {"role": "<six mots au plus>"}'));
      const { role } = JSON.parse(r.choices[0].message.content ?? "") as { role: string };
      return { value: { modele: r.model, extrait: role } };
    },
  });
}

async function photo(image: string): Promise<Partial<Verification>> {
  if (!image) throw new Error("image manquante");
  const r = await iaAvecRelais({ ...demande, personnel: false }).chat.completions.create(json([
    { type: "text", text: 'Recopie la liste INCI de cette étiquette. JSON : {"found": true, "text": "..."}' },
    { type: "image_url", image_url: { url: `data:image/jpeg;base64,${image}`, detail: "high" } },
  ]));
  return { modele: r.model, extrait: (JSON.parse(r.choices[0].message.content ?? "") as { text: string }).text };
}

async function recherche(): Promise<Partial<Verification>> {
  const r = await openaiWebSearch(
    "Tu identifies un produit cosmétique par la recherche web. Réponds en JSON strict.",
    'Produit : "CeraVe Baume Hydratant 340 g". Format : {"brand": "...", "productName": "...", "url": "https://..."}',
    { timeoutMs: 40_000, demande: { ...demande, personnel: false } },
  );
  if (!r.relais) throw new Error("OpenAI a répondu");
  return { extrait: `${r.text} | ${r.citations.length} source(s) citée(s)` };
}

async function outils(): Promise<Partial<Verification>> {
  const r = await iaAvecRelais(demande).chat.completions.create({
    model: "gpt-5.4-mini",
    messages: [{ role: "user", content: "Trouve-moi une crème hydratante sans parfum." }],
    tools: [{
      type: "function",
      function: {
        name: "search_products",
        description: "Cherche des produits dans le catalogue.",
        parameters: { type: "object", properties: { form: { type: "string" } }, required: ["form"] },
      },
    }],
  });
  const appel = r.choices[0].message.tool_calls?.[0]?.function;
  if (!appel) throw new Error("aucun outil appelé");
  return { modele: r.model, extrait: `${appel.name}(${appel.arguments})` };
}

async function flux(): Promise<Partial<Verification>> {
  const morceaux = await fluxDeSecours({ messages: [{ role: "user", content: "Dis bonjour en une phrase." }] }, demande);
  if (!morceaux) throw new Error("relais fermé");
  let extrait = "";
  for await (const m of morceaux) extrait += m;
  return { extrait };
}

export async function verifierRelais(sorte: string, image = ""): Promise<Verification> {
  try {
    let r = await texte();
    if (sorte === "photo") r = await photo(image);
    if (sorte === "recherche") r = await recherche();
    if (sorte === "outils") r = await outils();
    if (sorte === "flux") r = await flux();
    return { ok: true, sorte, detail: "Claude a répondu", ...r };
  } catch (err) {
    return { ok: false, sorte, detail: (err instanceof Error ? err.message : String(err)).slice(0, 200) };
  } finally {
    oublierFermetures();
  }
}
