/** Les phrases des objectifs, au caractère près (`OBJECTIFS.md`, 9.3). */
import type { GoalZone } from '@/lib/goals/needs'
import {
  cardButton, chooseTitle, countLabel, coveredTitle, enoughLine, flaggedSaid, flaggedTitle, foundTitle, GOAL_CARD, GOALS, HONEST_TITLE,
  honestLines, openButton, proofLine, startLines, startTitle, suitsLine, WANTS, wantsTitle, withoutLabel,
} from '@/lib/goals/words'

import { CARD_CHOOSE, CARD_COVERED, CARD_FREE, CARD_PREMIUM, SCREEN_EMPTY, screenExample } from './fixtures/goalsExample'

/** « ~ » : l'espace insécable. */
const t = (s: string) => s.replace(/~/g, '\u00a0')
const all: string[] = []
const is = (got: string | null, want: string | null) => {
  if (got) all.push(got)
  expect(got).toBe(want === null ? null : t(want))
}
const isSaid = (got: { text: string; strong: string }, text: string, strong: string) => {
  is(got.text, text)
  expect(got.strong).toBe(t(strong))
  expect(got.text).toContain(got.strong)
  expect(got.text.length).toBeLessThanOrEqual(54)
}
const FACE: GoalZone[] = ['visage']
const BOTH: GoalZone[] = ['visage', 'cheveux']
const ALL5 = { chosen: true, ticked: 5, asked: 5 }
const PART = { chosen: true, ticked: 4, asked: 5 }
const ONE = { chosen: true, ticked: 1, asked: 1 }
const GUESS = { chosen: false, ticked: 2, asked: 2 }

it('le titre', () => {
  const f = { n: 12, mine: [], zones: BOTH }
  isSaid(foundTitle({ ...f, ...ALL5 }), 'On a trouvé 12~produits pour tes 5~objectifs', '12~produits')
  isSaid(foundTitle({ ...f, ...ONE }), 'On a trouvé 12~produits pour ton objectif', '12~produits')
  isSaid(foundTitle({ ...f, ...PART }), 'On a trouvé 12~produits pour 4 de tes 5~objectifs', '12~produits')
  isSaid(foundTitle({ ...f, ...ONE, n: 1 }), 'On a trouvé un produit pour ton objectif', 'un produit')
  const g = { n: 12, ...GUESS, zones: BOTH }
  isSaid(foundTitle({ ...g, mine: ['tes boutons', 'tes taches'] }), 'On a trouvé 12~produits pour tes boutons et tes taches', '12~produits')
  isSaid(foundTitle({ ...g, mine: ['tes boutons', 'tes taches', 'tes rides'] }), '12~produits pour tes boutons, tes taches et tes rides', '12~produits')
  const long = ['tes boutons', 'tes taches', 'tes rides', 'ta sécheresse', 'tes cheveux']
  isSaid(foundTitle({ ...g, mine: long }), 'On a trouvé 12~produits pour ta peau et tes cheveux', '12~produits')
  isSaid(foundTitle({ ...g, mine: long, zones: FACE }), 'On a trouvé 12~produits pour ta peau', '12~produits')
  isSaid(foundTitle({ ...g, mine: long, zones: ['cheveux'] }), 'On a trouvé 12~produits pour tes cheveux', '12~produits')
  isSaid(foundTitle({ ...g, n: 1, mine: ['tes boutons', 'tes taches', 'tes rides'] }), 'Un produit pour tes boutons, tes taches et tes rides', 'Un produit')
})

it('déjà tout coché, ou rien donné', () => {
  isSaid(coveredTitle({ chosen: true, asked: 3, mine: [] }), 'Ta routine coche déjà tes 3~objectifs', 'déjà tes 3~objectifs')
  isSaid(coveredTitle({ chosen: true, asked: 1, mine: [] }), 'Ta routine coche déjà ton objectif', 'déjà ton objectif')
  isSaid(coveredTitle({ chosen: false, asked: 1, mine: ['tes boutons'] }), 'Ta routine a déjà de bons ingrédients pour tes boutons', 'déjà de bons ingrédients')
  isSaid(coveredTitle({ chosen: false, asked: 2, mine: ['tes boutons', 'tes taches'] }), 'Ta routine a déjà de bons ingrédients pour toi', 'déjà de bons ingrédients')
  isSaid(chooseTitle(), 'Que veux-tu pour ta peau et tes cheveux~?', 'ta peau et tes cheveux')
})

it('le sous-titre de la carte', () => {
  const f = { n: 12, skin: 'ta peau mixte', zones: FACE, avoided: ['parfum', 'alcool'] }
  is(suitsLine(f), 'Ils vont à ta peau mixte, sans parfum ni alcool.')
  is(suitsLine({ ...f, zones: ['cheveux'], skin: null }), 'Ils vont à tes cheveux, sans parfum ni alcool.')
  is(suitsLine({ ...f, zones: BOTH }), 'Ils vont à ta peau mixte et à tes cheveux, sans parfum ni alcool.')
  is(suitsLine({ ...f, skin: null }), 'Ils te vont, sans parfum ni alcool.')
  is(suitsLine({ ...f, zones: BOTH, skin: null }), 'Ils te vont, sans parfum ni alcool.')
  is(suitsLine({ ...f, zones: BOTH, skin: 'ta peau mixte et sensible' }), 'Ils te vont, sans parfum ni alcool.')
  is(suitsLine({ ...f, avoided: null }), 'Ils vont à ta peau mixte.')
  is(suitsLine({ ...f, avoided: ['parfum'] }), 'Ils vont à ta peau mixte, sans parfum.')
  is(suitsLine({ ...f, avoided: [] }), 'Ils vont à ta peau mixte, sans ce que tu évites.')
  is(suitsLine({ ...f, n: 1 }), 'Il va à ta peau mixte, sans parfum ni alcool.')
  is(suitsLine({ ...f, n: 1, skin: null, avoided: null }), 'Il te va.')
})

it('l accroche', () => {
  is(enoughLine({ ...ALL5, s: 2, n: 12 }), '2 suffisent pour tout cocher.')
  is(enoughLine({ ...ALL5, s: 1, n: 12 }), 'Un seul suffit pour tout cocher.')
  is(enoughLine({ ...GUESS, s: 2, n: 12 }), '2 suffisent pour tout cocher.')
  is(enoughLine({ chosen: true, ticked: 9, asked: 10, s: 5, n: 27 }), '5 suffisent pour ces 9.')
  is(enoughLine({ chosen: true, ticked: 2, asked: 3, s: 1, n: 12 }), 'Un seul suffit pour ces 2.')
  is(enoughLine({ ...ONE, s: 1, n: 12 }), 'Un seul suffit.')
  is(enoughLine({ ...ALL5, s: 2, n: 2 }), null)
})

it('les boutons', () => {
  expect([cardButton(2, false), cardButton(1, false), cardButton(2, true), cardButton(1, true)]).toEqual(['Voir lesquels', 'Voir lequel', 'Les comparer', 'Le voir'])
  is(openButton(12, false), 'Voir mes 12~produits')
  is(openButton(1, false), 'Voir mon produit')
  is(openButton(11, true), 'Voir les 11~autres')
  is(openButton(1, true), "Voir l'autre")
})

it('la preuve et ses souhaits', () => {
  is(proofLine(472, 312), "472 listes d'ingrédients lues : 312 contiennent ce que tu évites.")
  is(proofLine(472, 1), "472 listes d'ingrédients lues : 1 contient ce que tu évites.")
  is(proofLine(472, 0), "472 listes d'ingrédients lues pour toi.")
  is(wantsTitle(true), 'Tes objectifs')
  is(wantsTitle(false), "Ce qu'on a compris de toi")
  expect(WANTS).toEqual({ fewer: 'Une routine simple', clean: 'Des produits bien notés' })
})

it('par lesquels commencer', () => {
  is(startTitle(1), 'Commence par celui-là')
  is(startTitle(2), 'Commence par ces 2')
  const lines = (f: Partial<Parameters<typeof startLines>[0]>) => {
    const got = startLines({ ...ALL5, s: 2, clean: false, simple: false, ...f })
    all.push(...got)
    return got
  }
  expect(lines({})).toEqual([t('À eux 2, ils cochent tes 5~objectifs.')])
  expect(lines(PART)).toEqual([t('À eux 2, ils cochent 4 de tes 5~objectifs.')])
  expect(lines({ s: 1, ticked: 3, asked: 3 })).toEqual([t('À lui seul, il coche tes 3~objectifs.')])
  expect(lines(GUESS)).toEqual(['À eux 2, ils cochent tout.'])
  expect(lines({ ...GUESS, asked: 3 })).toEqual([])
  expect(lines({ ...ONE, s: 1 })).toEqual([])
  expect(lines({ clean: true, simple: true }).slice(1)).toEqual([t('Tous ont 4~étoiles ou plus.'), t('2~produits, pas plus : ta routine reste simple.')])
  expect(lines({ s: 1, clean: true, simple: true }).slice(1)).toEqual([t('Il a 4~étoiles ou plus.'), 'Un seul produit : ta routine reste simple.'])
})

it('la comparaison, et pas pour elle', () => {
  is(countLabel(6), '6~produits')
  is(countLabel(1), '1~produit')
  is(withoutLabel(['parfum', 'alcool']), 'Sans parfum ni alcool')
  is(withoutLabel(['parfum']), 'Sans parfum')
  is(withoutLabel([]), 'Sans ce que tu évites')
  is(withoutLabel(null), null)
  is(flaggedTitle(1), 'Il coche beaucoup, mais pas pour toi')
  is(flaggedTitle(2), 'Ils cochent beaucoup, mais pas pour toi')
  is(flaggedSaid({ chosen: true, ticked: 3, asked: 5, mine: [] }), 'Coche 3 de tes 5~objectifs')
  is(flaggedSaid({ chosen: true, ticked: 2, asked: 2, mine: [] }), 'Coche tes 2~objectifs')
  is(flaggedSaid({ ...ONE, mine: [] }), 'Coche ton objectif')
  is(flaggedSaid({ ...GUESS, mine: ['tes boutons', 'tes taches', 'tes rides'] }), 'A un bon ingrédient pour tes boutons et tes taches')
})

it('ce qu on ne promet pas : une ligne par cas', () => {
  const lines = honestLines({
    unsure: ['Moins de chute', 'Moins de vergetures'],
    unread: [{ words: 'faire pousser mes cils', doctor: false }, { words: 'eczéma', doctor: true }],
    notFound: ['Des boucles définies'],
  })
  all.push(...lines)
  expect(lines).toEqual(
    [
      "Moins de chute : on ne connaît pas d'ingrédient assez sûr. Si elle dure, parles-en à un médecin.",
      "Moins de vergetures : on ne connaît pas d'ingrédient assez sûr.",
      "«~faire pousser mes cils~» : ça ne se lit pas dans une liste d'ingrédients.",
      '«~eczéma~» : demande plutôt à un médecin ou à un pharmacien.',
      "Des boucles définies : on n'a rien trouvé qui te va pour l'instant.",
    ].map(t),
  )
})

it('les mêmes que l exemple donné aux écrans', () => {
  const view = screenExample(false)
  const f = { n: 8, chosen: true, ticked: 4, asked: 5 }
  const title = foundTitle({ ...f, mine: [], zones: BOTH })
  expect(title).toEqual(view.title)
  expect(CARD_FREE).toMatchObject({ title, hook: enoughLine({ ...f, s: 2 }), button: cardButton(8, false) })
  expect(CARD_PREMIUM).toMatchObject({ button: cardButton(8, true) })
  expect(CARD_FREE).toMatchObject({ sub: suitsLine({ n: 8, skin: 'ta peau mixte', zones: FACE, avoided: ['parfum', 'alcool'] }) })
  expect(CARD_CHOOSE).toMatchObject({ title: chooseTitle(), ...GOAL_CARD.choose })
  expect(CARD_COVERED).toMatchObject({ title: coveredTitle({ chosen: true, asked: 3, mine: [] }), ...GOAL_CARD.covered })
  expect(view.proof).toBe(proofLine(472, 312))
  expect(view.start.title).toBe(startTitle(2))
  expect(view.start.notes).toEqual(startLines({ ...f, s: 2, clean: false, simple: false }))
  expect(view.offer?.button).toBe(openButton(8, false))
  expect(view.flagged?.title).toBe(flaggedTitle(2))
  expect(view.honest).toEqual({ title: HONEST_TITLE, lines: honestLines({ unsure: [], unread: [{ words: 'faire pousser mes cils', doctor: false }], notFound: [] }) })
  expect(SCREEN_EMPTY).toMatchObject({ honest: { lines: honestLines({ unsure: ['Moins de chute'], unread: [], notFound: [] }) } })
})

it('jamais un tiret long ni un mot interdit, et « objectif » seulement quand elle les a choisis', () => {
  const fixed = [JSON.stringify(GOALS), GOALS.next(1), GOALS.next(2), ...Object.values(GOAL_CARD).flatMap((c) => [c.sub, c.button])]
  expect(all.length).toBeGreaterThan(40)
  for (const line of [...all, ...fixed]) expect(line).not.toMatch(/[\u2013\u2014]|crédit|prix|garanti|guéri|soigne/i)
  const f = { ...GUESS, n: 12, s: 2, mine: ['tes boutons'], zones: FACE }
  const guessed = [
    foundTitle(f).text, coveredTitle({ ...f }).text, enoughLine(f), ...startLines({ ...f, clean: false, simple: false }), flaggedSaid(f), wantsTitle(false),
  ]
  for (const line of guessed) expect(line).not.toMatch(/objectif/i)
})
