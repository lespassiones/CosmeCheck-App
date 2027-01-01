/** Ajouter à sa routine : ses produits vérifiés, une fois chacun, et seulement ceux qui n'y sont pas. */
import { addableProducts } from '@/lib/routine/addable'

const A = '3141380054911'
const B = '3600550538120'
const SHORT = '30159839'
const p = (id: string, code: string | null) => ({ id, code })
const inRoutine = (analysis_id: string, ean: string | null) => ({ analysis_id, analysis: { ean } })

describe('ce qu on peut ajouter à sa routine', () => {
  it('un produit analysé deux fois ne se propose qu une fois, avec l analyse la plus récente', () => {
    expect(addableProducts([p('neuve', A), p('vieille', A), p('autre', B)], []).map((x) => x.id)).toEqual(['neuve', 'autre'])
  })

  it('déjà dans la routine par une autre de ses analyses : il n est plus proposé', () => {
    expect(addableProducts([p('neuve', A), p('autre', B)], [inRoutine('vieille', A)]).map((x) => x.id)).toEqual(['autre'])
  })

  it('un code court et le même sur 13 chiffres sont le même produit', () => {
    expect(addableProducts([p('x', SHORT.padStart(13, '0'))], [inRoutine('y', SHORT)])).toEqual([])
  })

  it('ajouté à l instant : il reste là, avec sa coche', () => {
    const list = [p('a', A), p('b', B)]
    expect(addableProducts(list, [inRoutine('a', A)], new Set(['a'])).map((x) => x.id)).toEqual(['a', 'b'])
  })

  it('les listes collées, sans code, restent chacune à elles', () => {
    expect(addableProducts([p('a', null), p('b', null)], [inRoutine('a', null)]).map((x) => x.id)).toEqual(['b'])
  })
})
