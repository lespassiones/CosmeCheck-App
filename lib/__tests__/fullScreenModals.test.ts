/**
 * Deux défauts d'Android qui ne font aucune erreur, seulement un écran raté :
 * une fenêtre plein écran sans marge en haut (son bouton « Fermer » passe sous la
 * barre de l'heure et ne répond plus), et un texte de bouton plus haut que sa
 * ligne (la queue des g, p et y est coupée).
 */
import fs from 'fs'
import path from 'path'

import { typography } from '@/constants/typography'

const ROOT = path.resolve(__dirname, '../..')

function tsxFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : tsxFiles(full)
    return entry.name.endsWith('.tsx') ? [full] : []
  })
}

const count = (code: string, text: string) => code.split(text).length - 1

describe('fenêtres plein écran et boutons', () => {
  it('garde la barre de l’heure libre dans chaque fenêtre plein écran', () => {
    const sheets = ['app', 'components']
      .flatMap((dir) => tsxFiles(path.join(ROOT, dir)))
      .map((file) => ({ file: path.basename(file), code: fs.readFileSync(file, 'utf8') }))
      .filter(({ code }) => code.includes('presentationStyle="pageSheet"'))

    expect(sheets.length).toBeGreaterThan(5)
    const missing = sheets
      .filter(({ code }) => count(code, '<SafeAreaView') < count(code, 'presentationStyle="pageSheet"'))
      .map(({ file }) => file)
    expect(missing).toEqual([])
  })

  it('laisse au texte des boutons la hauteur d’une ligne entière', () => {
    for (const style of [typography.button, typography.buttonSmall]) {
      expect(style.lineHeight).toBeGreaterThanOrEqual(style.fontSize * 1.21)
    }
  })
})
