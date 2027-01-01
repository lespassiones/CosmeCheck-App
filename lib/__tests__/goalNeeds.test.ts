/** Ce qu'elle veut : ses objectifs, sinon ses soucis, et chaque « Autre ». */
import { goalsToStart, mineOf, readNeeds, readWords } from '@/lib/goals/needs'

const prefs = (skin: object) => ({ data_consent: { granted: true }, skin })
const needs = (skin: object) => readNeeds(prefs(skin))!

describe('ses souhaits', () => {
  it('sans accord santé, rien n est lu', () => {
    expect(readNeeds({ skin: { goals: ['attenuer_boutons'] } })).toBeNull()
    expect(readNeeds({ ...prefs({ goals: ['attenuer_boutons'] }), data_consent: { granted: false } })).toBeNull()
    expect(readNeeds(null)).toBeNull()
  })
  it('choisis : leur nom du parcours, et aucun mot deviné', () => {
    const n = needs({ goals: ['cheveux_brillants', 'attenuer_boutons', 'simplifier_routine', 'decouvrir_clean'], concerns: ['rides'] })
    expect(n).toMatchObject({ chosen: true, fewer: true, clean: true })
    expect(n.list.map((x) => x.label)).toEqual(['Moins de boutons', 'Des cheveux brillants'])
    expect(mineOf(n.list)).toEqual([])
  })
  it('devinés : ses soucis, et les objectifs pré-cochés ne comptent pas comme les siens', () => {
    for (const goals of [undefined, ['attenuer_boutons', 'reduire_taches']]) {
      const n = needs({ concerns: ['acne', 'taches'], goals })
      expect(n.chosen).toBe(false)
      expect(n.list.map((x) => x.label)).toEqual(['Pour tes boutons', 'Pour tes taches'])
      expect(mineOf(n.list)).toEqual(['tes boutons', 'tes taches'])
    }
  })
  it('deux soucis que les mêmes ingrédients aident : une seule ligne', () => {
    expect(needs({ concerns: ['acne', 'exces_sebum'] }).list.map((x) => x.label)).toEqual(['Pour tes boutons et ta brillance'])
  })
  it('chute, vergetures, cernes : dits, jamais cherchés', () => {
    expect(needs({ goals: ['reduire_chute', 'reduire_vergetures'] })).toMatchObject({ list: [], unsure: ['Moins de chute', 'Moins de vergetures'] })
    const guessed = needs({ concerns: ['cernes_poches', 'vergetures_cellulite', 'acne'], hairConcerns: ['chute'] })
    expect(guessed.unsure).toEqual(['Moins de cernes', 'Moins de vergetures', 'Moins de chute'])
    expect(guessed.list).toHaveLength(1)
  })
  it('un cuir chevelu sain, avec des pellicules : les deux se cherchent', () => {
    expect(needs({ goals: ['cuir_chevelu_sain'], hairConcerns: ['pellicules'] }).list[0]).toMatchObject({ look: 'cuir', also: 'pellicules' })
    expect(needs({ goals: ['cuir_chevelu_sain'] }).list[0].also).toBeUndefined()
  })
})

describe('ses mots, quand elle n a pas choisi', () => {
  it('un souci de cheveux garde son mot, plusieurs se disent « tes cheveux »', () => {
    expect(mineOf(needs({ hairConcerns: ['secs'] }).list)).toEqual(['tes cheveux secs'])
    expect(mineOf(needs({ hairConcerns: ['secs', 'ternes_cassants', 'gras'] }).list)).toEqual(['tes cheveux'])
  })
  it('« ta sécheresse » dit déjà « ta peau sèche »', () => {
    expect(mineOf(needs({ concerns: ['secheresse'], skinTypeBody: 'seche' }).list)).toEqual(['ta sécheresse'])
    expect(mineOf(needs({ concerns: ['rides'], skinTypeBody: 'seche' }).list)).toEqual(['tes rides', 'ta peau sèche'])
  })
})

describe('« Autre »', () => {
  it('lu : il garde ses mots', () => {
    const n = needs({ otherGoalsFace: 'un teint moins terne' })
    expect(n.chosen).toBe(true)
    expect(n.list).toEqual([{ key: 'own:0', zone: 'visage', look: 'eclat', label: 'Un teint moins terne', mine: [] }])
  })
  it('la case de tous les groupes : la zone se lit dans ses mots', () => {
    expect(needs({ otherGoals: 'des longueurs qui cassent moins' }).list[0]).toMatchObject({ zone: 'cheveux', look: 'nourrit' })
    expect(needs({ otherGoals: 'des coudes plus doux' }).list[0]).toMatchObject({ zone: 'corps', look: 'nourrit' })
  })
  it('deux souhaits dans une phrase : une ligne chacun, des clés différentes', () => {
    const { list } = needs({ otherGoalsFace: 'moins de boutons et moins de rides' })
    expect(list.map((n) => n.label)).toEqual(['Moins de boutons', 'Moins de rides'])
    expect(new Set(list.map((n) => n.key)).size).toBe(2)
  })
  it('pas lu, ou pour un médecin : rendu avec ses mots', () => {
    expect(needs({ otherGoalsFace: 'faire pousser mes cils, eczéma' }).unread).toEqual([
      { words: 'faire pousser mes cils', doctor: false },
      { words: 'eczéma', doctor: true },
    ])
    expect(readWords('faire pousser mes cils', 'visage')).toBeNull()
  })
  it('« rien » n est pas un souhait', () => {
    for (const text of ['rien', 'Je ne sais pas', 'aucune idée', '...']) expect(needs({ otherGoalsFace: text })).toMatchObject({ chosen: false, unread: [] })
  })
  it('« moins de produits » : une routine simple', () => {
    expect(needs({ otherGoals: 'moins de produits, mais les bons' }).fewer).toBe(true)
    // Écrit sous « Visage », et la suite de la phrase n'est pas un souhait de plus.
    for (const key of ['otherGoalsFace', 'otherGoalsHair', 'otherGoalsBody', 'otherGoals']) {
      expect(needs({ [key]: 'moins de produits, mais les bons' })).toMatchObject({ fewer: true, unread: [], list: [], chosen: true })
    }
    expect(needs({ otherGoalsFace: 'des produits moins gras' })).toMatchObject({ fewer: false, list: [{ look: 'imperfections' }] })
    expect(needs({ otherGoalsRoutine: 'deux minutes le soir, pas plus' })).toMatchObject({ fewer: true, unread: [] })
  })
})

describe('ce que le choix montre déjà coché', () => {
  it('les siens, tels quels', () => {
    expect(goalsToStart(prefs({ goals: ['reduire_chute', 'peau_douce'] }))).toEqual(['reduire_chute', 'peau_douce'])
  })
  it('sinon ce qu on a compris, cheveux et corps compris', () => {
    const start = goalsToStart(prefs({ concerns: ['acne'], hairConcerns: ['pellicules', 'ternes_cassants', 'chute'], skinTypeBody: 'seche' }))
    expect([...start].sort()).toEqual(
      ['adoucir_corps', 'attenuer_boutons', 'cheveux_brillants', 'cuir_chevelu_sain', 'reduire_chute', 'renforcer_cheveux'].sort(),
    )
  })
})
