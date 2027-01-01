/**
 * Le nom qu'on affiche (01/01/2027). Une partie du catalogue vient d'une base ouverte à
 * tous : un inconnu y a enregistré un dentifrice sous une insulte raciste, noté 20 sur 20.
 *
 *   - une insulte haineuse n'est jamais affichée : au scan, la fiche reste, avec sa marque
 *     et un nom neutre (« Soin des dents ») ;
 *   - un vrai nom un peu cru (« Basic Bitch », chez MAC) s'affiche au scan, c'est ce qui est
 *     écrit sur la boîte ; mais on ne le propose jamais de nous-mêmes.
 *
 * Pur, essayé dans `lib/__tests__/alternativesPartout.test.ts`. Le serveur en aura une copie exacte
 * (`supabase/functions/_shared/shownName.ts`), avec un essai qui compare les deux.
 */
const HATE = /\b(nigg(?:er|a)s?|faggots?|hitler|nazis?|heil|bougnoul\w*|youpin\w*|negresse|sale (?:arabe|noir|juif))\b/i
const CRUDE = /\b(fuck\w*|shit|bitch\w*|whores?|sluts?|putes?|salopes?|encul\w*|connards?)\b/i

const FAMILY: readonly [RegExp, string][] = [
  [/^hygiene-dentaire/, 'Soin des dents'],
  [/^coiffure/, 'Soin des cheveux'],
  [/^maquillage/, 'Maquillage'],
  [/^parfum/, 'Parfum'],
  [/^produit-solaire/, 'Protection solaire'],
  [/^manucure/, 'Soin des ongles'],
  [/^rasage/, 'Rasage et épilation'],
  [/^soin-et-hygiene-bebe/, 'Produit pour bébé'],
  [/^hygiene-du-corps/, 'Produit d’hygiène'],
  [/^soin-du-corps/, 'Soin de la peau'],
]

export const isHateful = (text: string | null | undefined): boolean => HATE.test((text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''))

/** On ne met jamais ce nom en avant nous-mêmes. */
export const isCrude = (text: string | null | undefined): boolean => isHateful(text) || CRUDE.test(text ?? '')

/** Le nom à afficher : le sien, ou ce que c'est quand le sien est une insulte. */
export function shownName(p: { name: string | null; category?: string | null }): string | null {
  if (!isHateful(p.name)) return p.name
  return FAMILY.find(([re]) => re.test(p.category ?? ''))?.[1] ?? 'Produit sans nom'
}
