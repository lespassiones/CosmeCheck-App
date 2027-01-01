/** Perle écarte vraiment ce que la personne refuse avec ses mots, comme les remplaçants de l'appli. */
import { restrictionViolation } from '../../supabase/functions/advisor-agent/productGuard'
import { nomsRefuses } from '../../supabase/functions/advisor-agent/refus'
import { buildExclusionSet, productMatchesExclusion } from '@/lib/analysis/alternativesFilter'
import { avoidFor } from '@/lib/analysis/refusedWords'

const OK = { granted: true, version: 4 }
const perle = (prefs: Record<string, unknown>, inci: string) => restrictionViolation(inci, nomsRefuses(prefs)) !== null
const appli = (prefs: Record<string, unknown>, inci: string) =>
  productMatchesExclusion(
    inci,
    buildExclusionSet({ restrictions: { families: [], ingredients: [] }, familyIngredientNames: [], allergiesFreeform: avoidFor(prefs) }),
  )

/** [ce qu'elle refuse, une composition qui en contient, une composition voisine sans] */
const CASES: readonly [string, string, string][] = [
  ["l'odeur de coco", 'Aqua, Cocos Nucifera Oil', 'Aqua, Coco-Glucoside'],
  ['le parfum', 'Aqua, Parfum', 'Aqua, Glycerin'],
  ["l'alcool", 'Aqua, Alcohol Denat., Glycerin', 'Aqua, Cetearyl Alcohol'],
  ['la lanoline', 'Aqua, Lanolin', 'Aqua'],
  ['le karité', 'Butyrospermum Parkii Butter', 'Aqua'],
  ["l'huile d'argan", 'Argania Spinosa Kernel Oil', 'Aqua'],
  ["l'huile de ricin", 'Ricinus Communis Seed Oil', 'Aqua'],
  ["l'avocat", 'Persea Gratissima Oil', 'Aqua'],
  ["l'amande", 'Prunus Amygdalus Dulcis Oil', 'Aqua'],
  ["l'huile d'olive", 'Olea Europaea Fruit Oil', 'Aqua'],
  ['le jojoba', 'Simmondsia Chinensis Seed Oil', 'Aqua'],
  ["l'aloe vera", 'Aloe Barbadensis Leaf Juice', 'Aqua'],
  ["la cire d'abeille", 'Aqua, Cera Alba', 'Aqua'],
  ['la propolis', 'Propolis Extract', 'Aqua'],
  ['la lavande', 'Lavandula Angustifolia Oil', 'Aqua'],
  ["l'arbre à thé", 'Melaleuca Alternifolia Leaf Oil', 'Aqua'],
  ['la menthe', 'Mentha Piperita Oil', 'Aqua'],
  ['les silicones', 'Aqua, Dimethicone', 'Aqua'],
  ['les sulfates', 'Aqua, Sodium Laureth Sulfate', 'Aqua, Magnesium Sulfate'],
  ['les parabènes', 'Aqua, Methylparaben', 'Aqua'],
  ['le rétinol', 'Aqua, Retinol', 'Aqua'],
  ['la vitamine C', 'Aqua, Ascorbic Acid', 'Aqua'],
  ["l'acide salicylique", 'Aqua, Salicylic Acid', 'Aqua'],
  ["l'acide glycolique", 'Aqua, Glycolic Acid', 'Aqua'],
  ['la glycérine', 'Aqua, Glycerin', 'Aqua'],
  ['le gluten', 'Triticum Vulgare Germ Oil', 'Aqua'],
  ['le soja', 'Glycine Soja Oil', 'Aqua, Glycine'],
  ['la noisette', 'Corylus Avellana Seed Oil', 'Aqua'],
  ["l'arachide", 'Arachis Hypogaea Oil', 'Aqua'],
  ['le sésame', 'Sesamum Indicum Seed Oil', 'Aqua'],
  ['la vaseline', 'Aqua, Petrolatum', 'Aqua'],
]

describe('un refus écrit avec ses mots', () => {
  it.each(CASES)('%s', (said, withIt, without) => {
    const prefs = { skin: { otherConcerns: `je ne supporte pas ${said}` }, data_consent: OK }
    for (const excludes of [perle, appli]) {
      expect(excludes(prefs, withIt)).toBe(true)
      expect(excludes(prefs, without)).toBe(false)
    }
  })

  it('dans chaque case, parcours compris, et seulement avec l’accord', () => {
    const inci = 'Aqua, Cocos Nucifera Oil'
    const text = "j'ai réagi à l'huile de coco"
    for (const prefs of [{ skin: { otherHair: text } }, { skin: { otherGoalsFace: text } }, { skin: {}, onboarding: { otherPains: text } }]) {
      expect(perle({ ...prefs, data_consent: OK }, inci)).toBe(true)
      expect(appli({ ...prefs, data_consent: OK }, inci)).toBe(true)
      expect(perle(prefs, inci)).toBe(false)
      expect(appli(prefs, inci)).toBe(false)
    }
    expect(perle({ skin: { allergiesFreeform: 'noix de coco' } }, inci)).toBe(true)
  })

  it("aimer, ou ne pas être allergique, n'écarte rien", () => {
    for (const said of ["j'adore la coco", 'pas allergique au parfum', 'locks', 'je déteste le parfum de coco'])
      expect(nomsRefuses({ skin: { otherConcerns: said }, data_consent: OK })).toEqual(said.includes('parfum de coco') ? ['cocos nucifera', 'coconut'] : [])
  })
})
