/** Perle : les réponses libres ne partent qu'avec l'accord, et Claude devant qu'avec un texte qui le nomme. */
import { versionAccord } from '../../supabase/functions/_shared/accordSante'
import { claudeDevant, reponsesLibres } from '../../supabase/functions/advisor-agent/accord'
import { CONSENT_VERSION } from '@/lib/legal/consentVersion'

const skin = { otherNotes: 'enceinte de\n5 mois', otherConcerns: '`poils incarnés`' }
const avec = (data_consent?: unknown) => ({ skin, data_consent })

describe('réponses libres envoyées à Perle', () => {
  it('sans accord, refusé, retiré ou mal écrit : rien', () => {
    for (const accord of [undefined, null, 'oui', { granted: false, version: 3 }, { granted: 'true', version: 3 }, { granted: true }]) {
      expect(reponsesLibres(avec(accord))).toEqual([])
    }
    expect(reponsesLibres(null)).toEqual([])
  })

  it('avec accord : une ligne par réponse, sans saut de ligne ni accent grave', () => {
    expect(reponsesLibres(avec({ granted: true, version: 1 }))).toEqual([
      'Autre préoccupation : « poils incarnés »',
      'Autres précisions : « enceinte de 5 mois »',
    ])
  })

  it('une réponse très longue est coupée, une réponse vide disparaît', () => {
    const prefs = { skin: { otherNotes: 'a'.repeat(900), otherConcerns: '  ' }, data_consent: { granted: true, version: 3 } }
    expect(reponsesLibres(prefs)).toEqual([`Autres précisions : « ${'a'.repeat(496)} »`])
  })
})

describe('Claude devant', () => {
  it("seulement réglage ouvert et texte d'accord qui le nomme sans ordre", () => {
    expect(claudeDevant(avec({ granted: true, version: 4 }), '1')).toBe(true)
    expect(claudeDevant(avec({ granted: true, version: CONSENT_VERSION }), '1')).toBe(true)
    expect(claudeDevant(avec({ granted: true, version: 3 }), '1')).toBe(false)
    expect(claudeDevant(avec({ granted: true, version: 2 }), '1')).toBe(false)
    expect(claudeDevant(avec({ granted: true, version: 1 }), '1')).toBe(false)
    expect(claudeDevant(avec(undefined), '1')).toBe(false)
    for (const reglage of [undefined, '', '0', 'non']) expect(claudeDevant(avec({ granted: true, version: 4 }), reglage)).toBe(false)
  })

  it('un accord retiré vaut zéro', () => expect(versionAccord(avec({ granted: false, version: 4 }))).toBe(0))
})
