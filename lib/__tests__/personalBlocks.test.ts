/** Une vérification déjà payée se relit, et ne se paie jamais deux fois. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { PERSONAL_BLOCKS_VERSION, isPaidFor, readSavedCheck, withCheck, type Compatibility, type PersonalBlocks } from '@/lib/analysis/personalBlocks'

const blocks = { skin: { text: 'x' } } as unknown as PersonalBlocks
const compatibility = { score: 84, label: 'Compatible', tone: 'vert' } as unknown as Compatibility
const kept = { personalBlocks: blocks, compatibility, personalBlocksKey: `v${PERSONAL_BLOCKS_VERSION}:abc` }

describe('vérification gardée dans l analyse', () => {
  it('relue avec son score', () => {
    expect(readSavedCheck(kept)).toMatchObject({ compatibility: { score: 84 }, fresh: true })
    expect(isPaidFor(kept)).toBe(true)
  })
  it('même numéro que le serveur : sinon chaque ouverture d une fiche vérifiée le rappelle pour rien', () => {
    const server = readFileSync(join(__dirname, '../../supabase/functions/personal-insights/prompt.ts'), 'utf8')
    expect(server).toContain(`export const PERSONAL_PROMPT_VERSION = ${PERSONAL_BLOCKS_VERSION};`)
  })
  it('d une ancienne version : montrée, et rafraîchie', () => {
    expect(readSavedCheck({ ...kept, personalBlocksKey: 'v12:abc' })?.fresh).toBe(false)
  })
  it('sans score : déjà payée, à refaire sans rien prendre', () => {
    expect(readSavedCheck({ personalBlocks: blocks })).toBeNull()
    expect(isPaidFor({ personalBlocks: blocks })).toBe(true)
  })
  it('jamais vérifiée, ou illisible', () => {
    for (const r of [null, undefined, {}, { score: 12 }]) {
      expect(readSavedCheck(r)).toBeNull()
      expect(isPaidFor(r)).toBe(false)
    }
  })
  it('posée dans la ligne gardée sur l appareil, elle se relit tout de suite', () => {
    const row = withCheck({ score: 11, items: [] }, { blocks, compatibility })
    expect(row).toMatchObject({ score: 11, items: [] })
    expect(readSavedCheck(row)?.fresh).toBe(true)
  })
})
