/**
 * Les mots de l'offre et des réponses de Perle, à UN SEUL endroit.
 *
 * Pour changer une phrase, c'est ici et nulle part ailleurs. Textes approuvés :
 * `OFFRE.md`, parties 4, 5 et 12 (chantier du 31/12/2026).
 *
 * Règles tenues :
 *   - « réponse de Perle », jamais « crédit » : on dit les mots des gens ;
 *   - ce qui est annoncé est ce qui s'ouvre : chaque nombre est compté, zéro ne
 *     s'affiche pas ;
 *   - sans l'accord santé, jamais « pour toi » ni « ta peau » ;
 *   - jamais « illimité », jamais un compte à rebours, aucune promesse sur la peau.
 *
 * Pur, essayé dans `lib/__tests__/offerWords.test.ts`.
 */
import type { PaywallSource } from '@/lib/analytics/events'
import type { Bilan } from '@/lib/offer/bilan'
import { firstAnswers, frenchDay, type OfferRules } from '@/lib/offer/rules'

/** Espace insécable : « 88 % » et « 3 jours » ne se coupent pas en fin de ligne. */
const NB = String.fromCharCode(0xa0)

const s = (n: number): string => (n > 1 ? 's' : '')
/** Le nombre ne quitte pas son mot : « il te reste 4 » puis « produits » à la ligne se lisait mal. */
export const products = (n: number): string => `${n}${NB}produit${s(n)}`

// ── L'offre : son titre, selon ce qu'elle voulait faire ──────────────────

export interface OfferFacts {
  firstName: string | null
  /** Accord santé donné : on peut dire « pour toi ». */
  personal: boolean
  /** « ta peau mixte », « tes cheveux ». `null` : peau normale, ou pas dit. */
  mine: string | null
  /** « tes boutons et tes rougeurs ». */
  concerns: string | null
  /** Elle a dit éviter des ingrédients. */
  avoids: boolean
  goals: number
  bilan: Bilan
  /** Quand revient une réponse gratuite : « lundi ». */
  nextAnswer: string | null
  /** Les vrais nombres de l'écran d'où l'on vient (`openOffer`). */
  count?: number
  below?: number
  /** Le produit en question est pour les cheveux. */
  hair?: boolean
}

export interface OfferTitle {
  text: string
  /** Le morceau mis en couleur : il est dans `text`. */
  strong: string
  sub: string | null
}

const SOLUTION = 'Tu scannes en rayon, tu sais, et tu vois quoi prendre à la place.'

/** À partir de 4 produits par jour, ce qu'il reste parle plus que tout le reste. */
const ENOUGH_TO_COUNT = 4

/** « 4 produits », « au moins 10 produits ». */
export const leftLabel = (b: Bilan): string => `${b.atLeast ? 'au moins ' : ''}${products(b.left ?? 0)}`

/** Un prénom plus long casserait le titre sur un petit écran. */
const NAME_MAX = 12

/** « Léa, il te reste 4 produits à vérifier ». */
function named(f: OfferFacts, t: OfferTitle): OfferTitle {
  if (!f.firstName || f.firstName.length > NAME_MAX) return t
  return { ...t, text: `${f.firstName}, ${t.text.charAt(0).toLowerCase()}${t.text.slice(1)}` }
}

function findYourCare(f: OfferFacts): OfferTitle {
  // Sans l'accord santé : ce qu'elle achète, jamais sa peau.
  if (!f.personal) return { text: 'Sache ce que tu achètes, avant de payer.', strong: 'avant de payer', sub: SOLUTION }
  const sub = f.concerns ? `On regarde chaque produit en pensant à ${f.concerns}.` : SOLUTION
  return f.mine
    ? { text: `Trouve enfin les soins qui vont à ${f.mine}.`, strong: f.mine, sub }
    : { text: 'Trouve enfin les soins qui te correspondent.', strong: 'te correspondent', sub }
}

/** Le titre du parcours, de la pastille et du profil : ce qu'il lui reste, sinon ce qu'elle cherche. */
function general(f: OfferFacts): OfferTitle {
  const { total, left } = f.bilan
  if (f.personal && total !== null && left !== null && total >= ENOUGH_TO_COUNT && left > 0) {
    return named(f, {
      text: `Il te reste ${leftLabel(f.bilan)} à vérifier`,
      strong: leftLabel(f.bilan),
      sub: 'Lesquels garder, et par quoi remplacer les autres.',
    })
  }
  return named(f, findYourCare(f))
}

const orWait = (f: OfferFacts): string =>
  f.nextAnswer ? `Maintenant avec Premium, ou ${f.nextAnswer} avec ta réponse gratuite.` : 'Tout de suite, avec Premium.'

export function offerTitle(source: PaywallSource, f: OfferFacts): OfferTitle {
  const n = f.count ?? 0
  switch (source) {
    case 'replacement': {
      if (n < 1) return general(f)
      const same = `Même usage${f.personal && f.avoids ? ', sans ce que tu évites' : ''}.`
      const sub = `${same} Premium te montre ${n > 1 ? 'lesquels' : 'lequel'}, pour tous tes produits.`
      if (!f.personal) {
        const strong = `${n > 1 ? 'mieux notés' : 'mieux noté'}`
        return { text: `${products(n)} ${strong} que celui-là`, strong, sub }
      }
      const strong = n > 1 ? 'te vont mieux' : 'te va mieux'
      return { text: `${products(n)} ${strong} que celui-là`, strong, sub }
    }
    case 'credits': {
      const title = bilanTitle(f.bilan)
      if (!title) return general(f)
      const left = f.bilan.left ?? 0
      return {
        ...title,
        sub: left > 0 ? `Il t'en reste ${f.bilan.atLeast ? 'au moins ' : ''}${left}. Avec Premium, tu finis aujourd'hui.` : SOLUTION,
      }
    }
    case 'history': {
      if (n < 2) return general(f)
      const bad = f.below ?? 0
      const start = bad > 0 ? `${bad} ${bad > 1 ? 'ont' : 'a'} moins de 10 sur 20. ` : ''
      return {
        text: `Tu as scanné ${products(n)}. Lesquels ${f.personal ? 'sont faits pour toi' : 'garder'} ?`,
        strong: f.personal ? 'faits pour toi' : 'garder',
        sub: `${start}Premium vérifie chacun${f.personal ? ' pour ta peau' : ''} et te montre par quoi le remplacer.`,
      }
    }
    case 'compat':
      // Sans l'accord santé, la fiche le demande : elle n'ouvre pas l'offre.
      if (!f.personal) return general(f)
      return n > 0
        ? {
            text: `${n} point${s(n)} à regarder pour ${f.hair ? 'tes cheveux' : 'ta peau'}`,
            strong: `${n} point${s(n)}`,
            sub: `Premium te dit ${n > 1 ? 'lesquels' : 'lequel'}, si tu peux le garder, et quoi prendre à la place.`,
          }
        : {
            text: 'Ce produit est-il fait pour toi ?',
            strong: 'fait pour toi',
            sub: 'Premium te le dit, et te montre quoi prendre à la place.',
          }
    case 'routine':
      return n > 0
        ? {
            text: `${products(n)} de ta routine ${n > 1 ? 'peuvent être remplacés' : 'peut être remplacé'}`,
            strong: products(n),
            sub: `Vois tous les remplaçants d'un coup${f.personal && f.avoids ? ', sans ce que tu évites' : ''}.`,
          }
        : general(f)
    case 'goals':
      return {
        text:
          f.goals > 1
            ? `Ta routine couvre-t-elle tes ${f.goals} objectifs ?`
            : `Ta routine couvre-t-elle ${f.goals === 1 ? 'ton objectif' : 'tes objectifs'} ?`,
        strong: f.goals > 1 ? `tes ${f.goals} objectifs` : f.goals === 1 ? 'ton objectif' : 'tes objectifs',
        sub: 'Premium regarde produit par produit : ce qui aide, ce qui manque.',
      }
    case 'coach':
      return { text: 'Perle peut te répondre maintenant', strong: 'maintenant', sub: orWait(f) }
    case 'promise':
      return { text: "Est-ce qu'il tient sa promesse ?", strong: 'tient sa promesse', sub: orWait(f) }
    case 'compare':
      return f.personal
        ? { text: 'Lequel te va le mieux ?', strong: 'te va le mieux', sub: orWait(f) }
        : { text: 'Lequel choisir ?', strong: 'choisir', sub: orWait(f) }
    case 'return': {
      const sub = "On finit aujourd'hui ?"
      if (f.bilan.replace > 0) {
        const many = f.bilan.replace > 1
        return {
          text: many ? `Tes ${products(f.bilan.replace)} à remplacer attendent toujours` : 'Ton produit à remplacer attend toujours',
          strong: 'à remplacer',
          sub,
        }
      }
      return f.bilan.left
        ? { text: `Il te reste ${leftLabel(f.bilan)} à vérifier`, strong: leftLabel(f.bilan), sub }
        : general(f)
    }
    default:
      return general(f)
  }
}

// ── Le bilan ─────────────────────────────────────────────────────────────

/** « 3 produits vérifiés : 1 à garder, 2 à remplacer ». `null` : rien de vérifié. */
export function bilanTitle(b: Bilan): { text: string; strong: string } | null {
  const n = b.checked.length
  if (n === 0) return null
  const start = `${products(n)} vérifié${s(n)} : `
  if (b.replace === 0) {
    const strong = n === 1 ? 'à garder' : 'tous à garder'
    return { text: `${start}${strong}`, strong }
  }
  if (b.keep === 0) {
    const strong = n === 1 ? 'à remplacer' : `${n === 2 ? 'les deux' : 'tous'} à remplacer`
    return { text: `${start}${strong}`, strong }
  }
  const strong = `${b.replace} à remplacer`
  return { text: `${start}${b.keep} à garder, ${strong}`, strong }
}

// ── Le corps de l'offre ──────────────────────────────────────────────────

export const OFFER_PARTS = {
  result: 'TON PREMIER RÉSULTAT',
  premium: 'AVEC PREMIUM',
  compare: 'LA DIFFÉRENCE',
} as const

export const changesTitle = (personal: boolean): string => (personal ? 'CE QUI CHANGE POUR TOI' : 'CE QUI CHANGE')

/** Sous son produit et son remplaçant : ce qu'elle a vu une fois, pour tous les autres. */
export const RESULT_LINE = "C'était un seul produit. Avec Premium, tu fais pareil avec tous les autres."

export const MINE_LABEL = 'Le tien'
export const betterLabel = (personal: boolean): string => (personal ? 'Mieux pour toi' : 'Mieux noté')

/**
 * Ce que Premium fait, en quatre lignes. Chacune existe vraiment dans l'appli.
 * Sans l'accord santé, rien n'est vérifié « pour elle » et elle n'a pas
 * d'objectifs : on n'annonce que ce qui marche sans.
 */
export function premiumLines(f: Pick<OfferFacts, 'personal' | 'mine'>): string[] {
  if (!f.personal) {
    return [
      'Pour chaque produit, tous ceux qui sont mieux notés',
      'Ses promesses, regardées une par une',
      'Deux produits comparés, pour choisir le bon',
      'Perle, quand tu hésites',
    ]
  }
  return [
    `Tous tes produits vérifiés pour ${f.mine === 'tes cheveux' ? 'tes cheveux' : 'ta peau'}`,
    'Pour chacun, tous les remplaçants qui te vont mieux',
    'Tes objectifs : ce que ta routine couvre, ce qui manque',
    'Perle, quand tu hésites',
  ]
}

const per = (period: string): string =>
  period === 'daily' ? 'par jour' : period === 'weekly' ? 'par semaine' : period === 'monthly' ? 'par mois' : ''

const now = (period: string): string =>
  period === 'daily' ? "aujourd'hui" : period === 'weekly' ? 'cette semaine' : period === 'monthly' ? 'ce mois-ci' : ''

export const answers = (n: number): string => `${n} réponse${s(n)} de Perle`

/** Ce que le parcours vient déjà de lui donner, avant le compte. */
export interface Welcome {
  /** Son premier produit a été vérifié pour elle : c'est sa première réponse. */
  answered: boolean
  /** Son remplaçant a été montré en entier : c'est celui qui est offert. */
  replaced: boolean
}

/**
 * Ce que donne le gratuit, tel que le serveur l'applique. `welcome` : elle arrive, et
 * ce qu'elle vient de voir compte déjà (« dont celle-ci »). `null` : elle a un compte.
 */
export function freeLine(rules: OfferRules, welcome: Welcome | null): string {
  const usual = `${answers(rules.amount)} ${per(rules.period)}`.trim()
  if (!welcome) return usual
  const n = rules.replacements
  const gift =
    n <= 0 ? '' : welcome.replaced && n === 1 ? ', et ce remplaçant offert' : `, et ${n} remplaçant${s(n)} offert${s(n)}`
  if (rules.welcome <= 0 || !now(rules.period)) return usual + gift
  const first = welcome.answered ? ', dont celle-ci' : ''
  return `${answers(firstAnswers(rules))} ${now(rules.period)}${first}, puis ${rules.amount} ${per(rules.period)}${gift}`
}

export const PREMIUM_LINE = "Tout, aujourd'hui"

/** « jusqu'à 50 réponses par jour » : petit, mais toujours lisible. */
export const premiumSmall = (rules: OfferRules): string | null =>
  rules.premiumPerDay ? `jusqu'à ${rules.premiumPerDay} réponses par jour` : null

/** La date, jamais une durée : « En gratuit, tu finis le lundi 11 janvier. » */
export const finishLine = (date: Date, atLeast: boolean): { free: string; premium: string } => ({
  free: `En gratuit, tu finis ${atLeast ? 'au plus tôt ' : ''}le ${frenchDay(date).replace(/ /g, NB)}.`,
  premium: "Avec Premium, aujourd'hui.",
})

/** « 1 produit vérifié sur 5 ». */
export const progressLine = (b: Bilan): string | null =>
  b.total === null || b.left === 0
    ? null
    : `${products(b.checked.length)} vérifié${s(b.checked.length)} sur ${b.atLeast ? `plus de ${b.total - 1}` : b.total}`

/** Ses deux réponses, telles quelles : « 3 à 5 produits arrêtés cette année ». */
export const STOPPED_SAID: Record<'un_deux' | 'trois_cinq' | 'plus_cinq', string> = {
  un_deux: '1 ou 2 produits arrêtés cette année',
  trois_cinq: '3 à 5 produits arrêtés cette année',
  plus_cinq: 'Plus de 5 produits arrêtés cette année',
}

/** Le bouton d'achat quand le magasin n'accorde pas d'essai. */
export const BUY_LABEL = 'Vérifier tous mes produits'

/** La fenêtre du magasin vient d'être refermée sans payer. */
export const PAYMENT_CLOSED = {
  title: "Pas de souci, rien n'a été payé.",
  text: 'Ton bilan et tes réponses gratuites restent ici.',
  monthly: 'Voir la formule au mois',
  again: 'Revoir les formules',
  free: 'Continuer en gratuit',
}
