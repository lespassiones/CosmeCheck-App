/** L'écran « Pour toi » : ses pages, ce qui suffit pour chercher, et aucune phrase écrite sur place. */
import fs from 'fs'
import path from 'path'

import { choiceOf, comparePage, placesFor } from '@/components/goals/pages'
import { saidLevel, saidTile } from '@/components/goals/spoken'
import { screenExample } from '@/lib/__tests__/fixtures/goalsExample'

const list = (n: number) => Array.from({ length: n }, (_, i) => i + 1)

describe('comparePage', () => {
  /** Toutes les pages, de la première à celle qui n'a plus de suite. */
  const pages = (n: number, mine: boolean) => {
    const out: number[][] = []
    for (let p = 0; ; p++) {
      const { shown, next } = comparePage(list(n), mine, p)
      out.push(shown)
      if (next === 0) return out
      // Ce qui est annoncé est ce qui s'ouvre.
      expect(comparePage(list(n), mine, p + 1).shown).toHaveLength(next)
    }
  }

  it.each([
    [1, [[1]]], [2, [[1, 2]]], [3, [[1, 2, 3]]], [5, [[1, 2, 3], [4, 5]]], [6, [[1, 2, 3], [4, 5, 6]]],
  ])('%i produits, sans « Le tien » : trois par page', (n, expected) => expect(pages(n, false)).toEqual(expected))

  it.each([
    [1, [[1]]], [2, [[1, 2]]], [3, [[1, 2], [3]]], [5, [[1, 2], [3, 4], [5]]], [6, [[1, 2], [3, 4], [5, 6]]],
  ])('%i produits, avec « Le tien » : deux par page', (n, expected) => expect(pages(n, true)).toEqual(expected))

  it('garde les mêmes places sur toutes les pages', () => {
    expect([1, 2, 3, 5].map((n) => placesFor(n, false))).toEqual([1, 2, 3, 3])
    expect([1, 2, 3].map((n) => placesFor(n, true))).toEqual([1, 2, 2])
  })

  it('revient au début si la liste a raccourci', () => {
    expect(comparePage(list(2), true, 2)).toEqual({ shown: [1, 2], next: 0 })
  })
})

describe('choiceOf', () => {
  it('ne cherche pas avec rien, ni avec la routine seule', () => {
    expect(choiceOf({})).toEqual({ ready: false, hint: false })
    expect(choiceOf({ otherGoalsFace: '  ' })).toEqual({ ready: false, hint: false })
    expect(choiceOf({ goals: ['simplifier_routine', 'decouvrir_clean'] })).toEqual({ ready: false, hint: true })
    // Écrit avec ses mots : même réponse, sinon enregistrer ramenait ici sans rien dire.
    for (const key of ['otherGoals', 'otherGoalsFace', 'otherGoalsRoutine']) {
      expect(choiceOf({ [key]: 'moins de produits' })).toEqual({ ready: false, hint: true })
    }
    expect(choiceOf({ otherGoalsRoutine: 'moins de produits', goals: ['attenuer_boutons'] })).toEqual({ ready: true, hint: false })
  })
  it('cherche dès un objectif, ou un « Autre »', () => {
    expect(choiceOf({ goals: ['simplifier_routine', 'attenuer_boutons'] })).toEqual({ ready: true, hint: false })
    expect(choiceOf({ goals: ['simplifier_routine'], otherGoalsHair: 'moins de noeuds' }).ready).toBe(true)
    expect(choiceOf({ otherGoals: 'un beau teint' }).ready).toBe(true)
  })
})

describe('pour un lecteur d’écran', () => {
  it('dit les coches, et jamais le nom d’un produit fermé', () => {
    expect([undefined, 1, 2].map((l) => saidLevel(l as 1 | 2 | undefined))).toEqual(['rien de connu', 'une coche', 'deux coches'])
    const [free, paid] = [false, true].map((p) => screenExample(p).start.items[0].tile)
    expect(saidTile(free)).toBe('Crème, 94\u00a0%')
    expect(saidTile(paid)).toContain('BepanthenDerma')
  })
})

describe('les sources', () => {
  const root = path.resolve(__dirname, '../..')
  const dir = path.join(root, 'components/goals')
  const files = [...fs.readdirSync(dir).map((f) => path.join(dir, f)), path.join(root, 'app/objectifs/index.tsx')]
  const read = (f: string) => fs.readFileSync(f, 'utf8')
  const code = (f: string) => read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '')

  it('n’écrivent aucune phrase : tout vient de la vue ou de GOALS', () => {
    for (const f of files.filter((x) => x.endsWith('.tsx'))) {
      const source = code(f)
      // Un texte entre deux balises, ou une chaîne avec un accent ou une majuscule suivie d'un mot.
      expect([path.basename(f), source.match(/<Text[^<{]*[^=]>\s*[A-Za-zÀ-ÿ][^<{]*</g)]).toEqual([path.basename(f), null])
      expect([path.basename(f), source.match(/['"`][^'"`\n]*[À-ÿ][^'"`\n]*['"`]|['"`][A-Z][a-z']+ [a-z][^'"`\n]*['"`]/g)]).toEqual([path.basename(f), null])
    }
  })
  it('n’ont aucun tiret long', () => {
    for (const f of files) expect([path.basename(f), /[\u2013\u2014]/.test(read(f))]).toEqual([path.basename(f), false])
  })
  it('gardent le champ « Autre » au-dessus du clavier', () => {
    expect(code(path.join(dir, 'GoalChooser.tsx'))).toMatch(/<KeyboardScroll[\s\S]*insideSafeBottom[\s\S]*<Step3Goals/)
  })
  it('sont une page de l’appli', () => {
    expect(read(path.join(root, 'app/_layout.tsx'))).toContain('name="objectifs/index"')
  })
})
