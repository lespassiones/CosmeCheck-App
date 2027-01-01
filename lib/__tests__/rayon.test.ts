/** Le rayon choisi par l'IA du serveur : la même liste que l'appli, et jamais un rayon inventé. */
import { isShelf } from '@/lib/catalog/shelfSaid'
import SHELVES from '@/lib/catalog/shelves.json'

import { estRayon, LISTE_RAYONS, RAYONS } from '../../supabase/functions/_shared/rayons'
import { aUnNom, CONSIGNE_RAYON, demandeRayon, lireRayon } from '../../supabase/functions/analyser/rayon'

const SHAMPOOING = 'coiffure/shampooing/shampooing-classique'
const DEO = 'hygiene-du-corps/deodorant/deodorant-spray'
const json = (o: unknown) => JSON.stringify(o)
const choix = (...c: [string, string][]) => c.map(([dire, rayon]) => ({ dire, rayon }))

test('le serveur et l’appli ont la même liste, et l’IA la reçoit en entier', () => {
  expect([...RAYONS].sort()).toEqual([...SHELVES].sort())
  expect(RAYONS.size).toBe(347)
  expect(CONSIGNE_RAYON).toContain(LISTE_RAYONS)
  for (const r of [SHAMPOOING, DEO]) expect(RAYONS.has(r)).toBe(true)
})

test.each([
  [SHAMPOOING, true],
  [` ${SHAMPOOING} `, true],
  ['produit-solaire/creme-solaire', true],
  ['produit-solaire/creme-solaire/creme-solaire-visage', true], // rangé un cran plus bas au catalogue
  ['coiffure/soins-capillaires/apres-shampooing', false], // l'ancienne IA
  ['parapharmacie', false],
  ['', false],
  [null, false],
])('estRayon(%j) : %s, comme dans l’appli', (rayon, attendu) => {
  expect(estRayon(rayon)).toBe(attendu)
  expect(isShelf(rayon?.trim())).toBe(attendu)
})

test('la demande : marque et nom, type, douze premiers ingrédients, rien d’autre', () => {
  const inci = Array.from({ length: 30 }, (_, i) => `ING ${i}`).join(', ')
  expect(demandeRayon({ nom: 'Lait  nourrissant', marque: 'Essai', type: 'lait', inci }))
    .toBe(`Produit : Essai Lait nourrissant\nType annoncé : lait\nPremiers ingrédients : ${Array.from({ length: 12 }, (_, i) => `ING ${i}`).join(', ')}`)
  expect(demandeRayon({ nom: null, marque: null, type: null, inci: 'AQUA • GLYCERIN;\nPARFUM' })).toBe('Produit : (sans nom)\nPremiers ingrédients : AQUA, GLYCERIN, PARFUM')
  expect(demandeRayon({ nom: 'x'.repeat(999), marque: '', type: 'y'.repeat(999), inci: 'z'.repeat(9999) }).length).toBeLessThan(760)
})

test('une marque seule ne dit pas ce que c’est', () => {
  const p = { type: null, inci: '' }
  expect(aUnNom({ ...p, nom: 'Huile Prodigieuse', marque: 'Nuxe' })).toBe(true)
  expect(aUnNom({ ...p, nom: ' nuxe', marque: 'Nuxe' })).toBe(false)
  expect(aUnNom({ ...p, nom: null, marque: 'Nuxe' })).toBe(false)
})

describe('ce qu’on garde de sa réponse', () => {
  const DEUX = choix(['Un shampooing', SHAMPOOING], ['Un déodorant', DEO])
  test.each<[string, unknown, boolean, unknown]>([
    ['sûre', { rayon: SHAMPOOING, sur: true }, true, { rayon: SHAMPOOING }],
    ['sûre, sans nom', { rayon: SHAMPOOING, sur: true }, false, { rayon: SHAMPOOING }],
    ['elle hésite, mais le nom est là : son meilleur rayon', { rayon: SHAMPOOING, sur: false, choix: DEUX }, true, { rayon: SHAMPOOING }],
    ['elle hésite et rien ne dit le nom : on demandera', { rayon: SHAMPOOING, sur: false, choix: DEUX }, false, { rayon: null, choix: DEUX }],
    ['un rayon inventé ne compte pas', { rayon: 'coiffure/lait-capillaire', sur: true }, true, { rayon: null }],
    ['ni dans ses choix : un seul vrai ne fait pas une question', { rayon: null, sur: false, choix: [...choix(['Un lait', 'corps/lait']), DEUX[0]] }, false, { rayon: null }],
    ['deux fois le même rayon, un libellé trop long, un tiret long', { rayon: null, sur: false, choix: [DEUX[0], ...choix(['Le même', SHAMPOOING], ['Un déodorant — spray', DEO], ['Un très long libellé qui déborde du bouton', DEO])] }, false, { rayon: null }],
    ['pas un cosmétique', { rayon: null, choix: [] }, true, { rayon: null }],
    ['des choix illisibles', { rayon: null, choix: [null, 3, { dire: 4, rayon: DEO }] }, false, { rayon: null }],
  ])('%s', (_, reponse, nomme, attendu) => expect(lireRayon(json(reponse), nomme)).toEqual(attendu))

  test('quatre choix au plus', () => {
    const cinq = [...RAYONS].slice(0, 5).map((rayon, i) => ({ dire: `Choix ${i}`, rayon }))
    expect(lireRayon(json({ rayon: null, sur: false, choix: cinq }), false).choix).toEqual(cinq.slice(0, 4))
  })
  test.each(['', 'pas du JSON', '{}', 'null', '[]'])('une panne (%j) ne se garde pas', (r) => expect(() => lireRayon(r, true)).toThrow())
})
