/**
 * Mesure de CosmeCheck : tout ce que l'appli a le droit d'envoyer, et rien d'autre.
 *
 * Aucun import : se teste en node, et l'outil de contrôle du chantier du
 * 31/12/2026 (`verifier.mjs`) lit le même fichier.
 *
 * LISTE BLANCHE : un évènement, une propriété ou une valeur absents d'ici ne
 * partent pas. Un type de peau, un souci, un ingrédient évité, une promesse
 * choisie, un produit (nom, code, marque, rayon), un score « pour elle », un
 * prénom ou une question ne peuvent donc pas sortir, même par erreur.
 *
 * Ajouter une valeur ici, c'est aussi écrire à quelle question elle répond.
 */

/**
 * Version de l'offre, ajoutée par `phCapture` à CHAQUE évènement. Absente = avant
 * le 31/12/2026. Une mise à jour à distance ne change pas le numéro de l'appli :
 * c'est donc la seule façon sûre de comparer avant et après. Pas par `register` :
 * ce qu'il pose manque parfois au démarrage (32 ouvertures sur 174 en décembre).
 */
export const OFFER = 2

/** D'où vient l'offre : ce que la personne voulait faire juste avant. */
export const PAYWALL_SOURCES = [
  'onboarding', // parcours
  'replacement', // voir par quoi remplacer un produit
  'credits', // plus de réponse gratuite, le bilan
  'history', // « Lesquels sont faits pour toi ? »
  'compat', // carte « pour toi » fermée d'une fiche
  'routine', // remplacer dans la routine
  'goals', // objectifs de la routine
  'goal_products', // les produits trouvés pour ses objectifs
  'coach', // question à Perle
  'promise', // promesse en détail
  'compare', // comparaison
  'return', // retour après 7 jours, s'ouvre tout seul
  'pill', // pastille des réponses
  'profile', // profil
] as const
export type PaywallSource = (typeof PAYWALL_SOURCES)[number]

/** Un verrou est un morceau fermé affiché dans un écran. Mêmes noms que la source qu'il ouvre. */
export const LOCKS = ['replacement', 'history', 'compat', 'routine', 'goals', 'goal_products', 'coach', 'promise', 'compare'] as const
export type Lock = (typeof LOCKS)[number]

/** Tous les écrans du parcours, anciens compris : ils peuvent revenir en une ligne. */
const STEPS = [
  'hook1', 'name', 'pain', 'scan', 'promise', 'verdict', 'consent', 'skinTest', 'bodySkin', 'hair', 'concerns', 'tried',
  'restrictions', 'volume', 'abandoned', 'price', 'montage', 'compat', 'alternative', 'paywall',
  'hook2', 'motivation', 'skinReveal', 'since', 'truth', 'goals', 'projection', 'plan', 'notifications', 'goalsCoverage', 'commit',
] as const

/** Écrans de l'appli : le MODÈLE de la route, jamais un identifiant (voir `screenName`). */
const SCREENS = [
  'home', 'history', 'profil', 'routine', 'scan',
  'advisor', 'advisor/recommendations', 'alternatives/[ean]', 'analyse/[id]', 'analyse/ingredients/[id]', 'compare',
  'ingredient', 'ingredient/[slug]', 'objectifs', 'offre', 'premium', 'promesses/[id]', 'promesses/nouvelle', 'quiz/[id]',
  'remplacements', 'profile', 'profile/beauty', 'profile/credits', 'profile/objectives', 'profile/restrictions',
  'routine/exposition', 'routine/favoris', 'routine/item/[id]', 'routine/produits',
  'legal/about', 'legal/cgu', 'legal/mentions', 'legal/privacy',
  'welcome', 'sign-in', 'sign-up', 'forgot-password', 'reset-password', 'onboarding', 'not-found',
] as const

const NOTIFICATIONS = ['home', 'routine', 'history', 'scan', 'advisor', 'offer', 'product', 'ingredient', 'quiz', 'other'] as const
/** De quel message vient l'ouverture : la clé du serveur (`notification_scenarios.key`), jamais le texte. */
const MESSAGES = [
  'reactivation_90d', 'reactivation_60d', 'reactivation_30d', 'winback_14d', 'winback_7d', 'routine_weak_product',
  'onboarding_no_scan', 'first_scan_next_step', 'bad_score_alternatives', 'promesse_discovery', 'routine_empty', 'routine_thin',
  'advisor_discovery', 'goals_progress', 'power_user_upsell', 'quiz_du_jour', 'ingredient_du_jour', 'bad_score_24h',
  'credits_unused', 'seasonal_spf', 'routine_soir', 'phone', 'other',
] as const
const OUTCOMES = ['cancelled', 'pending', 'already_owned', 'network', 'store', 'not_allowed', 'no_product', 'identity', 'unknown'] as const
const WHERE = ['onboarding', 'app'] as const
/** Où sont les alternatives : haut de fiche (il ne lui va pas), bas de fiche (il est bon), parcours, ou l'écran « Tes remplacements » (`swaps`). */
const PLACES = ['top', 'bottom', 'onboarding', 'swaps'] as const
/** Pourquoi elles sont là : sous 70, à 70 ou plus, ou rien de vérifié. Jamais le score. */
const CASES = ['below', 'above', 'unchecked'] as const
/** Même rayon et marque connue, marque d'ici, plus loin dans le rayon, autre format, rayon voisin, plus simple. */
const VIAS = ['known', 'local', 'near', 'format', 'next', 'simpler'] as const
const LAST_WORDS = ['treatment', 'what', 'perfume', 'best', 'good', 'tool', 'seek'] as const
const PLANS = ['monthly', 'yearly'] as const
const PAY = { plan: PLANS, guest: 'bool', trial: 'bool', source: PAYWALL_SOURCES } as const

/**
 * `bool` : oui, non ou « pas encore su » (null). `count` : un petit nombre.
 * `technical` : code d'erreur, pays du magasin, version. Une liste : ces mots-là
 * et aucun autre.
 */
type Rule = readonly string[] | 'bool' | 'count' | 'technical'

export const EVENTS = {
  // Le parcours
  onboarding_step_viewed: { step: STEPS, index: 'count', mode: ['guest', 'member'] },
  /** Réponse à la fenêtre du téléphone, une fois. */
  camera_permission: { granted: 'bool', where: WHERE },
  /** Comment elle a donné son premier produit, ou si elle a passé. */
  onboarding_product_chosen: { how: ['camera', 'name', 'popular', 'skip'] },
  /**
   * `level` : `PromiseAnswer.level`, « aucune » si la question n'a pas été posée.
   * `gem` : `gemForMeasure(gem.kind)`, jamais la sorte (elle décrirait le produit).
   * `guess` : la réponse cochée d'avance a été gardée, changée, ou il n'y en avait pas.
   */
  verdict_shown: { level: ['oui', 'moyen', 'rien', 'aucune'], gem: ['forte', 'simple', 'aucune'], guess: ['kept', 'changed', 'none'] },
  /** « Comment je le sais ? » ouvert. */
  how_opened: { where: WHERE },
  /** Réponse à l'accord santé, au moment où elle touche le bouton. */
  consent_answered: { granted: 'bool', where: WHERE },
  /**
   * `count` : vrais remplaçants trouvés. `free` : celui qui est offert est montré en entier.
   * `via` : par quelle marche la première est arrivée. `last` : rien trouvé (`count` 0), et la raison dite.
   * `place` et `case` : la question est « le haut ou le bas de la fiche, lequel donne envie ? ».
   */
  alternative_shown: { count: 'count', free: 'bool', where: WHERE, place: PLACES, case: CASES, via: VIAS, last: LAST_WORDS },
  /** « C'est quoi ? » : elle a répondu. `other` : sous « Autre ». Jamais quoi. */
  product_kind_said: { other: 'bool' },

  // Les verrous
  /** Un verrou est à l'écran. Une fois par ouverture d'écran. `place` et `case` : les remplaçants d'une fiche. */
  lock_viewed: { source: LOCKS, place: PLACES, case: CASES },
  /** `title` : le numéro du titre, de 1 à 5, sur un produit pas encore vérifié. La question : lequel donne envie ? */
  lock_tapped: { source: LOCKS, place: PLACES, case: CASES, title: 'count' },
  /** Plus de réponse gratuite : son bilan s'affiche. */
  credits_exhausted_viewed: {},
  credits_exhausted_choice: { choice: ['premium', 'monday', 'close'] },

  /**
   * Elle lance une vérification, d'un toucher : « Voir mon score » sur l'accueil, ou le bouton
   * de la fiche. La question : enlever un toucher en fait-il lancer plus ? Celles qui partent
   * toutes seules (Premium, produit du parcours) n'y sont pas, ni « Réessayer ».
   */
  check_started: { from: ['home', 'sheet'] },

  // L'offre et l'achat
  paywall_viewed: { source: PAYWALL_SOURCES, trial: 'bool' },
  paywall_dismissed: { source: PAYWALL_SOURCES },
  paywall_prices_unavailable: { guest: 'bool', storefront: 'technical' },
  paywall_plan_selected: { plan: PLANS },
  paywall_signin_tapped: {},
  paywall_restored: { found: 'bool' },
  checkout_blocked: { reason: ['prices_unavailable', 'no_plan'], plan: PLANS, source: PAYWALL_SOURCES },
  checkout_started: { ...PAY, retry: 'bool' },
  checkout_cancelled: { ...PAY },
  checkout_failed: { ...PAY, outcome: OUTCOMES, code: 'technical', name: 'technical', native: 'technical', storefront: 'technical' },
  checkout_retry_choice: { choice: ['retry', 'payment_method', 'close'], outcome: OUTCOMES },
  /** Un essai commencé ou un achat, pas encore de l'argent : l'argent se lit chez RevenueCat. */
  purchase_completed: { ...PAY },
  purchase_linked: {},

  // L'appli et les retours
  screen_viewed: { screen: SCREENS },
  /** La carte du haut de l'accueil. */
  home_plan_tapped: { action: ['verify', 'replace', 'scan', 'goals', 'ask'] },
  /** Une pépite du jour touchée : sa place dans le carrousel, 1 pour la première. La question : glisse-t-on jusqu'au bout ? */
  nugget_tapped: { position: 'count' },
  scan_completed: { source: ['barcode', 'ocr', 'search', 'manual', 'link'] },
  scan_not_found: { where: WHERE },
  /**
   * Un code-barres vient d'être confirmé par une deuxième lecture identique.
   * `reads` : lectures qu'il a fallu ; `contradictions` : lectures fausses
   * arrêtées en route ; `helped` : « Approche un peu » a été affiché. Jamais le
   * code. La question : la double lecture arrête-t-elle des codes faux, sans
   * faire attendre ?
   */
  scan_code_confirmed: { reads: 'count', contradictions: 'count', helped: 'bool', where: WHERE },
  history_scan_opened: {},
  routine_item_added: {},
  /** L'écran « Tes remplacements » s'ouvre. La question : d'où vient-on, l'accueil ou la routine ? */
  swaps_opened: { from: ['home', 'sheet', 'purchase', 'routine', 'other'] },
  /** Le remplaçant prend la place de l'ancien dans la routine. `undone` : elle a annulé. */
  routine_item_replaced: { undone: 'bool' },
  notification_permission: { granted: 'bool', where: ['onboarding', 'credits', 'app'] },
  /** `kind` : `notificationKind(url)`, jamais l'adresse (elle porte un identifiant). */
  notification_opened: { kind: NOTIFICATIONS, message: MESSAGES },

  // Les produits trouvés pour ses objectifs
  /** La carte de l'accueil, vue. La question : un vrai nombre donne-t-il plus envie que « que veux-tu ? » ? */
  goal_card_viewed: { state: ['choose', 'found', 'covered'], count: 'count' },
  goal_card_tapped: { state: ['choose', 'found', 'covered'] },
  /** L'écran, une fois qu'il a quelque chose à montrer. La question : d'où viennent celles qui s'abonnent ? */
  goal_screen_opened: { from: ['home', 'routine', 'other'], state: ['choose', 'found', 'empty'], count: 'count' },
  /** Elle a choisi ou changé ses objectifs sur place. `first` : elle n'en avait pas donné. Jamais lesquels. */
  goals_saved: { first: 'bool' },
  goal_product_opened: { block: ['start', 'compare', 'flagged'] },
  /** Ajouté à sa routine depuis l'écran. `routine_item_added` part aussi : ici, on sait d'où. */
  goal_product_added: {},

  // Le compte
  signup: {},
  data_consent_granted: { version: 'technical', flow: ['perle'] },
  data_consent_withdrawn: { version: 'technical' },
  onboarding_completed: { flow: ['perle'], consent: 'bool', scanned: 'bool' },
} as const satisfies Record<string, Record<string, Rule>>

/** N'ont de sens que pour les remplaçants d'une fiche : leur absence ailleurs n'est pas un oubli. */
const MAY_MISS: readonly string[] = ['place', 'case', 'title', 'via', 'last']

export type EventName = keyof typeof EVENTS
type ValueOf<R> = R extends readonly (infer V)[] ? V : R extends 'bool' ? boolean | null : R extends 'count' ? number : string | null
export type EventProps<E extends EventName> = { -readonly [K in keyof (typeof EVENTS)[E]]: ValueOf<(typeof EVENTS)[E][K]> }

/** Remplace une valeur interdite : on voit qu'il en manque une, sans jamais lire laquelle. */
export const REFUSED = '?'

function cleanValue(rule: Rule, value: unknown): string | number | boolean | null {
  if (value === null) return null
  if (rule === 'bool') return typeof value === 'boolean' ? value : REFUSED
  if (rule === 'count') return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? Math.min(value, 99) : REFUSED
  if (rule === 'technical') {
    const ok = (typeof value === 'string' || typeof value === 'number') && /^[\w .:,;()/+-]{0,120}$/.test(String(value))
    return ok ? value : REFUSED
  }
  return typeof value === 'string' && rule.includes(value) ? value : REFUSED
}

export interface CleanEvent {
  properties: Record<string, string | number | boolean | null>
  /** À corriger dans le code : « inconnue : x », « valeur : x », « manque : x ». Jamais la valeur elle-même. */
  problems: string[]
}

/** Ce qui a le droit de partir. `null` : cet évènement n'existe pas, rien ne part. */
export function cleanEvent(event: string, properties: Record<string, unknown> = {}): CleanEvent | null {
  if (!Object.prototype.hasOwnProperty.call(EVENTS, event)) return null
  const rules = EVENTS[event as EventName] as Record<string, Rule>
  const clean: CleanEvent = { properties: {}, problems: [] }
  for (const key of Object.keys(properties)) {
    if (properties[key] === undefined) continue
    if (!Object.prototype.hasOwnProperty.call(rules, key)) {
      clean.problems.push(`inconnue : ${key}`)
      continue
    }
    const value = cleanValue(rules[key], properties[key])
    if (value === REFUSED) clean.problems.push(`valeur : ${key}`)
    clean.properties[key] = value
  }
  for (const key of Object.keys(rules)) {
    if (properties[key] === undefined && !MAY_MISS.includes(key)) clean.problems.push(`manque : ${key}`)
  }
  return clean
}

/**
 * Nom d'écran à partir de `useSegments()` d'expo-router, qui rend le MODÈLE
 * (`analyse/[id]`). Ne jamais passer `usePathname()` : il porte l'identifiant,
 * donc le produit de la personne.
 */
export function screenName(segments: readonly string[]): string {
  if (segments[0] === '(onboarding)' || segments[0] === '(preonboarding)') return 'onboarding'
  const path = segments.filter((s) => s && s !== 'index' && !/^\(.*\)$/.test(s)).join('/')
  if (path === '+not-found') return 'not-found'
  return path || 'home'
}

/** Sorte de notification touchée, à partir de `data.url`. L'identifiant reste dehors. */
export function notificationKind(url: string | null | undefined): (typeof NOTIFICATIONS)[number] {
  const path = (url ?? '').split('?')[0].replace('/(tabs)', '')
  if (url && (path === '' || path === '/')) return 'home'
  const first = path.split('/')[1] ?? ''
  const kinds: Record<string, (typeof NOTIFICATIONS)[number]> = {
    routine: 'routine', history: 'history', scan: 'scan', advisor: 'advisor', offre: 'offer', analyse: 'product', ingredient: 'ingredient', quiz: 'quiz',
  }
  return Object.prototype.hasOwnProperty.call(kinds, first) ? kinds[first] : 'other'
}

/** Le message touché, à partir de `data.scenario`. `phone` : un rappel posé par le téléphone, sans passer par le serveur. */
export function notificationMessage(data: unknown): (typeof MESSAGES)[number] {
  const key = typeof data === 'object' && data !== null ? (data as Record<string, unknown>).scenario : undefined
  if (key === undefined) return 'phone'
  return (MESSAGES as readonly unknown[]).includes(key) ? (key as (typeof MESSAGES)[number]) : 'other'
}

/** La pépite est-elle forte ? La sorte exacte ne part jamais (« interdit » décrirait le produit, donc la personne). */
export function gemForMeasure(kind: string | null | undefined): 'forte' | 'simple' | 'aucune' {
  if (!kind) return 'aucune'
  return kind === 'court' || kind === 'premiers' ? 'simple' : 'forte'
}
