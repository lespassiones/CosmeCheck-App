/**
 * Ce que la personne refuse, écrit avec SES mots, traduit en noms de la liste INCI.
 *
 * Une liste écrit « Cocos Nucifera Oil », jamais « coco » : sans ce lexique, « je déteste
 * l'odeur de coco » n'écartait aucun remplaçant. Pur, sans IA. Un mot absent du lexique
 * n'écarte rien, et Perle le dit : on n'invente pas de lien avec un produit.
 */
import { resolveExclusion } from '@/lib/advisor/excludeMap'
import { otherText } from '@/lib/onboarding/other'
import { readSkinProfile, type SkinProfile } from '@/lib/skin/profile'

const plain = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, ' ')

/** `has` : cherché n'importe où dans la liste. `exact` : le nom entier, et lui seul. */
const LEXICON: readonly { said: RegExp; has?: readonly string[]; exact?: readonly string[] }[] = [
  { said: /\bcoco\b/, has: ['cocos nucifera', 'coconut'] },
  // « le parfum de coco » parle d'une odeur précise, pas de tous les parfums.
  { said: /\b(parfums?|parfumee?s?|fragrances?)\b(?! (de|du|des|d|a la|au|aux) )/, has: ['parfum', 'fragrance'] },
  { said: /\balcools?\b/, exact: resolveExclusion('alcool')?.ingredients },
  { said: /\blanoline\b/, has: ['lanolin'] },
  { said: /\bkarite\b/, has: ['butyrospermum'] },
  { said: /\bargan\b/, has: ['argania'] },
  { said: /\bricin\b/, has: ['ricinus communis', 'castor oil'] },
  { said: /\bavocat\b/, has: ['persea gratissima'] },
  { said: /\bamandes?\b/, has: ['prunus amygdalus'] },
  { said: /\bolives?\b/, has: ['olea europaea'] },
  { said: /\bjojoba\b/, has: ['simmondsia'] },
  { said: /\baloe\b/, has: ['aloe barbadensis'] },
  { said: /\bcire d abeille\b/, has: ['cera alba', 'beeswax'] },
  { said: /\bpropolis\b/, has: ['propolis'] },
  { said: /\blavande\b/, has: ['lavandula'] },
  { said: /\b(tea tree|arbre a the)\b/, has: ['melaleuca alternifolia'] },
  { said: /\bmenth(e|ol)\b/, has: ['mentha', 'menthol'] },
  { said: /\bsilicones?\b/, has: ['dimethicon', 'methicone', 'siloxane'] },
  { said: /\bsulfates?\b/, has: ['laureth sulfate', 'lauryl sulfate', 'coco-sulfate', 'coco sulfate'] },
  { said: /\bparabenes?\b|\bparabens?\b/, has: ['paraben'] },
  { said: /\bretinol\b/, has: ['retinol', 'retinal', 'retinyl'] },
  { said: /\bvitamine c\b/, has: ['ascorbic acid', 'ascorbyl'] },
  { said: /\bacide salicylique\b/, has: ['salicylic acid'] },
  { said: /\bacide glycolique\b/, has: ['glycolic acid'] },
  { said: /\bglycerine\b/, has: ['glycerin'] },
  { said: /\b(ble|gluten)\b/, has: ['triticum'] },
  { said: /\bsoja\b/, has: ['glycine soja', 'glycine max'] },
  { said: /\bnoisettes?\b/, has: ['corylus'] },
  { said: /\b(arachides?|cacahuetes?)\b/, has: ['arachis'] },
  { said: /\bsesame\b/, has: ['sesamum'] },
  { said: /\b(huile minerale|paraffine|vaseline)\b/, has: ['paraffinum liquidum', 'mineral oil', 'petrolatum'] },
]

/** Les noms INCI d'un texte où tout est refusé (« Ce que tu préfères éviter »). */
export function refusedNames(text: string): { has: string[]; exact: string[] } {
  const said = ` ${plain(text)} `
  const found = LEXICON.filter((w) => w.said.test(said))
  return { has: found.flatMap((w) => w.has ?? []), exact: found.flatMap((w) => w.exact ?? []) }
}

const REFUSES =
  /\b(detest\w*|hais|horreur|allerg\w*|intoleran\w*|evit\w*|sans|fui[st]?|reagi[st]?|irrit\w*|supporte(nt)? (pas|plus|mal)|aime(nt)? (pas|plus)|veu(x|t|lent) (pas|plus)|plus jamais)\b/
/** « pas allergique au parfum », « ça ne m'irrite pas » : le contraire d'un refus. */
const NOT_REFUSED = /\b(pas|jamais|aucune?) (\w+ )?(allerg|intoleran)\w*|\b(irrite|reagis|reagit) (pas|jamais)\b/

/** Les bouts de phrase qui refusent quelque chose : « je déteste l'odeur de coco ». */
export function refusals(texts: readonly (string | null | undefined)[]): string[] {
  return texts
    .flatMap((t) => (t ?? '').split(/[.,;:!?\n·]|\bmais\b/i))
    .map((t) => otherText(t) ?? '')
    .filter((t) => REFUSES.test(plain(t)) && !NOT_REFUSED.test(plain(t)))
}

/**
 * Tout ce qu'elle évite, en un texte, pour `buildExclusionSet` : sa case « à éviter », et
 * ses refus écrits dans les autres « Autre ». Ceux-là ne se lisent qu'avec l'accord santé.
 */
export function avoidText(skin: SkinProfile, granted: boolean, more: readonly (string | null | undefined)[] = []): string {
  const own = skin.allergiesFreeform?.trim() ?? ''
  if (!granted) return own
  const texts = [
    skin.otherSkinTypeFace,
    skin.otherSkinTypeBody,
    skin.otherConcerns,
    skin.otherHair,
    skin.otherHairConcerns,
    skin.otherNotes,
    skin.otherGoals,
    skin.otherGoalsFace,
    skin.otherGoalsBody,
    skin.otherGoalsHair,
    skin.otherGoalsRoutine,
    ...more,
  ]
  // Seulement ce que le lexique relie à un ingrédient : une phrase entière ne sert à rien ici.
  const linked = refusals(texts).filter((t) => {
    const names = refusedNames(t)
    return names.has.length + names.exact.length > 0
  })
  return [own, ...linked].filter(Boolean).join(', ')
}

/** Le même texte, depuis un compte : profil, accord, et ce qui lui est déjà arrivé. */
export function avoidFor(preferences: unknown): string {
  const prefs = (preferences && typeof preferences === 'object' ? preferences : {}) as Record<string, unknown>
  const consent = prefs.data_consent as { granted?: unknown } | null | undefined
  const onboarding = prefs.onboarding as { otherPains?: unknown } | null | undefined
  const pains = typeof onboarding?.otherPains === 'string' ? onboarding.otherPains : null
  return avoidText(readSkinProfile(prefs), consent?.granted === true, [pains])
}

/** « rougit au froid », « réagit à tout » : une peau qui réagit, sauf si elle dit le contraire. */
export function saysReactive(text: string | null | undefined): boolean {
  const said = plain(text ?? '')
    .replace(/\b(pas|peu|jamais|non|ni) (du tout |tres |trop |vraiment )?(sensible|reacti\w*)/g, '')
    .replace(/\b(rougi\w*|reagi\w*|chauffe\w*) (pas|jamais|peu|rarement)\b/g, '')
  return /sensible|reacti|reagi|rougi|chauffe/.test(said)
}
