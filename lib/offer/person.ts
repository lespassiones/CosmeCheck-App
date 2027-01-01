/**
 * La personne, telle que l'offre la connaît : SES réponses, relues dans
 * `preferences`. Rien n'est deviné : une réponse absente vaut `null`, et la phrase
 * qui en dépend saute.
 *
 * Un seul chemin pour tous : l'invité passe ce que le parcours écrira à
 * l'inscription (`buildOnboardingPreferences`), le membre son profil. Les deux
 * voient donc la même offre.
 *
 * Pur, essayé dans `lib/__tests__/offerView.test.ts`.
 */
import { SKIN_TYPE_SHORT } from '@/lib/onboarding/content'
import { concernsBeside, myConcerns } from '@/lib/onboarding/promiseVerdict'
import { painFixes, storyLine, type SinceKey, type TriedKey } from '@/lib/onboarding/qualify'
import { canonicalCode } from '@/lib/history/codes'
import { buildBilan, oncePerProduct, type Bilan, type CheckedProduct } from '@/lib/offer/bilan'
import { GOOD_FOR_YOU } from '@/lib/offer/goodForYou'
import { readReplaced } from '@/lib/offer/replaced'
import { STOPPED_SAID } from '@/lib/offer/words'
import { isProfileStarted, readSkinProfile, type SkinProfile } from '@/lib/skin/profile'
import { avoidsSomething, readAvoided } from '@/lib/analysis/refusedWords'
import { capital } from '@/lib/utils/capital'

/** Le remplaçant trouvé pendant le parcours, et combien il y en avait. */
export interface BetterFound {
  count: number
  ean: string | null
  brand: string | null
  name: string
  imageUrl: string | null
  score: number
}

export interface OfferPerson {
  firstName: string | null
  /** Accord santé donné, et au moins une réponse : on peut dire « pour toi » et « ta peau ». */
  personal: boolean
  /** « ta peau mixte », « tes cheveux ». `null` : peau normale, ou pas dit. */
  mine: string | null
  /** « tes boutons et tes rougeurs », sans redire sa peau (`mine`). */
  concerns: string | null
  avoids: boolean
  goals: number
  /** Depuis quand, et ce qu'elle a essayé. `strong` : la fin, mise en avant. */
  story: { text: string; strong: string } | null
  bilan: Bilan
  /** Tous ses produits vérifiés, ceux qu'elle a remplacés compris : pour montrer un score. */
  scored: CheckedProduct[]
  /** Le produit du parcours et son remplaçant, `null` si rien n'a été trouvé. */
  first: CheckedProduct | null
  better: BetterFound | null
  /** Ce qui change, pour chaque situation qu'elle a cochée. */
  fixes: string[]
  /** « 3 à 5 produits arrêtés cette année », et le total de ses deux réponses. */
  stopped: { said: string; euros: number } | null
}

type Json = Record<string, unknown>
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {})
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const percent = (v: unknown): number | null => {
  const n = num(v)
  return n === null ? null : Math.max(0, Math.min(100, Math.round(n)))
}

const BODY_SKIN: Record<string, string> = { ...SKIN_TYPE_SHORT, tres_seche: 'très sèche' }

/** « ta peau mixte ». Une peau normale ne fait pas un titre : on ne la nomme pas. */
function mySkin(skin: SkinProfile, part: unknown): string | null {
  if (part === 'cheveux') return 'tes cheveux'
  const type = part === 'corps' && skin.skinTypeBody ? skin.skinTypeBody : skin.skinTypeFace
  const word = type && type !== 'normale' ? BODY_SKIN[type] : ''
  return word ? `ta peau ${word}` : null
}

/** « Tes boutons, depuis un an. Tu as essayé… Il te reste une piste… » : la dernière phrase porte tout. */
function readStory(onboarding: Json, concerns: string | null): OfferPerson['story'] {
  const text = storyLine({
    mine: concerns,
    since: onboarding.since as SinceKey | null | undefined,
    tried: Array.isArray(onboarding.tried) ? (onboarding.tried as TriedKey[]) : [],
    other: str(onboarding.otherTried) !== null,
  })
  if (!text) return null
  return { text, strong: text.slice(text.lastIndexOf('. ', text.length - 2) + 2) }
}

function readFirst(onboarding: Json): CheckedProduct | null {
  const p = obj(onboarding.scannedProduct)
  const name = str(p.name)
  const score = percent(p.compatScore)
  if (!name || score === null) return null
  // Un code court (8 ou 12 chiffres) est rangé sur 13 dans l'appli : le même produit ne compte qu'une fois.
  const ean = str(onboarding.scannedEan)
  return { key: canonicalCode(ean) ?? ean ?? name, brand: str(p.brand), name, imageUrl: str(p.imageUrl), score }
}

function readBetter(onboarding: Json): BetterFound | null {
  const b = obj(onboarding.better)
  const name = str(b.name)
  const score = percent(b.score)
  const count = num(b.count)
  if (!name || score === null || count === null || count < 1) return null
  return { count: Math.floor(count), ean: str(b.ean), brand: str(b.brand), name, imageUrl: str(b.imageUrl), score }
}

/**
 * Son accord ne suffit pas pour dire « pour toi » : tant qu'elle n'a répondu à rien, le
 * score ne parle que du produit. Ce qu'elle évite compte comme une réponse.
 */
export function knowsHer(preferences: unknown): boolean {
  const prefs = obj(preferences)
  if (obj(prefs.data_consent).granted !== true) return false
  return isProfileStarted(readSkinProfile(prefs)) || avoidsSomething(readAvoided(prefs))
}

export function readOfferPerson(
  preferences: unknown,
  p: { firstName: string | null; /** Produits vérifiés dans l'appli, le plus récent d'abord. */ checked?: readonly CheckedProduct[] },
): OfferPerson {
  const prefs = obj(preferences)
  const onboarding = obj(prefs.onboarding)
  const personal = knowsHer(prefs)
  const skin = personal ? readSkinProfile(prefs) : {}
  const part = obj(onboarding.scannedProduct).part
  const checked = p.checked ?? []
  const scanned = readFirst(onboarding)
  // Vérifié depuis dans l'appli : c'est ce score-là, celui de sa fiche.
  const first = scanned && (checked.find((c) => c.key === scanned.key) ?? scanned)
  const found = first && first.score < GOOD_FOR_YOU ? readBetter(onboarding) : null
  // Le produit du parcours compte tant que l'appli ne l'a pas vérifié elle-même.
  const scored = oncePerProduct(first ? [...checked, first] : checked)
  const wasted = num(onboarding.wastedEuros)
  // Un souci de peau n'a rien à faire à côté d'un shampooing.
  const concerns = part === 'cheveux' ? [] : (skin.concerns ?? [])
  const mine = mySkin(skin, part)
  const said = STOPPED_SAID[onboarding.abandoned as keyof typeof STOPPED_SAID] as string | undefined
  const name = p.firstName?.trim() ?? ''

  return {
    // « léa » tapé au clavier devient « Léa ».
    firstName: capital(name) || null,
    personal,
    mine,
    concerns: concernsBeside(mine, concerns),
    avoids: personal && avoidsSomething(readAvoided(prefs)),
    goals: skin.goals?.length ?? 0,
    story: personal ? readStory(onboarding, myConcerns(concerns)) : null,
    bilan: buildBilan(scored, num(onboarding.productsPerDay), readReplaced(prefs)),
    scored,
    first,
    better: found && first && found.score > first.score ? found : null,
    fixes: painFixes(onboarding.pains, personal),
    stopped: said && wasted && wasted > 0 ? { said, euros: Math.round(wasted) } : null,
  }
}
