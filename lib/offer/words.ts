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
 *   - sans l'accord santé, jamais « pour toi » ni « ta peau », sauf « 11 alternatives pour toi »
 *     (Brian, 01/01/2027) ;
 *   - jamais « illimité », jamais un compte à rebours, aucune promesse sur la peau.
 *
 * Pur, essayé dans `lib/__tests__/offerWords.test.ts`.
 */
import type { PaywallSource } from '@/lib/analytics/events'
import type { Bilan } from '@/lib/offer/bilan'
import type { ReplacementKind } from '@/lib/offer/openOffer'
import { firstAnswers, frenchDay, type OfferRules } from '@/lib/offer/rules'
import type { LastWord } from '@/lib/offer/lastWord'
import type { TitleNo } from '@/lib/offer/titleTurn'
import type { BetterAim } from '@/lib/onboarding/alternative'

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
  /** Elle vient d'en voir un en entier : ceux-là sont « les autres ». */
  others?: boolean
  /** Ce que le bloc disait des remplaçants. Absent : ils lui vont mieux. */
  kind?: ReplacementKind
}

export interface OfferTitle {
  text: string
  /** Le morceau mis en couleur : il est dans `text`. */
  strong: string
  sub: string | null
}

/** « 10 autres produits », ou « 10 produits ». */
const counted = (n: number, others: boolean | undefined): string => (others ? `${n}${NB}autre${s(n)} produit${s(n)}` : products(n))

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

/** Un jour de grosses courses : les mêmes mots en haut de l'historique et sur l'offre. */
export const bigDayTitle = (n: number, below: number, personal: boolean): OfferTitle => ({
  text: `Tu as scanné ${products(n)}. Lesquels ${personal ? 'sont faits pour toi' : 'garder'} ?`,
  strong: personal ? 'faits pour toi' : 'garder',
  sub: below > 0 ? `${below} ${below > 1 ? 'ont' : 'a'} moins de 10 sur 20.` : null,
})

export const bigDayButton = (n: number): string => `Vérifier mes ${products(n)}`

export function offerTitle(source: PaywallSource, f: OfferFacts): OfferTitle {
  const n = f.count ?? 0
  switch (source) {
    case 'replacement': {
      if (n < 1) return general(f)
      const same = `Même usage${f.personal && f.avoids ? ', sans ce que tu évites' : ''}.`
      const sub = `${same} Premium te montre ${n > 1 ? 'lesquels' : 'lequel'}, pour tous tes produits.`
      if (f.kind === 'each') {
        const strong = counted(n, f.others)
        return {
          text: `${strong} ${n > 1 ? 'peuvent être remplacés' : 'peut être remplacé'}`,
          strong,
          sub: `Premium te montre par quoi${f.personal && f.avoids ? ', sans ce que tu évites' : ''}.`,
        }
      }
      const suits = n > 1 ? 'te vont' : 'te va'
      const noted = `noté${s(n)}`
      const [strong, end] =
        f.kind === 'noted'
          ? [`bien ${noted}`, 'dans ce rayon']
          : f.kind === 'rated' || !f.personal
            ? [`mieux ${noted}`, 'que celui-là']
            : f.kind === 'also'
              ? [`${suits} aussi`, '']
              : [`${suits} mieux`, 'que celui-là']
      return { text: `${counted(n, f.others || f.kind === 'also')} ${strong} ${end}`.trim(), strong, sub }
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
      const { text, strong, sub } = bigDayTitle(n, f.below ?? 0, f.personal)
      return {
        text,
        strong,
        sub: `${sub ? `${sub} ` : ''}Premium vérifie chacun${f.personal ? ' pour ta peau' : ''} et te montre par quoi le remplacer.`,
      }
    }
    case 'compat':
      // Sans l'accord santé, la fiche le demande : elle n'ouvre pas l'offre.
      if (!f.personal) return general(f)
      return n > 0
        ? {
            text: `${n} ${pointsLine(n, f.hair === true, f.others)}`,
            strong: `${n} ${f.others ? `autre${s(n)} ` : ''}point${s(n)}`,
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
    case 'goal_products': {
      // Sans l'accord santé, rien n'a été cherché pour elle.
      if (n < 1 || !f.personal) return general(f)
      const strong = n > 1 ? counted(n, f.others) : f.others ? 'un autre produit' : 'un produit'
      return {
        text: `On a trouvé ${strong} pour toi`,
        strong,
        sub: `${n > 1 ? 'Ils te vont' : 'Il te va'}${f.avoids ? ', sans ce que tu évites' : ''}. Premium te montre ${n > 1 ? 'lesquels' : 'lequel'}.`,
      }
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

// ── La fiche d'un produit ────────────────────────────────────────────────

/**
 * Ses derniers produits, sur l'accueil (Brian, 01/01/2027). « Pas encore vérifiés » ne
 * voulait rien dire à personne : le titre dit quoi faire, et chaque ligne a son lien.
 */
export const HOME_LIST = {
  title: (unscored: boolean): string => (unscored ? 'Vérifie ta compatibilité' : 'Tes derniers produits'),
  seeScore: 'Voir mon score',
}

/** « ta peau » ou « tes cheveux ». */
const part = (hair: boolean): string => (hair ? 'tes cheveux' : 'ta peau')

export const checkTitle = (hair: boolean): string => (hair ? 'Est-ce qu\'il va à tes cheveux ?' : 'Est-ce qu\'il te va ?')
export const checkButton = (hair: boolean): string => `Vérifier pour ${hair ? 'mes cheveux' : 'ma peau'}`

/** « Perle lit sa liste pour ta peau sèche et tes rougeurs, sans oublier ce que tu évites. » */
export function checkLine(f: { hair: boolean; mine: string | null; concerns: string | null; avoids: boolean }): string {
  const who = [f.mine ?? part(f.hair), ...(f.concerns ? [f.concerns] : [])].join(', ')
  return `Perle lit sa liste pour ${who}${f.avoids ? ', et cherche ce que tu évites' : ''}.`
}

/** Pas de réseau, ou Perle en panne. */
export const CHECK_FAILED = {
  text: "Perle n'a pas pu répondre. Vérifie ta connexion, puis réessaie.",
  button: 'Réessayer',
}

/** « Il te reste 2 réponses de Perle cette semaine ». */
export const answersLeftLine = (n: number, period: string): string => `Il te reste ${answers(n)} ${now(period)}`.trim()

/** Ce qu'elle évite : toujours dit, en entier, même quand tout le reste est fermé. */
export const AVOIDS = {
  found: 'Contient ce que tu évites : ',
  none: 'Rien de ce que tu évites',
  ask: 'Un ingrédient à éviter ? Dis-le-moi',
}

/**
 * Plus de réponse gratuite : le vrai nombre de points, sans les dire. `others` : ce
 * qu'elle évite est déjà écrit en rouge, ceux-là s'y ajoutent.
 */
export const pointsLine = (n: number, hair: boolean, others = false): string =>
  `${others ? `autre${s(n)} ` : ''}point${s(n)} à regarder pour ${part(hair)}`
export const pointsButton = (n: number): string => (n > 1 ? 'Voir lesquels' : n === 1 ? 'Voir lequel' : 'Le vérifier maintenant')
export const nextAnswerLine = (when: string | null): string =>
  when ? `Ta prochaine réponse gratuite arrive ${when}.` : 'Tu as utilisé tes réponses gratuites.'
/** Le même refus, dans un écran qui vient d'échouer : d'abord ce qui s'est passé. */
export const noAnswerLine = (when: string | null): string =>
  `Tu as utilisé tes réponses gratuites.${when ? ` La prochaine arrive ${when}.` : ''}`
/** Une abonnée qui a tout utilisé aujourd'hui : rien à lui vendre. */
export const premiumUsedLine = (rules: OfferRules): string =>
  `Tu as utilisé ${rules.premiumPerDay ? `tes ${rules.premiumPerDay} réponses` : 'tes réponses'} d'aujourd'hui. Elles reviennent demain.`

// ── L'analyse complète ───────────────────────────────────────────────────

/** « A », « A ni B », « A, B ni C ». */
const neither = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ni ${names[names.length - 1]}`

/**
 * Ce que dit la liste d'ingrédients (`lib/analysis/composition`). Aucun mot technique :
 * ni « spectre », ni « top 5 », ni « pénalité ». On dit combien il y en a.
 */
export const COMPOSITION = {
  title: (n: number): string => (n > 1 ? `Ses ${n}${NB}ingrédients` : 'Son ingrédient'),
  order: (water: boolean): string => `Au début, ce qu'il y a le plus${water ? `${NB}: ici, de l'eau` : ''}.`,
  /** Les premiers font presque tout le produit : leur couleur compte plus que celle des derniers. */
  mainClean: (total: number): string =>
    `${total > 1 ? `Ses ${total}${NB}premiers sont verts` : 'Le premier est vert'}${NB}: rien à signaler dans ce qu'il y a le plus.`,
  mainBad: (names: readonly string[], total: number): { strong: string; after: string } => ({
    strong: `${names.length} de ses ${total}${NB}premiers`,
    after: ` ${names.length > 1 ? 'sont notés' : 'est noté'} orange ou rouge${NB}: ${names.join(', ')}.`,
  }),
  /** La nuance : mal noté, mais presque pas dedans. `null` : rien à nuancer. */
  traces: (traces: number, total: number): string | null => {
    if (traces === 0) return null
    const who =
      traces < total
        ? traces > 1 ? `${traces}${NB}des moins bien notés sont` : 'Un des moins bien notés est'
        : traces > 1 ? `Les ${traces}${NB}moins bien notés sont` : 'Le moins bien noté est'
    return `${who} en toute petite quantité${NB}: moins de 1${NB}%.`
  },
  /** Dans la liste, au-dessus du premier concerné. */
  fromHere: `À partir d'ici, moins de 1${NB}% de chaque`,
  open: (n: number): string => (n > 1 ? `Voir les ${n} ingrédients` : 'Voir son ingrédient'),
  /** Sous sa bande, en haut de la fiche. */
  count: (n: number): string => `${n}${NB}ingrédient${s(n)}`,
  found: "Ce qu'on y trouve",
  onlyWithout: "Ce qu'on n'y trouve pas",
  moreFound: (n: number): string => (n > 1 ? `Voir les ${n} autres` : "Voir l'autre"),
  without: (names: readonly string[]): string => `Sans ${neither(names)}`,
  moreWithout: (n: number): string => `et ${n} autre${s(n)} famille${s(n)}`,
}

export const CONSENT_ASK = {
  text: "Pour savoir s'il te va, j'ai besoin de ton accord sur tes réponses.",
  button: 'Lire et décider',
}
export const profileAsk = (hair: boolean): string =>
  `Dis-moi comment ${hair ? 'sont tes cheveux' : 'est ta peau'}, et je te réponds.`

/** Son score sur ce produit : « 88 % » avec l'accord santé, « 17 sur 20 » sans. */
export const scoreText = (score: number, personal: boolean): string =>
  personal ? `${score}${NB}%` : `${Math.round(score / 5)}${NB}sur${NB}20`

/**
 * Ce qu'on sait d'une liste d'alternatives. Tout ce qui s'affiche en sort : rien n'est dit
 * qui n'ait été calculé, et pour CHAQUE produit de la liste.
 */
export interface AlternativesFacts {
  /** `better` : mieux que le sien ; `also` : le sien lui va déjà ; `rated` : rien n'est vérifié pour elle. */
  aim: BetterAim
  count: number
  /** En `rated` : chacun est mieux noté que le sien. Sinon ils sont seulement bien notés. */
  higher: boolean
  /** Ses réponses ont servi au calcul (accord santé, et au moins une réponse). */
  personal: boolean
  /** Le sien contient ce qu'elle évite : les autres ne lui vont pas « aussi ». */
  warned: boolean
  /** « ta peau mixte et sensible ». */
  skin: string | null
  /** « parfum », « alcool ». Vide : trop à citer. `null` : elle n'évite rien. */
  avoided: readonly string[] | null
  /** Combien ont un ingrédient connu pour son souci, et lequel : « tes boutons ». */
  helped: { count: number; concern: string } | null
  /** En `rated` : le titre de ce produit. Sans lui, le deuxième : vrai pour tout le monde. */
  title?: TitleNo
  /** Le premier vient d'un rayon voisin : ce que c'est (« une brume parfumée »). Un simple autre format n'est pas ici. */
  instead?: string | null
}

/** Notés avec ses réponses : des « % », et « te vont ». Sinon, les étoiles de leur fiche. */
export const scoredForHer = (f: Pick<AlternativesFacts, 'aim' | 'personal'>): boolean => f.personal && f.aim !== 'rated'

/** « te vont mieux », « te va », « sont mieux notés », « est bien noté ». */
function doWell(f: AlternativesFacts): string {
  const many = f.count > 1
  const better = f.aim === 'better' || (f.aim === 'rated' && f.higher)
  return scoredForHer(f)
    ? `te ${many ? 'vont' : 'va'}${better ? ' mieux' : ''}`
    : `${many ? 'sont' : 'est'} ${better ? 'mieux' : 'bien'} noté${s(f.count)}`
}

/** Une ligne, deux lignes, sur un téléphone de 375 de large. */
const ONE_LINE = 40
export const TWO_LINES = 84

const upper = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1)

/**
 * Pourquoi ceux-là, sous le titre d'un bloc flouté : sa peau, ce qu'elle évite, et combien
 * ont un ingrédient connu pour son souci. C'est ce qui dit « la réponse est là », sans
 * promettre qu'un produit réglera quoi que ce soit.
 */
export function whyThese(f: AlternativesFacts): string | null {
  const names = f.avoided ?? []
  const without = f.avoided === null ? null : `sans ${names.join(' ni ') || 'ce que tu évites'}`
  const asked = names.length > 0 ? ", comme tu l'as demandé" : ''
  // Rien n'a été vérifié pour elle. Ce qu'elle évite, lui, est bien écarté.
  if (!scoredForHer(f)) return without && `${upper(without)}${(without + asked).length < ONE_LINE ? asked : ''}.`

  const skin = f.skin && `Vérifié${s(f.count)} pour ${f.skin}`
  const first = skin
    ? `${skin}${without ? `, ${without}` : ''}.`
    : `Même usage${without ? `, ${without}${asked}` : ' que le tien'}.`
  // Tout ne tient pas en deux lignes : sa peau d'abord. Mais si le sien contient ce qu'elle
  // évite, c'est ça qu'on dit des autres.
  const parts = [skin, without && upper(without)].filter((p): p is string => Boolean(p)).map((p) => `${p}.`)
  if (f.warned) parts.reverse()
  const facts = [first, ...parts]
  const helped = f.helped && helpedLine(f.count, f.helped)
  return [...(helped ? facts.map((t) => `${t} ${helped}`) : []), ...facts].find((t) => t.length <= TWO_LINES) ?? first
}

/** « 3 ont un bon ingrédient pour tes boutons. » */
function helpedLine(count: number, { count: n, concern }: { count: number; concern: string }): string {
  const who = count === 1 ? 'Il a' : n === count ? 'Tous ont' : n > 1 ? `${n} ont` : "L'un d'eux a"
  return `${who} un bon ingrédient pour ${concern}.`
}

/**
 * Les titres d'un produit pas encore vérifié (Brian, 01/01/2027), dans l'ordre où ils tournent.
 * Lequel, et lesquels sont vrais pour elle : `lib/offer/titleTurn.ts`. Une seule ligne.
 */
const UNCHECKED_TITLES: Record<TitleNo, (n: number) => { text: string; strong: string }> = {
  1: (n) => ({ text: n > 1 ? 'Les alternatives faites pour toi' : 'Une alternative faite pour toi', strong: 'pour toi' }),
  2: (n) => ({ text: `${alternatives(n)} pour toi`, strong: alternatives(n) }),
  3: (n) => ({ text: n > 1 ? 'Tes meilleures alternatives' : 'Ta meilleure alternative', strong: n > 1 ? 'meilleures' : 'meilleure' }),
  4: (n) => ({ text: `Mieux pour toi${NB}: ${alternatives(n).toLowerCase()}`, strong: 'Mieux pour toi' }),
  5: (n) => ({ text: n > 1 ? 'Des alternatives choisies pour toi' : 'Une alternative choisie pour toi', strong: 'pour toi' }),
}
const alternatives = (n: number): string => (n > 1 ? `${n}${NB}alternatives` : 'Une alternative')

/**
 * « 4 produits te vont mieux », « 3 autres produits te vont aussi ». Tant que rien n'est
 * vérifié, jamais « te va » : un des cinq titres ci-dessus, `f.title`.
 */
export function alternativesTitle(f: AlternativesFacts): OfferTitle {
  const sub = whyThese(f)
  if (f.instead) return { ...insteadTitle(f, f.instead), sub }
  if (f.aim === 'rated') {
    return { ...UNCHECKED_TITLES[f.title ?? 2](f.count), sub }
  }
  const strong = counted(f.count, f.aim === 'also')
  return { text: `${strong} ${doWell(f)}${f.aim === 'also' && !f.warned ? ' aussi' : ''}`, strong, sub }
}

/** Ce n'est pas le même produit : on le dit d'abord. Le sien est bon : « aussi », rien à lâcher. */
const insteadTitle = (f: Pick<AlternativesFacts, 'aim' | 'warned'>, instead: string): { text: string; strong: string } => ({
  text: `Essaie ${f.aim === 'also' && !f.warned ? 'aussi' : 'plutôt'} ${instead}`,
  strong: instead,
})

/** Sous le nom d'un produit ouvert, quand ce n'est pas le même objet que le sien : « Un déodorant en stick ». */
export const formatLine = (p: { instead?: string; less?: string }): string | null =>
  p.instead ? upper(p.instead) : p.less ? lessLine(p.less) : null
/** Plus d'une ligne sous un nom : on garde l'essentiel. */
const lessLine = (less: string): string => (less.length <= 22 ? `Plus simple${NB}: ${less}` : 'Plus simple')

/** Une teinte ne se compare pas : on donne la gamme, elle choisit sa couleur. */
export const SHADE = 'Choisis ta teinte dans la gamme'

/** Au-dessus de celui qui est montré en entier. */
export const offeredTitle = (f: AlternativesFacts): OfferTitle =>
  f.aim === 'better' && !f.instead
    ? { text: betterLabel(f.personal), strong: 'Mieux', sub: null }
    : { ...alternativesTitle({ ...f, count: 1 }), sub: null }

/** Sous lui, les autres encore fermés : « Et 3 autres te vont mieux aussi. » */
export const othersLine = (f: AlternativesFacts): string =>
  `Et ${f.count > 1 ? `${f.count}${NB}autres` : 'un autre'} ${doWell(f)} aussi.`

export const BETTER = {
  /** Le sien est bon, ou on ne sait pas encore : rien à « remplacer ». */
  open: (aim: BetterAim, n: number): string =>
    aim === 'better'
      ? 'Voir par quoi le remplacer'
      : aim === 'rated'
        ? n > 1 ? 'Voir mes alternatives' : 'Voir mon alternative'
        : n > 1 ? 'Voir lesquels' : 'Voir lequel',
  gift: "Voir celui qui m'est offert",
  sheet: 'Voir sa fiche',
  all: (n: number): string => `Voir ${n > 1 ? `les ${n} autres` : "l'autre"}`,
  aisle: 'Voir tout le rayon',
  searching: 'Je cherche…',
  unread: "Je n'ai pas pu regarder le rayon.",
  retry: 'Réessayer',
}

/** La seule question, quand on ne sait pas ce que c'est. */
export const WHAT = {
  title: "C'est quoi ?",
  sub: 'Dis-le-moi, et je cherche mieux.',
  other: 'Autre',
}

const SCENTS: readonly [RegExp, string][] = [
  [/cologne/, 'Une eau de Cologne'],
  [/eau-de-toilette/, 'Une eau de toilette'],
  [/eau-de-parfum/, 'Une eau de parfum'],
  [/brume/, 'Une brume parfumée'],
  [/eau-fraiche/, 'Une eau fraîche'],
]

/** Rien trouvé, même en allant plus loin : la vraie raison (`lib/offer/lastWord.ts`), jamais un trou. */
export function lastLine(f: {
  word: LastWord
  aim: BetterAim
  /** Son profil a servi au calcul : « pour toi » est vrai. */
  personal: boolean
  /** Le sien contient ce qu'elle évite : on ne lui dit pas qu'il suffit. */
  warned: boolean
  avoided: readonly string[] | null
  /** Le rayon où l'on a cherché. */
  category: string | null
}): string {
  const word = f.warned && (f.word === 'best' || f.word === 'good') ? 'seek' : f.word
  switch (word) {
    case 'treatment':
      return "C'est un traitement : demande à ton pharmacien."
    case 'what':
      return WHAT.title
    case 'perfume': {
      const scent = SCENTS.find(([re]) => re.test(f.category ?? ''))?.[1]
      return scent ? `${scent} contient toujours du parfum, et tu l'évites.` : "C'est un parfum, et tu évites le parfum."
    }
    case 'best':
      return 'Il fait déjà partie des mieux notés de son rayon.'
    case 'good':
      return `Il est déjà bien noté, et je n'ai pas trouvé mieux${f.personal ? ' pour toi' : ''}.`
    case 'tool':
      return `Un ${/rasoir/.test(f.category ?? '') ? 'rasoir' : 'accessoire'} se choisit à l'usage, pas à sa composition.`
    default:
      // Vérifié, et il lui va : rien à chercher en magasin.
      if (f.aim === 'also' && !f.warned) return "Il te va déjà, et je n'ai pas trouvé mieux."
      return `En magasin, cherche 4${NB}étoiles et plus${f.avoided === null ? '' : `, sans ${f.avoided.join(' ni ') || 'ce que tu évites'}`}.`
  }
}

/** Les remplaçants de toute sa routine, d'un seul bouton. */
export const ROUTINE_SWAPS = {
  button: (n: number): string => `Voir par quoi ${n > 1 ? 'les' : 'le'} remplacer`,
  allGood: (personal: boolean): string =>
    personal ? 'Rien à remplacer : tes produits te vont.' : 'Rien à remplacer : tes produits sont bien notés.',
}

/** L'écran « Tes remplacements » : à gauche le sien, à droite ce qu'on met à la place. */
export const SWAPS = {
  /** Le même nombre que la carte de l'accueil : ses produits, qu'ils aient un remplaçant ou non. `null` : pas encore lu. */
  title: (n: number | null): { title: Said; short: Said } => {
    const strong = 'à remplacer'
    if (n === null) return { title: { text: 'Produits à remplacer', strong }, short: { text: 'À remplacer', strong: 'À remplacer' } }
    if (n === 0) return { title: { text: 'Rien à remplacer', strong: '' }, short: { text: 'Rien à remplacer', strong: '' } }
    return { title: { text: `${products(n)} ${strong}`, strong }, short: { text: `${n}${NB}${strong}`, strong } }
  },
  mine: (n: number): string => (n > 1 ? 'Tes produits' : 'Ton produit'),
  /** Ce que ce produit coche, pour elle. Deux faits au plus, tous les deux vérifiés dans sa liste. */
  why: (f: {
    avoided: readonly string[] | null
    helps: string | null
    skin: string | null
    score: number
    /** `null` : pas vérifié pour elle, on ne compare pas. */
    mine: number | null
    personal: boolean
  }): string => {
    const without = f.avoided === null ? null : `sans ${f.avoided.join(' ni ') || 'ce que tu évites'}`
    const parts = [without, f.helps && `bon pour ${f.helps}`].filter((p): p is string => Boolean(p))
    if (parts.length > 0) return upper(parts.join(', '))
    if (f.personal && f.skin) return `Vérifié pour ${f.skin}`
    if (f.mine === null) return `${scoreText(f.score, f.personal)} pour toi`
    return `${scoreText(f.score, f.personal)} au lieu de ${scoreText(f.mine, f.personal)}`
  },
  /** À la place du score : on ne fait pas passer un calcul pour une vérification. */
  unchecked: 'Pas vérifié',
  routine: {
    put: 'Mettre dans ma routine',
    in: 'Dans ta routine',
    undo: 'Annuler',
    failed: "Ta routine n'a pas changé. Réessaie.",
  },
  searching: 'Je cherche…',
  /** Sous le nom du remplaçant : il fait moins de choses que le sien. */
  simpler: 'Plus simple',
  /** Sa liste est illisible : rien à chercher. */
  unreadable: "Pas encore d'autre produit à te proposer.",
  same: 'Même choix que pour un autre produit.',
  unread: "Je n'ai pas pu chercher.",
  empty: { text: 'Rien à remplacer pour le moment.', button: 'Scanner un produit' },
  failed: 'Je ne peux pas lire tes produits. Vérifie ta connexion.',
  /** `others` : elle en voit déjà un en entier. */
  open: (n: number, others: boolean): string =>
    others ? (n > 1 ? `Voir mes ${n}${NB}autres` : 'Voir mon autre remplaçant') : ROUTINE_SWAPS.button(n),
  closed: (score: string): string => `Remplaçant fermé, ${score}. Ouvrir Premium`,
}

/** Ce que sa routine fait pour ses objectifs : avec Premium. */
export const GOALS_CLOSED = {
  text: (goals: number): string =>
    `${goals > 1 ? `Tes ${goals} objectifs sont-ils couverts ?` : 'Ton objectif est-il couvert ?'} Premium te dit ce qui aide et ce qui manque.`,
  button: 'Voir ma routine en entier',
}

/** Sous ses objectifs, dans la routine : l'écran « Pour toi ». */
export const GOALS_SEARCH = 'Chercher des produits pour toi'

/** Tout le rayon, trié pour elle : avec Premium. */
export const AISLE_CLOSED = 'Premium te montre tous les produits du rayon qui te vont mieux, sans ce que tu évites.'

/** À 70 ou plus, on ne vend rien : c'est ce qui rend le reste crédible. */
export const keepTitle = (personal: boolean, hair: boolean): OfferTitle => ({
  text: `${!personal ? 'Celui-là est bien noté' : hair ? 'Celui-là va à tes cheveux' : 'Celui-là te va'}. Garde-le.`,
  strong: 'Garde-le.',
  sub: null,
})

/** Bon score, mais ce qu'elle évite est dedans : jamais « garde-le ». */
export const KEEP_WARNED: OfferTitle = {
  text: 'Bon score, mais il contient ce que tu évites.',
  strong: 'ce que tu évites',
  sub: 'Si tu y réagis, prends-en un autre.',
}

// ── Le solde ─────────────────────────────────────────────────────────────

/** La pastille du haut : « 2 réponses ». */
export const answersShort = (n: number): string => `${n}${NB}réponse${s(n)}`

const EACH: Record<string, string> = { daily: 'chaque jour', weekly: 'chaque lundi', monthly: 'chaque mois' }

export const BALANCE = {
  title: 'Réponses de Perle',
  /** La fin de « Il t'en reste 2 … ». */
  now: (period: string): string => now(period),
  none: (period: string): string => `Il ne t'en reste plus ${now(period)}`.trim(),
  /** « Tu en reçois 1 chaque lundi. » `null` : elles ne reviennent pas, on ne dit rien. */
  refill: (amount: number, period: string): string | null =>
    amount > 0 && EACH[period] ? `Tu en reçois ${amount} ${EACH[period]}.` : null,
}

/** La ligne Premium du profil : ce qu'elle y gagne, en quelques mots. */
export const premiumGain = (personal: boolean): string =>
  personal ? 'Par quoi remplacer ce qui ne te va pas' : 'Par quoi remplacer ce qui est mal noté'

/** Comparer deux produits : une réponse de Perle, et c'est elle qui la demande. */
export const COMPARE = {
  title: 'Lequel te va le mieux ?',
  text: 'Perle compare les deux listes et te dit lequel choisir, et pourquoi.',
  button: 'Demander à Perle',
}

// ── La page des réponses ─────────────────────────────────────────────────

export const ANSWERS_PAGE = {
  free: {
    title: 'TOUJOURS GRATUIT',
    lines: [
      'Scanner un produit, voir sa note et ses ingrédients',
      "L'alerte sur un ingrédient que tu évites",
      'Ton historique, ta routine, tes favoris',
      "Relire ce que Perle t'a déjà répondu",
    ],
  },
  one: {
    title: '1 RÉPONSE DE PERLE',
    lines: [
      'Vérifier un produit pour toi',
      'Vérifier sa promesse',
      'Comparer deux produits',
      'Poser une question à Perle',
    ],
  },
  premium: {
    title: 'AVEC PREMIUM',
    lines: (rules: OfferRules): string[] => [
      rules.premiumPerDay ? `Jusqu'à ${rules.premiumPerDay} réponses par jour` : 'Beaucoup plus de réponses',
      'Tous les remplaçants, pour tous tes produits',
      'Tes objectifs : ce que ta routine couvre, ce qui manque',
    ],
  },
  /** Un compte d'avant la nouvelle règle : ce qu'il garde, ce qui change (`OFFRE.md`, partie 6). */
  before: (rules: OfferRules): string => {
    const gifts = [
      ...(rules.welcome > 0 ? [`${rules.welcome} réponse${s(rules.welcome)}`] : []),
      ...(rules.replacements > 0 ? [`${rules.replacements} remplaçant${s(rules.replacements)}`] : []),
    ].join(' et ')
    return `Tu étais déjà là : tout ce que tu as analysé reste ouvert, remplaçants compris.${gifts ? ` Et pour découvrir la nouvelle version, tu as ${gifts} en plus, une fois.` : ''}`
  },
}

// ── Le bilan ─────────────────────────────────────────────────────────────

/** Une phrase et le morceau mis en avant. */
export interface Said {
  text: string
  strong: string
}

/** « 3 produits vérifiés : 1 à garder, 2 à remplacer ». `null` : rien de vérifié. */
export function bilanTitle(b: Bilan): Said | null {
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

/** Le même, quand il ne tient pas sur une ligne : « 1 à garder, 2 à remplacer ». */
export function bilanShort(b: Bilan): Said | null {
  const n = b.checked.length
  if (n === 0) return null
  if (b.replace === 0) return { text: `${products(n)} à garder`, strong: 'à garder' }
  if (b.keep === 0) return { text: `${products(n)} à remplacer`, strong: 'à remplacer' }
  const strong = `${b.replace} à remplacer`
  return { text: `${b.keep} à garder, ${strong}`, strong }
}

/** La feuille qui s'ouvre quand il n'y a plus de réponse gratuite. `when` : « lundi ». */
export function bilanSheet(f: { bilan: Bilan; when: string | null }): {
  title: { text: string; strong: string }
  sub: string
  buy: string
  later: string
} {
  const title = bilanTitle(f.bilan)
  const left = title ? (f.bilan.left ?? 0) : 0
  const rest = left > 0 ? `Il t'en reste ${f.bilan.atLeast ? 'au moins ' : ''}${left} à vérifier. ` : ''
  return {
    title: title ?? { text: 'Tu as utilisé tes réponses gratuites', strong: 'réponses gratuites' },
    sub: rest || title || f.when ? `${rest}${nextAnswerLine(f.when)}` : 'Avec Premium, tu continues tout de suite.',
    buy: left > 0 || f.bilan.replace > 0 ? "Finir aujourd'hui" : 'Continuer avec Premium',
    later: f.when ? `Continuer ${f.when}` : 'Plus tard',
  }
}

/** Elle choisit d'attendre : on lui propose de la prévenir, une fois. */
export const REMIND = {
  title: (when: string): string => `Je te préviens ${when} ?`,
  text: 'Une seule notification, quand ta réponse gratuite revient.',
  yes: 'Oui, préviens-moi',
  no: 'Non merci',
  done: (when: string): string => `C'est noté. Je te préviens ${when}.`,
  push: {
    title: 'Ta réponse gratuite est revenue',
    body: (left: number): string => (left > 0 ? `Il te reste ${products(left)} à vérifier. On continue ?` : 'Quel produit on regarde ?'),
  },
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

// ── La suite : un produit après l'autre ──────────────────────────────────

/** « 2e ». */
const nth = (n: number): string => (n === 1 ? '1er' : `${n}e`)

export const PLAN = {
  /** Rien de vérifié. Sans l'accord santé, on parle de leur note, jamais d'elle. */
  start: (b: Bilan, personal: boolean): Said => {
    const strong = personal ? 'Lesquels te vont ?' : 'Lesquels sont bien notés ?'
    if (b.total !== null && b.total > 1) {
      return { text: `Tu utilises ${b.atLeast ? 'plus de ' : ''}${products(b.atLeast ? b.total - 1 : b.total)}. ${strong}`, strong }
    }
    if (!personal) return { text: 'Que vaut vraiment ce que tu utilises ?', strong: 'vraiment' }
    return b.total === 1
      ? { text: 'Ton produit est-il fait pour toi ?', strong: 'fait pour toi' }
      : { text: 'Tes produits sont-ils faits pour toi ?', strong: 'faits pour toi' }
  },
  /** La même question, quand elle ne tient pas sur une ligne. */
  startShort: (b: Bilan, personal: boolean): Said => {
    if (!personal) return { text: 'Que valent tes produits ?', strong: 'valent' }
    if (b.total === 1) return { text: 'Ton produit te va-t-il ?', strong: 'te va-t-il' }
    const mine = b.total !== null && !b.atLeast ? `Tes ${products(b.total)}` : 'Tes produits'
    return { text: `${mine} te vont-ils ?`, strong: 'te vont-ils' }
  },
  /** Rien de vérifié : ce qu'elle va savoir, si elle commence (validé par Brian, 01/01/2027). « par quoi » ne se coupe pas. */
  scanThem: (b: Bilan): string =>
    b.total === 1
      ? `Scanne-le : Perle te dit si tu peux le garder, ou${NB}par${NB}quoi le remplacer.`
      : `Scanne-les : Perle te dit lesquels garder, et${NB}par${NB}quoi remplacer les autres.`,
  /** « 1 produit vérifié sur 5 ». */
  progress: (b: Bilan): Said => ({
    text: progressLine(b) ?? '',
    strong: products(b.checked.length),
  }),
  /** Son souci, avec ses mots : « Perle lit chaque liste pour ta peau mixte et tes boutons. » `null` : pas dit. */
  mind: (f: { mine: string | null; concerns: string | null }): string | null => {
    const { mine, concerns } = f
    if (!mine && !concerns) return null
    const who = mine && concerns ? `${mine}${concerns.includes(' et ') ? ', ' : ' et '}${concerns}` : (mine ?? concerns)
    return `Perle lit chaque liste pour ${who}.`
  },
  first: 'Scanner un produit',
  next: (b: Bilan): string => `Scanner mon ${nth(b.checked.length + 1)} produit`,
  finish: "Finir aujourd'hui",
  /** Les mots de la routine (Brian, 01/01/2027) : on sait ce qui s'ouvre avant de toucher. */
  replace: (b: Bilan): string => ROUTINE_SWAPS.button(b.replace),
  another: 'Scanner avant mon prochain achat',
}

/** Juste après l'achat : la phrase de Stela, puis le geste qui sert tout de suite. */
export const AFTER_PURCHASE = {
  title: { text: 'Tu reprends le pouvoir sur ta beauté.', strong: 'le pouvoir' },
  line: (b: Bilan): string => {
    if (b.checked.length === 0) return 'Scanne un produit : je te dis s\'il te va, et par quoi le remplacer.'
    if (b.total !== null && (b.left ?? 0) > 0) {
      return `Scanne ton ${nth(b.checked.length + 1)} produit${b.atLeast ? '' : ` sur ${b.total}`}. On finit aujourd'hui.`
    }
    return b.replace > 0 ? 'Regardons par quoi remplacer ce qui ne te va pas.' : 'Scanne chaque produit avant de l\'acheter.'
  },
  /** Elle s'est abonnée depuis l'écran « Pour toi » : elle y retourne, ouvert. */
  goals: { line: 'Tes produits sont ouverts. Compare-les, puis choisis.', button: 'Voir mes produits' },
  later: "Aller à l'accueil",
  waiting: 'Ton abonnement arrive sur ton compte…',
}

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
