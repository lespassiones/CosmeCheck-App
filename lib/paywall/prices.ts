/**
 * Prix du paywall, dérivés du MAGASIN et jamais écrits en dur.
 *
 * Pourquoi ce module existe : jusqu'au 20/08/2026, `app/offre/index.tsx`
 * affichait « 7,99 € » et « 49,99 € » en constantes, pendant que Google Play
 * encaissait **9,49 €** et **59,99 €**. Quelqu'un touchait un prix et en voyait
 * un autre dans la feuille de paiement. Un prix affiché est une promesse : il
 * doit venir de la seule source qui encaisse.
 *
 * Conséquence de forme : les deux magasins n'ont pas les mêmes paliers, donc
 * plus jamais de chiffre recopié dans du JSX. Ce module ne connaît que des
 * formes structurelles, pas `react-native-purchases`, pour rester testable en
 * environnement node.
 */

export type PlanId = 'monthly' | 'yearly'

/** Offre d'introduction telle que le magasin la décrit. */
export interface IntroPriceLike {
  /** 0 quand l'offre est un essai gratuit. */
  price: number
  /** `DAY`, `WEEK`, `MONTH`, `YEAR`. */
  periodUnit: string
  periodNumberOfUnits: number
}

/** Sous-ensemble de `PurchasesStoreProduct` dont l'affichage a besoin. */
export interface ProductLike {
  /** Prix numérique dans la devise du magasin. */
  price: number
  /** Prix déjà formaté par le magasin (« 59,99 € »). Fait foi sur l'affichage. */
  priceString: string
  /** Prix mensualisé, formaté par le magasin. Absent sur certains produits. */
  pricePerMonthString?: string | null
  /** Prix mensualisé numérique. Repli si la chaîne manque. */
  pricePerMonth?: number | null
  currencyCode?: string
  /** `null` quand la personne n'y a pas droit, par exemple un ancien abonné. */
  introPrice?: IntroPriceLike | null
}

/** Sous-ensemble de `PurchasesPackage`. */
export interface PackageLike {
  identifier: string
  packageType: string
  product: ProductLike
}

/**
 * Retrouve le package d'un plan.
 *
 * D'abord par `packageType` (`ANNUAL` / `MONTHLY`), la voie fiable : RevenueCat
 * nomme ses packages `$rc_annual` / `$rc_monthly`, mais un catalogue monté à la
 * main peut porter n'importe quel identifiant. Repli par mots dans
 * l'identifiant, et **rien** si aucune correspondance.
 *
 * ⚠️ Pas de repli sur `packages[0]`, contrairement à l'ancien code du paywall :
 * mieux vaut afficher un état neutre et refuser l'achat que débiter quelqu'un
 * pour un plan qu'il n'a pas vu.
 */
export function findPlanPackage<T extends PackageLike>(
  packages: readonly T[],
  plan: PlanId,
): T | null {
  const wantAnnual = plan === 'yearly'
  const type = wantAnnual ? 'ANNUAL' : 'MONTHLY'

  const byType = packages.find((p) => p.packageType === type)
  if (byType) return byType

  const words = wantAnnual ? ['annual', 'year', 'annuel'] : ['month', 'mensuel']
  const byName = packages.find((p) => {
    const id = p.identifier.toLowerCase()
    return words.some((w) => id.includes(w))
  })
  return byName ?? null
}

/**
 * Prix affiché d'un plan. `null` quand le magasin n'a rien répondu : on montre
 * alors un tiret, jamais un chiffre inventé.
 */
export function planPriceLabel(pkg: PackageLike | null | undefined): string | null {
  const s = pkg?.product?.priceString?.trim()
  return s ? s : null
}

/**
 * Prix mensualisé d'un abonnement **annuel** (« ~5,00 €/mois »).
 *
 * Le magasin le fournit déjà formaté la plupart du temps. Sinon on divise par
 * douze et on formate avec `Intl`, qui existe sur Hermes ; en cas d'absence, on
 * rend `null` plutôt qu'une chaîne approximative.
 */
export function annualPerMonthLabel(
  pkg: PackageLike | null | undefined,
  locale = 'fr-FR',
): string | null {
  const product = pkg?.product
  if (!product) return null

  const given = product.pricePerMonthString?.trim()
  if (given) return given

  const value =
    typeof product.pricePerMonth === 'number' && Number.isFinite(product.pricePerMonth)
      ? product.pricePerMonth
      : typeof product.price === 'number' && Number.isFinite(product.price)
        ? product.price / 12
        : null

  if (value === null || value <= 0 || !product.currencyCode) return null

  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: product.currencyCode,
    }).format(value)
  } catch {
    return null
  }
}

/**
 * Réécrit un montant dans le format exact d'un prix du magasin.
 *
 * `priceString` (« 59,99 € », « $59.99 », « CHF 59.00 ») dit où va la devise,
 * quel séparateur décimal on emploie et combien de décimales : on y remplace
 * le nombre, sans rien supposer de la langue de l'appareil. `null` si la
 * chaîne ne contient pas de nombre lisible.
 */
export function formatLikeStorePrice(priceString: string | null | undefined, value: number): string | null {
  const s = priceString?.trim()
  if (!s || !Number.isFinite(value) || value < 0) return null
  const m = s.match(/\d(?:[\d\s.,  ']*\d)?/)
  if (!m) return null
  const num = m[0]
  // Séparateur décimal : la dernière virgule ou le dernier point suivi de 1 à 3
  // chiffres en fin de nombre (« 1.234,56 » → virgule, « 1,234.56 » → point).
  const dec = num.match(/([.,])(\d{1,2})$/)
  const decimals = dec ? dec[2].length : 0
  const sep = dec ? dec[1] : ','
  const factor = 10 ** decimals
  const rounded = Math.round(value * factor) / factor
  const [ent, frac] = rounded.toFixed(decimals).split('.')
  const out = decimals > 0 ? `${ent}${sep}${frac}` : ent
  return s.slice(0, m.index) + out + s.slice((m.index ?? 0) + num.length)
}

/**
 * Prix de l'abonnement **annuel** ramené à la journée (« 0,16 € »), sur le
 * modèle « $0.22 per day » : prix annuel / 365, arrondi à l'unité la plus
 * petite affichée par le magasin (le centime), dans le format du magasin.
 * `null` sans prix exploitable : l'appelant affiche alors le prix annuel.
 */
export function annualPerDayLabel(pkg: PackageLike | null | undefined): string | null {
  const product = pkg?.product
  if (!product || !Number.isFinite(product.price) || product.price <= 0) return null
  const perDay = product.price / 365
  const fromStore = formatLikeStorePrice(product.priceString, perDay)
  if (fromStore) return fromStore
  if (!product.currencyCode) return null
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: product.currencyCode }).format(perDay)
  } catch {
    return null
  }
}

/**
 * Économie de l'annuel face à douze mensuels, en pourcentage entier.
 *
 * `null` si l'un des deux prix manque, si les devises diffèrent (comparer des
 * montants dans deux monnaies ne veut rien dire) ou si l'annuel n'est pas
 * avantageux : dans ce cas le badge ne doit pas s'afficher du tout.
 */
export function savingsPercent(
  monthly: PackageLike | null | undefined,
  yearly: PackageLike | null | undefined,
): number | null {
  const m = monthly?.product
  const y = yearly?.product
  if (!m || !y) return null
  if (!Number.isFinite(m.price) || !Number.isFinite(y.price)) return null
  if (m.price <= 0 || y.price <= 0) return null
  if (m.currencyCode && y.currencyCode && m.currencyCode !== y.currencyCode) return null

  const yearOfMonthly = m.price * 12
  const percent = Math.round((1 - y.price / yearOfMonthly) * 100)
  return percent > 0 ? percent : null
}

/**
 * `INTRO_ELIGIBILITY_STATUS_ELIGIBLE` du SDK RevenueCat (valeur 2), recopiée
 * pour que ce module reste testable sans le module natif.
 */
export const INTRO_ELIGIBLE = 2

/**
 * iOS : ne garde l'essai d'un plan que si le magasin le garantit à CETTE personne.
 *
 * Sur iOS, `introPrice` décrit l'offre CONFIGURÉE dans App Store Connect, pas
 * le droit de la personne à en profiter : un ancien abonné le voit aussi, puis
 * est débité tout de suite. L'éligibilité se lit à part
 * (`checkTrialOrIntroductoryPriceEligibility`). Sur Android, Google Play ne
 * renvoie déjà que les offres auxquelles la personne a droit : ne pas appeler.
 *
 * Tout statut autre qu'« éligible » retire l'essai, y compris « inconnu » et
 * l'absence de réponse : c'est la consigne du SDK (« display the non-intro
 * pricing, to not create a misleading situation »). L'essai reste accordé par
 * Apple au moment du paiement si la personne y a droit ; on ne fait que ne pas
 * le PROMETTRE sans certitude.
 */
export function applyTrialEligibility<T extends PackageLike>(
  plan: T,
  status: number | null | undefined,
): T {
  if (status === INTRO_ELIGIBLE || !plan.product.introPrice) return plan
  return { ...plan, product: { ...plan.product, introPrice: null } }
}

/**
 * Durée de l'essai gratuit, telle que le magasin l'annonce (« 7 jours »).
 *
 * Une semaine s'écrit en jours : pour le même essai, Google annonce « 7 jours »
 * et Apple « 1 semaine ». La même offre se lit pareil sur les deux téléphones.
 *
 * ⚠️ Ne jamais écrire cette durée en dur : `introPrice` vaut `null` quand la
 * personne n'y a **pas droit** (ancien abonné, essai déjà consommé). Promettre
 * un essai à qui ne l'aura pas est un mensonge, et le genre de détail qu'un
 * vérificateur d'Apple teste avec un compte ayant déjà souscrit.
 *
 * `null` s'il n'y a pas d'essai, ou si l'offre d'introduction est payante (une
 * remise de lancement n'est pas un essai).
 */
export function trialLabel(pkg: PackageLike | null | undefined): string | null {
  const intro = pkg?.product?.introPrice
  if (!intro || intro.price !== 0) return null

  const n = intro.periodNumberOfUnits
  if (!Number.isFinite(n) || n <= 0) return null

  const days = trialDays(pkg)
  if (days !== null) return `${days} ${days > 1 ? 'jours' : 'jour'}`

  const unite = {
    MONTH: 'mois',
    YEAR: n > 1 ? 'ans' : 'an',
  }[intro.periodUnit?.toUpperCase() ?? '']

  return unite ? `${n} ${unite}` : null
}

/**
 * Ligne sous le bouton : « Puis 59,99 €/an. »
 *
 * `null` quand le prix est inconnu, pour que l'appelant n'affiche rien plutôt
 * qu'une phrase tronquée.
 */
export function renewLine(plan: PlanId, pkg: PackageLike | null | undefined): string | null {
  const price = planPriceLabel(pkg)
  if (!price) return null
  return plan === 'yearly' ? `Puis ${price}/an.` : `Puis ${price}/mois.`
}

/**
 * Mention légale de l'abonnement, exigée **dans l'app** et pas seulement dans la
 * fiche du magasin.
 *
 * La règle 3.1.2 d'Apple demande que soient lisibles avant l'achat : le **nom**
 * de l'abonnement, sa **durée**, son **prix**, et un lien fonctionnel vers les
 * conditions d'utilisation et vers la politique de confidentialité. Les deux
 * liens vivent dans le JSX ; cette fonction produit les trois premiers, plus la
 * phrase de renouvellement. Avec un essai, elle dit aussi sa durée, le moment du
 * premier prélèvement et comment ne rien payer.
 *
 * ⚠️ Le nom du magasin est passé par l'appelant, jamais écrit ici : une app iOS
 * qui parle de Google Play se fait remarquer, et l'inverse aussi.
 */
export function legalDisclosure(
  plan: PlanId,
  pkg: PackageLike | null | undefined,
  store: string,
): string {
  const duree = plan === 'yearly' ? 'abonnement annuel' : 'abonnement mensuel'
  const price = planPriceLabel(pkg)
  const tarif = price ? ` à ${price}` : ''
  const essai = trialLabel(pkg)
  const prelevement = essai
    ? `L'essai gratuit dure ${essai}. Le paiement est prélevé sur ton compte ${store} à la fin de ` +
      "l'essai, sauf si tu annules au moins 24 h avant. "
    : `Le paiement est prélevé sur ton compte ${store} à la confirmation de l'achat. `

  return (
    `Cosme Check Premium, ${duree}${tarif}. ${prelevement}` +
    'Renouvellement automatique au même tarif sauf annulation ' +
    'au moins 24 h avant la fin de la période en cours. Gérable et résiliable à tout moment ' +
    `dans les réglages de ton compte ${store}.`
  )
}

/**
 * Durée de l'essai gratuit en jours (`null` sans essai). Sert à la date du
 * premier paiement et au rappel de fin d'essai.
 */
export function trialDays(pkg: PackageLike | null | undefined): number | null {
  const intro = pkg?.product?.introPrice
  if (!intro || intro.price !== 0) return null
  const n = intro.periodNumberOfUnits
  if (!Number.isFinite(n) || n <= 0) return null
  switch (intro.periodUnit?.toUpperCase()) {
    case 'DAY':
      return n
    case 'WEEK':
      return n * 7
    default:
      return null
  }
}

const MOIS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
]

/** « 27 décembre », « 1er janvier » (heure de l'appareil). */
export function dayLabel(d: Date): string {
  const n = d.getDate()
  return `${n === 1 ? '1er' : n} ${MOIS[d.getMonth()]}`
}

/** Tout ce que le paywall dit de l'essai du plan, ou `null` s'il n'y en a pas. */
export interface TrialOffer {
  /** Durée lue dans le magasin : « 7 jours ». */
  duration: string
  /** « 7 jours gratuits », « 1 mois gratuit ». */
  free: string
  /** « Commencer mes 7 jours gratuits ». */
  cta: string
  /** « 7 jours gratuits, puis 29,99 € par an ». */
  then: string
  /** Montant prélevé à la fin de l'essai, tel que le magasin l'écrit. */
  price: string
  /** Jour du premier paiement (« 27 décembre »), `null` si la durée n'est pas en jours. */
  firstPayment: string | null
  /** Jour du rappel, la veille du dernier jour utile pour annuler. `null` si trop court. */
  reminder: string | null
  days: number | null
}

const JOUR_MS = 24 * 60 * 60 * 1000

/**
 * Offre d'essai à afficher. `null` si le magasin n'accorde pas d'essai à cette
 * personne, ou si le prix qui suit l'essai est inconnu : on n'annonce jamais
 * « gratuit » sans dire ce qui sera prélevé ensuite (Apple 3.1.2).
 */
export function trialOffer(
  plan: PlanId,
  pkg: PackageLike | null | undefined,
  now: number = Date.now(),
): TrialOffer | null {
  const duration = trialLabel(pkg)
  const price = planPriceLabel(pkg)
  if (!duration || !price) return null
  const one = duration.startsWith('1 ')
  const free = `${duration} ${one ? 'gratuit' : 'gratuits'}`
  const poss = one ? 'mon' : 'mes'
  const days = trialDays(pkg)
  const reminderDays = days === null ? null : trialReminderDays(days)
  return {
    duration,
    free,
    cta: `Commencer ${poss} ${one ? free.slice(2) : free}`,
    then: `${free}, puis ${price} par ${plan === 'yearly' ? 'an' : 'mois'}`,
    price,
    firstPayment: days === null ? null : dayLabel(new Date(now + days * JOUR_MS)),
    reminder: reminderDays === null ? null : dayLabel(new Date(now + reminderDays * JOUR_MS)),
    days,
  }
}

/**
 * Combien de jours après l'achat envoyer le rappel : DEUX jours avant la fin, pas
 * la veille. Apple prélève si l'annulation arrive à moins de 24 h de la fin :
 * un rappel la veille préviendrait trop tard. `null` pour un essai trop court.
 */
export function trialReminderDays(days: number): number | null {
  if (!Number.isFinite(days) || days < 3) return null
  return days - 2
}
