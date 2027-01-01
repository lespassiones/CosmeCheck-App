/**
 * Qualification renforcée du parcours (12/12/2026), en données pures.
 *
 * Demande de Brian : appuyer davantage sur la douleur et la relier à la
 * solution. Nouveaux écrans et réutilisations :
 *   - A : les situations vécues deviennent un choix multiple (`PAIN_KEYS`), et
 *     chacune revient au paywall sous forme de ce qui change (`PAIN_FIXES`) ;
 *   - B : prix moyen d'un soin (`PRICE_OPTIONS`), d'où les euros perdus cette
 *     année en produits arrêtés (`wastedEuros`), repris au plan et au paywall ;
 *   - C : depuis quand dure le souci (`SINCE_OPTIONS`) et ce qui a déjà été
 *     essayé (`TRIED_OPTIONS`), sur un seul écran depuis le 31/12/2026 ; les
 *     deux reviennent dans la phrase la plus forte de l'offre (`storyLine`) ;
 *   - E : l'engagement à garder appuyé, juste avant l'offre (`COMMIT_*`) ;
 *   - G : sur ce même écran, ce que signer n'est pas : un achat (`commitNotice`).
 *
 * Règle tenue partout : chaque chiffre vient des réponses de la personne,
 * jamais d'une statistique inventée. Tutoiement, aucun accord de genre, aucun
 * tiret cadratin. Testé dans `lib/__tests__/onboardingQualify.test.ts`.
 */

import type { AbandonedKey } from '@/lib/onboarding/content'

// ── A : situations vécues ────────────────────────────────────────────────
export type PainKey = 'pique' | 'serum' | 'naturel' | 'etiquette' | 'boutons'

/** Ordre et clés des cartes `PAIN_CARDS` (content.ts), même index. */
export const PAIN_KEYS: readonly PainKey[] = ['pique', 'serum', 'naturel', 'etiquette', 'boutons']

/** Ce que CosmeCheck change, pour chaque situation cochée (paywall). */
export const PAIN_FIXES: Record<PainKey, string> = {
  pique: 'Plus de crème qui pique : je repère ce qui irrite ta peau',
  serum: 'Plus de sérum à 40 € pour rien : tu sais avant de payer',
  naturel: 'Le « naturel » vérifié, pas supposé',
  etiquette: 'Chaque étiquette lue pour toi en 2 secondes',
  boutons: 'Les ingrédients qui peuvent relancer tes boutons, signalés',
}

/** Question de l'écran des situations vécues. */
export function painQuestion(firstName: string): string {
  return `Sois honnête${firstName ? `, ${firstName}` : ''}. Coche tout ce qui t'est déjà arrivé.`
}

/** Lien du pied d'écran : aucune situation vécue (`painAck: false`). */
export const PAIN_NONE_LABEL = 'Aucune de ces situations'

/**
 * Réaction de Perle au nombre de situations cochées : on reconnaît la douleur,
 * on déculpabilise, puis on promet la sortie. Le « sur 5 » vient des cartes.
 */
export function painReaction(count: number): string {
  const total = PAIN_KEYS.length
  if (count <= 0) return 'Tant mieux ! Je vérifierai quand même chaque produit, pour que ça dure.'
  if (count === 1) return "Une fois, c'est déjà une de trop. La prochaine fois, tu le verras venir."
  if (count >= 4) return `${count} sur ${total}. Ce n'est pas ta faute : on ne t'a jamais appris à lire une étiquette. Moi, je sais.`
  return `${count} sur ${total}. Rassure-toi, ça arrive à presque tout le monde. Et ça s'évite.`
}

// ── B : prix d'un soin, euros perdus ─────────────────────────────────────
export const PRICE_OPTIONS: { value: number; label: string }[] = [
  { value: 8, label: 'Moins de 10 €' },
  { value: 15, label: '10 à 20 €' },
  { value: 30, label: '20 à 40 €' },
  { value: 50, label: 'Plus de 40 €' },
]

/** Produits arrêtés cette année, repris de la réponse « cobaye » (mêmes chiffres que Perle). */
export const ABANDONED_COUNT: Record<AbandonedKey, number> = { aucun: 0, un_deux: 2, trois_cinq: 4, plus_cinq: 5 }

/** Euros perdus cette année en produits arrêtés : leurs deux réponses, multipliées. */
export function wastedEuros(abandoned: AbandonedKey | null | undefined, pricePerProduct: number | null | undefined): number | null {
  if (!abandoned || !pricePerProduct || pricePerProduct <= 0) return null
  const n = ABANDONED_COUNT[abandoned]
  if (!n) return null
  return Math.round(n * pricePerProduct)
}

export function priceReaction(euros: number | null): string | null {
  if (euros === null) return null
  return `Ça fait environ ${euros} € partis au fond d'un tiroir cette année. La prochaine fois, tu le sauras avant de payer.`
}

export const PRICE_QUESTION = 'Et un soin, tu le paies combien en moyenne ?'
/** Ce que Perle dit une fois le total tombé. */
export const PRICE_PROMISE = 'La prochaine fois, tu le sauras avant de payer.'
export const WASTE_TICKET_TITLE = "TON TICKET DE L'ANNÉE"
/** Tampon posé sur le total du ticket. */
export const WASTE_STAMP = 'PERDUS'

/** Le ticket de l'écran du prix : ses deux réponses, multipliées, rien d'autre. */
export interface WasteReceipt {
  /** « 4 produits arrêtés », « Plus de 5 produits arrêtés » (mêmes chiffres que Perle à l'écran cobaye). */
  products: string
  /** « × 30 € » : le prix moyen choisi. */
  unit: string
  unitPrice: number
  /** Toujours une estimation : le prix est le milieu d'une fourchette, jamais un minimum garanti. */
  prefix: 'Environ'
  euros: number
  caption: string
}

/** Espace insécable avant « € » : le montant ne se coupe jamais en fin de ligne. */
export const euroLabel = (n: number): string => `${n} €`

export function wasteReceipt(
  abandoned: AbandonedKey | null | undefined,
  pricePerProduct: number | null | undefined,
): WasteReceipt | null {
  const euros = wastedEuros(abandoned, pricePerProduct)
  if (euros === null || !abandoned || !pricePerProduct) return null
  return {
    products: `${abandoned === 'plus_cinq' ? 'Plus de ' : ''}${ABANDONED_COUNT[abandoned]} produits arrêtés`,
    unit: `× ${euroLabel(pricePerProduct)}`,
    unitPrice: pricePerProduct,
    prefix: 'Environ',
    euros,
    caption: "partis au fond d'un tiroir cette année",
  }
}

// ── C : depuis quand, et ce qui a été essayé ─────────────────────────────
export type SinceKey = 'semaines' | 'mois' | 'an' | 'toujours'

/**
 * Ordre = frise du temps, du plus court au plus long. `since` : la réponse une
 * fois repliée, et reprise dans l'offre. Plus de réaction ici (31/12/2026) : les
 * anciennes laissaient croire qu'un de ses produits était la cause.
 */
export const SINCE_OPTIONS: { key: SinceKey; label: string; since: string }[] = [
  { key: 'semaines', label: 'Quelques semaines', since: 'depuis quelques semaines' },
  { key: 'mois', label: 'Quelques mois', since: 'depuis quelques mois' },
  { key: 'an', label: "Plus d'un an", since: "depuis plus d'un an" },
  { key: 'toujours', label: 'Depuis toujours, ou presque', since: 'depuis toujours, ou presque' },
]

/**
 * Question « depuis quand », avec SES soucis (forme `mine` de CONCERN_OPTIONS,
 * « tes boutons ») : « Tes boutons, ça dure depuis quand, Léa ? ».
 */
export function sinceQuestion(mines: readonly string[], firstName = ''): string {
  const who = firstName ? `, ${firstName}` : ''
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
  if (mines.length === 0) return `Ce souci, il dure depuis quand${who} ?`
  if (mines.length === 1) return `${cap(mines[0])}, ça dure depuis quand${who} ?`
  if (mines.length === 2) return `${cap(mines[0])} et ${mines[1]}, ça dure depuis quand${who} ?`
  return `${cap(mines[0])}, ${mines[1]} et le reste, ça dure depuis quand${who} ?`
}

export type TriedKey = 'pharmacie' | 'dermato' | 'avis' | 'reseaux' | 'cher' | 'rien'

/** Libellés courts : ils tiennent dans une tuile à deux colonnes. */
export const TRIED_OPTIONS: { key: TriedKey; label: string }[] = [
  { key: 'pharmacie', label: 'Les conseils en pharmacie' },
  { key: 'dermato', label: 'Un ou une dermato' },
  { key: 'avis', label: 'Les avis en ligne' },
  { key: 'reseaux', label: 'Les vidéos TikTok, Insta' },
  { key: 'cher', label: 'Des produits plus chers' },
  { key: 'rien', label: 'Rien encore' },
]

export const TRIED_QUESTION = 'Et tu as déjà essayé quoi ? Coche tout.'

export function triedReaction(tried: readonly TriedKey[]): string | null {
  if (tried.length === 0) return null
  if (tried.includes('rien')) return "Parfait, on commence par le plus simple : lire ce qu'il y a vraiment dedans."
  if (tried.length === 1) return "Il te reste la piste la plus simple : lire ce qu'il y a vraiment dedans."
  return `${tried.length} pistes essayées. Il en reste une : lire ce qu'il y a vraiment dedans.`
}

/** « la pharmacie, les avis en ligne et des produits plus chers » : ses réponses, dites à la suite. */
const TRIED_SAID: Record<Exclude<TriedKey, 'rien' | 'dermato'>, string> = {
  pharmacie: 'la pharmacie',
  avis: 'les avis en ligne',
  reseaux: 'les vidéos',
  cher: 'des produits plus chers',
}

const listFr = (items: readonly string[]): string =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`

/**
 * La phrase forte de l'offre, faite de SES réponses : « Tes boutons, depuis plus
 * d'un an. Tu as essayé la pharmacie, les avis en ligne et des produits plus
 * chers. Il te reste une piste : savoir ce que tu mets sur ta peau. »
 *
 *   - « dermato » cochée : jamais l'appli contre un médecin ;
 *   - « Rien encore » : on commence par le plus simple ;
 *   - une réponse pas donnée : la phrase saute. Aucune cause n'est annoncée.
 */
export function storyLine(p: { mine: string | null; since: SinceKey | null | undefined; tried: readonly TriedKey[] }): string | null {
  const since = SINCE_OPTIONS.find((o) => o.key === p.since)?.since
  if (!p.mine || !since || p.tried.length === 0) return null
  const start = `${p.mine.charAt(0).toUpperCase()}${p.mine.slice(1)}, ${since}.`
  if (p.tried.includes('dermato')) return `${start} En plus de ton suivi, une piste simple : savoir ce que tu mets sur ta peau.`
  if (p.tried.includes('rien')) return `${start} On commence par le plus simple : savoir ce que tu mets sur ta peau.`
  const said = p.tried
    .filter((k): k is keyof typeof TRIED_SAID => k in TRIED_SAID)
    .map((k) => TRIED_SAID[k])
  return `${start} Tu as essayé ${listFr(said)}. Il te reste une piste : savoir ce que tu mets sur ta peau.`
}

// ── E et G : l'engagement, et ce qu'il n'est pas ─────────────────────────
export const COMMIT_TITLE = "Je ne veux plus acheter à l'aveugle."
export const COMMIT_HOLD_MS = 1200

/** Ce à quoi la personne s'engage, repris de SES réponses (3 lignes au plus). */
export function commitLines(p: { pains: readonly PainKey[]; wasted: number | null; concerns: number }): string[] {
  const lines: string[] = []
  if (p.wasted) lines.push(`Ne plus jeter ${p.wasted} € de produits par an`)
  else if (p.pains.includes('serum')) lines.push('Ne plus payer pour des produits qui ne font rien')
  if (p.concerns > 0) lines.push(p.concerns === 1 ? 'Trouver ce qui déclenche mon souci' : `Trouver ce qui déclenche mes ${p.concerns} soucis`)
  if (p.pains.includes('pique')) lines.push('Ne plus mettre sur ma peau ce qui la fait réagir')
  lines.push('Vérifier chaque produit avant de le mettre sur ma peau')
  return lines.slice(0, 3)
}

/**
 * Sous le contrat, pour un invité (G) : signer n'est pas acheter, et l'appli
 * s'utilise en gratuit. Le nombre de crédits est LU (`credit_tiers`) ; quand il
 * manque, la phrase s'en passe. Jusqu'au 31/12/2026, cet écran annonçait un
 * abonnement obligatoire.
 */
export function commitNotice(free: { amount: number; per: string } | null): { lead: string; rest: string } {
  const lead = "C'est une promesse, pas un achat."
  const known = free !== null && free.amount > 0 && free.per !== ''
  return {
    lead,
    rest: known
      ? `CosmeCheck marche aussi en gratuit, avec ${free.amount} crédit${free.amount > 1 ? 's' : ''} ${free.per}.`
      : 'CosmeCheck marche aussi en gratuit.',
  }
}

// ── F : récapitulatif du paywall ─────────────────────────────────────────
export interface PaywallRecap {
  product: { brand: string | null; name: string; score: number | null; label: string | null; watch: number } | null
  wasted: number | null
  fixes: string[]
}

/** Lit la trace du parcours (`preferences.onboarding`) écrite à l'inscription. */
export function readPaywallRecap(onboarding: unknown): PaywallRecap | null {
  if (!onboarding || typeof onboarding !== 'object') return null
  const o = onboarding as Record<string, unknown>
  const pains = Array.isArray(o.pains) ? (o.pains as unknown[]).filter((k): k is PainKey => PAIN_KEYS.includes(k as PainKey)) : []
  const wasted = typeof o.wastedEuros === 'number' && o.wastedEuros > 0 ? o.wastedEuros : null
  const sp = o.scannedProduct && typeof o.scannedProduct === 'object' ? (o.scannedProduct as Record<string, unknown>) : null
  const product =
    sp && typeof sp.name === 'string'
      ? {
          brand: typeof sp.brand === 'string' ? sp.brand : null,
          name: sp.name,
          score: typeof sp.compatScore === 'number' ? sp.compatScore : null,
          label: typeof sp.compatLabel === 'string' ? sp.compatLabel : null,
          watch: typeof sp.watch === 'number' ? sp.watch : 0,
        }
      : null
  const fixes = pains.map((k) => PAIN_FIXES[k]).slice(0, 3)
  if (!product && !wasted && fixes.length === 0) return null
  return { product, wasted, fixes }
}
