/**
 * Les mots que la personne lit : « réponse de Perle », jamais « crédit », et « Perle »,
 * jamais « conseiller » ni « Beauty Advisor » (idées de Stela, `OFFRE.md` partie 12).
 * On relit tout le code de l'appli, commentaires enlevés.
 */
import { readdirSync, readFileSync, statSync } from 'fs'
import { join, relative } from 'path'

const ROOT = join(__dirname, '..', '..')

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : files(path)
    return /\.tsx?$/.test(name) ? [path] : []
  })
}

const said = ['app', 'components', 'hooks', 'lib', 'constants']
  .flatMap((dir) => files(join(ROOT, dir)))
  // Aucun bouton n'y mène : les conflits de routine ne sont proposés nulle part.
  .filter((path) => !path.endsWith('ConflictsSheet.tsx'))
  .flatMap((path) =>
    readFileSync(path, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|\s)\/\/[^\n]*/g, '$1')
      .split('\n')
      .map((line) => `${relative(ROOT, path)} : ${line.trim()}`),
  )

it('le mot « crédit » ne se lit nulle part', () => {
  const found = said.filter((line) => /crédit/i.test(line) && !line.includes("title: 'Crédits techniques'"))
  expect(found).toEqual([])
})

it('Perle s appelle Perle', () => {
  expect(said.filter((line) => /Beauty Advisor|conseillère|conseiller (beauté|IA)/i.test(line))).toEqual([])
})
