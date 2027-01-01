/**
 * « C'est quoi ? » : la seule question à poser quand on ne sait rien d'un produit (code-barres
 * inconnu, étiquette sans nom). Chaque réponse mène à un vrai rayon du catalogue.
 *
 * Essayé le 01/01/2027 sur les quatre profils du banc : au moins trois bons produits à chaque
 * choix, même en évitant cinq familles. Seule exception, normale : un parfum pour qui évite le
 * parfum. Les douze premiers, dans l'ordre des fiches vraiment ouvertes ; le reste sous « Autre ».
 */
export interface Kind {
  say: string
  shelf: string
}

const FACE = 'soin-du-corps-et-visage'
const HAIR = 'coiffure/soin-capillaire'

export const KINDS: readonly Kind[] = [
  { say: 'Une crème visage', shelf: `${FACE}/creme-hydratante/creme-visage` },
  { say: 'Un gel douche', shelf: 'hygiene-du-corps/produit-de-bain/gel-douche' },
  { say: 'Une crème pour le corps', shelf: `${FACE}/creme-hydratante/hydratant-corps` },
  { say: 'Un soin anti-boutons', shelf: `${FACE}/soin-acne-et-imperfection/soin-anti-imperfections` },
  { say: 'Un shampooing', shelf: 'coiffure/shampooing/shampooing-classique' },
  { say: 'Un nettoyant visage', shelf: `${FACE}/nettoyant-visage/gel-nettoyant-visage` },
  { say: 'Un sérum', shelf: `${FACE}/creme-hydratante/serum-hydratant-visage` },
  { say: 'Un solaire', shelf: 'produit-solaire/creme-solaire' },
  { say: 'Un masque visage', shelf: `${FACE}/masque-et-gommage/masque-creme-gel` },
  { say: 'Un démaquillant', shelf: 'maquillage/demaquillant/eau-micellaire' },
  { say: 'Un déodorant', shelf: 'hygiene-du-corps/deodorant/deodorant-spray' },
  { say: 'Un produit pour bébé', shelf: 'soin-et-hygiene-bebe/soin-bebe/lait-et-creme-hydratante-bebe' },
]

/** Sous « Autre ». */
export const MORE_KINDS: readonly Kind[] = [
  { say: 'Un après-shampooing', shelf: `${HAIR}/apres-shampooing` },
  { say: 'Un masque cheveux', shelf: `${HAIR}/masque-capillaire` },
  { say: 'Une crème coiffante', shelf: 'coiffure/produits-coiffants/creme-coiffante' },
  { say: 'Un gommage', shelf: `${FACE}/masque-et-gommage/gommage-visage` },
  { say: 'Une crème mains', shelf: `${FACE}/soin-des-mains/creme-pour-les-mains` },
  { say: 'Un baume à lèvres', shelf: `${FACE}/soin-des-levres/baume-a-levres` },
  { say: 'Un savon', shelf: 'hygiene-du-corps/produit-de-bain/savon-solide' },
  { say: 'Une toilette intime', shelf: 'hygiene-du-corps/hygiene-intime/toilette-intime' },
  { say: 'Un dentifrice', shelf: 'hygiene-dentaire/dentifrice-adulte' },
  { say: 'Un lavant pour bébé', shelf: 'soin-et-hygiene-bebe/shampooing-et-savon-bebe/gel-et-creme-de-douche-bebe' },
  { say: 'Un fond de teint', shelf: 'maquillage/fond-de-teint-et-poudre/fond-de-teint' },
  { say: 'Un mascara', shelf: 'maquillage/maquillage-des-yeux/mascara' },
  { say: 'Un rouge à lèvres', shelf: 'maquillage/maquillage-a-levres/rouge-a-levres' },
  { say: 'Un vernis', shelf: 'manucure-et-pedicure/vernis-et-base-ongles/vernis-a-ongles' },
  { say: 'Un parfum', shelf: 'parfum/parfum-pour-femme/eau-de-parfum-pour-femme' },
]
