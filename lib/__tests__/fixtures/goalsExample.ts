/**
 * Un exemple complet, commun aux trois lots (`OBJECTIFS.md`, 9.2) : la carte et l'écran se
 * dessinent avec lui sans attendre le calcul, et ses phrases sont celles à écrire.
 *
 * Une personne : peau mixte, évite le parfum et l'alcool, cinq souhaits dont un « Autre »
 * que personne ne sait lire. Vrais produits et vrais scores (profil type 2, 01/01/2027) ;
 * « Le tien » est inventé. Jamais importé par l'appli.
 */
import type { GoalCardState, GoalRow, GoalScreenState, GoalScreenView, GoalTile, Levels } from '@/lib/goals/contract'

const PHOTOS = 'https://incibeauty.com/photos'
const BOUTONS: GoalRow = { key: 'attenuer_boutons', label: 'Moins de boutons' }
const TACHES: GoalRow = { key: 'reduire_taches', label: 'Réduire mes taches' }
const EAU: GoalRow = { key: 'hydrater_profondeur', label: 'Une peau bien hydratée' }
const CHEVEUX: GoalRow = { key: 'cheveux_brillants', label: 'Des cheveux brillants' }

const tile = (ean: string, kind: string, brand: string, name: string, image: string, score: number, note: number, levels: Levels): GoalTile => ({
  ean, kind, closed: false, brand, name, imageUrl: `${PHOTOS}/${image}`, score, note, levels, owned: false,
  product: {
    ean, brand, name, imageUrl: `${PHOTOS}/${image}`, score: note, scoreLabel: null, scoreTone: null,
    countTotal: null, ingredientsText: 'Aqua', countOrange: 0, countRouge: 0,
  },
})
/** Le même en gratuit : plus rien de son nom ne passe. */
const shut = (t: GoalTile): GoalTile => ({ ...t, closed: true, brand: null, name: null, product: null })

const FIRST = tile('3534510001396', 'Crème', 'BepanthenDerma', 'Visage Crème Nutritive Reconstituante Jour & Nuit - 50 ml', '6/f/b/6fb0b45eed76617ff5680af87b7b9b1a.jpg', 94, 16.81, { attenuer_boutons: 1, reduire_taches: 1, hydrater_profondeur: 2 })
const HAIR = tile('3284410042400', 'Huile', 'Melvita', "Huile d'Argan Revitalisante Nourrissante - 50 ml", '9/5/f/95f3616581ca3db8293672cf3cf990d0.jpg', 100, 20, { cheveux_brillants: 2 })
const CREAMS = [
  FIRST,
  tile('3662361003051', 'Crème', 'Laboratoire SVR', '[b3] Essence Hydra Solution Réparatrice Hydratante, Repulpante - 30 ml', 'c/8/4/c84df8a7a86868df366b14e14b19dac7.jpg', 88, 16.48, { attenuer_boutons: 1, reduire_taches: 1, hydrater_profondeur: 2 }),
  tile('3665467005295', 'Crème', 'Typology', 'Lab-1002 Vitamine C 11% (Vitamin C 11%)', 'e/5/e/e5e1b5c6d017ccca7a6e73541cadfb21.jpg', 85, 16.6, { reduire_taches: 2, hydrater_profondeur: 2 }),
  tile('3574661309743', 'Crème', 'Neutrogena', 'Hydro Boost Gel-Crème Pot - 50 ml', 'a/1/1/a11245247d018c15181ab4cc50690e2c.jpg', 93, 16.61, { hydrater_profondeur: 2 }),
  tile('3700281704556', 'Crème', 'Topicrem', 'Da Protect Crème Émolliente Visage - 40 ml', '3/f/2/3f2e3056c1117da16e5963ad4ddad2c.jpg', 92, 16.82, { hydrater_profondeur: 2 }),
]
const CARE = [
  tile('3282770391251', 'Soin', 'Ducray', 'Keracnyl Repair Crème Compensatrice - 50 ml', '5/1/f/51ff3f5939bb43d1161a3ceb39e59233.jpg', 89, 16.56, { attenuer_boutons: 2, reduire_taches: 1, hydrater_profondeur: 2 }),
  tile('3665467005264', 'Soin', 'Typology', 'Lab-1006 Niacinamide 12%', '1/e/c/1ecc1f84ddc69d14df0891ea2c77c5.jpg', 85, 16.68, { attenuer_boutons: 2, reduire_taches: 2 }),
]
const ALL = [FIRST, HAIR, ...CREAMS.slice(1), ...CARE]

const TITLE = { text: 'On a trouvé 8\u00a0produits pour 4 de tes 5\u00a0objectifs', strong: '8\u00a0produits' }
const SUB = 'Ils vont à ta peau mixte, sans parfum ni alcool.'

export const CARD_FREE: GoalCardState = { kind: 'found', title: TITLE, sub: SUB, hook: '2 suffisent pour ces 4.', button: 'Voir lesquels', tiles: ALL.map(shut) }
export const CARD_PREMIUM: GoalCardState = { ...CARD_FREE, button: 'Les comparer', tiles: ALL }
export const CARD_CHOOSE: GoalCardState = {
  kind: 'choose',
  title: { text: 'Que veux-tu pour ta peau et tes cheveux\u00a0?', strong: 'ta peau et tes cheveux' },
  sub: 'Choisis tes objectifs, on cherche les produits qui te vont.',
  hook: null,
  button: 'Choisir mes objectifs',
  tiles: [],
}
export const CARD_COVERED: GoalCardState = {
  kind: 'covered',
  title: { text: 'Ta routine coche déjà tes 3\u00a0objectifs', strong: 'déjà tes 3\u00a0objectifs' },
  sub: 'Rien à acheter : garde tes produits.',
  hook: null,
  button: 'Voir ma routine',
  tiles: [],
}

const WANTS = {
  title: 'Tes objectifs',
  items: [BOUTONS, TACHES, EAU, CHEVEUX].map((r) => ({ ...r, ticked: true })).concat({ key: 'unread:0', label: 'Faire pousser mes cils', ticked: false }),
}
const HONEST = {
  title: "Ce qu'on ne te promet pas",
  lines: ["«\u00a0faire pousser mes cils\u00a0» : ça ne se lit pas dans une liste d'ingrédients."],
}
const flagged = (t: GoalTile) => ({
  ean: t.ean, brand: t.brand, name: t.name as string, imageUrl: t.imageUrl,
  said: 'Coche 3 de tes 5\u00a0objectifs', why: 'Contient du parfum, que tu veux éviter', score: null,
  product: t.product as NonNullable<GoalTile['product']>,
})

/** L'écran « Pour toi », tous ses blocs. */
export function screenExample(premium: boolean): GoalScreenView {
  const show = (t: GoalTile) => (premium ? t : shut(t))
  return {
    title: TITLE,
    proof: "472 listes d'ingrédients lues : 312 contiennent ce que tu évites.",
    wants: WANTS,
    start: {
      title: 'Commence par ces 2',
      items: [
        { tile: show(FIRST), ticks: [{ ...BOUTONS, level: 1 }, { ...TACHES, level: 1 }, { ...EAU, level: 2 }] },
        { tile: show(HAIR), ticks: [{ ...CHEVEUX, level: 2 }] },
      ],
      notes: ['À eux 2, ils cochent 4 de tes 5\u00a0objectifs.'],
    },
    groups: [
      {
        use: 'creme', title: 'Crèmes pour le visage', count: '5\u00a0produits', rows: [BOUTONS, TACHES, EAU], without: 'Sans parfum ni alcool',
        mine: { analysisId: 'exemple', ean: null, brand: null, name: 'Ma crème de jour', fallbackImage: null, score: 41, note: 8, levels: {}, avoided: true },
        picks: CREAMS.map(show),
      },
      { use: 'cible', title: 'Sérums et soins ciblés', count: '2\u00a0produits', rows: [BOUTONS, TACHES, EAU], without: 'Sans parfum ni alcool', mine: null, picks: CARE.map(show) },
      { use: 'cheveux', title: 'Soins pour les cheveux', count: '1\u00a0produit', rows: [CHEVEUX], without: 'Sans parfum ni alcool', mine: null, picks: [show(HAIR)] },
    ],
    flagged: {
      title: 'Ils cochent beaucoup, mais pas pour toi',
      items: [
        flagged(tile('3337875916998', 'Crème', 'Vichy', 'Minéral 89 Crème Hydratante Récupération Nuit Mélatonine Pure - 50 ml', '6/d/6/6d687145543e58f1fbc9b2523c33126e.jpg', 84, 16.47, {})),
        flagged(tile('3700928840166', 'Soin', 'Garancia', 'Éclair de Lune la Foudroyante Crème Lactée Anti-taches', 'products/large/3/7/2/372a86e7daccdea53ae18d36720ab4f4.jpg', 79, 16.56, {})),
      ],
    },
    honest: HONEST,
    offer: premium ? null : { button: 'Voir mes 8\u00a0produits', count: 8, best: 100, others: false },
    count: 8,
  }
}

export const SCREEN_EMPTY: GoalScreenState = {
  kind: 'empty',
  wants: { title: 'Tes objectifs', items: [{ key: 'unsure:0', label: 'Moins de chute', ticked: false }] },
  honest: { title: "Ce qu'on ne te promet pas", lines: ["Moins de chute : on ne connaît pas d'ingrédient assez sûr. Si elle dure, parles-en à un médecin."] },
}
