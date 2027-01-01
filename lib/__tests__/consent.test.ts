/** L'accord santé : court, calme, et chaque phrase vraie dans le code. */
import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'

import { CONSENT, CONSENT_SWITCH, withoutConsent } from '@/lib/legal/consent'
import { CONSENT_VERSION } from '@/lib/legal/consentVersion'
import { knowsHer, readOfferPerson } from '@/lib/offer/person'
import { isProfileComplete, readSkinProfile } from '@/lib/skin/profile'
import { readRestrictions } from '@/lib/supabase/types'

const NOW = '2027-01-01T09:00:00.000Z'
const read = (path: string) => readFileSync(join(__dirname, '../..', path), 'utf8')

const WORDS = [
  CONSENT.title,
  CONSENT.why('ta peau', true),
  CONSENT.why('tes cheveux', false),
  CONSENT.never,
  CONSENT.free,
  CONSENT.ai,
  CONSENT.names,
  CONSENT.health,
  CONSENT.box,
]

describe('les mots de l accord', () => {
  it('rassurent d abord : rien ne fait peur avant la phrase sur les IA', () => {
    const before = [CONSENT.eyebrow, CONSENT.title, CONSENT.why('ta peau', true), CONSENT.never, CONSENT.free].join(' ')
    expect(before).not.toMatch(/santé|loi|RGPD|intelligence artificielle|\bIA\b/i)
  })

  it('disent que des IA analysent ses réponses, lesquelles, et ce qui ne part pas', () => {
    expect(CONSENT.ai).toMatch(/\bIA analysent tes réponses/)
    for (const subject of ['ta peau', 'tes cheveux', 'ce que tu évites']) expect(CONSENT.ai).toContain(subject)
    expect(CONSENT.ai).toMatch(/sans ton nom ni ton e\u2011mail/)
  })

  it('« En savoir plus » nomme les trois IA et dit « santé », avant la case', () => {
    for (const name of ['OpenAI (ChatGPT)', 'Anthropic (Claude)', 'Mistral']) expect(CONSENT.names).toContain(name)
    expect(CONSENT.health).toMatch(/santé/)
    expect(CONSENT.health).toMatch(/allergies/)
    // Le parcours demande aussi ce qu'elle a déjà essayé : ses mots partent avec le reste.
    expect(CONSENT.health).toMatch(/déjà essayé/)
  })

  it('la case dit à quoi elle dit oui, et pour quoi', () => {
    expect(CONSENT.box).toMatch(/^J'accepte cette analyse/)
    expect(CONSENT.box).toMatch(/personnaliser mes résultats/)
  })

  it('restent courts, sans tiret long', () => {
    for (const words of WORDS) {
      expect(words.length).toBeLessThanOrEqual(125)
      expect(words).not.toMatch(/[–—]/)
    }
  })
})

describe('le retrait de l accord', () => {
  const before = {
    onboardingShown: undefined,
    paywall_shown: true,
    offer_since: '2026-12-31T00:00:00.000Z',
    notifications: { enabled: true },
    skin: { skinTypeFace: 'seche', concerns: ['acne', 'rougeurs'], allergiesFreeform: 'noix' },
    restrictions: { families: ['parfum'], ingredients: [{ slug: 'retinol', name: 'Rétinol' }] },
    data_consent: { granted: true, at: '2026-12-01T00:00:00.000Z', version: 2 },
    onboarding: { v: 1, since: 'annees', tried: ['dermato'], consent: 'granted', abandoned: 'deux_trois' },
  }
  const after: Record<string, unknown> = { ...before, ...withoutConsent(before, NOW) }

  it('efface ses réponses : le serveur lit le profil sans regarder l accord', () => {
    expect(after.data_consent).toEqual({ granted: false, at: NOW, version: CONSENT_VERSION })
    expect(Object.values(readSkinProfile(after)).filter(Boolean)).toEqual([])
    expect(readRestrictions(after)).toEqual({ families: [], ingredients: [] })
    expect(after.onboarding).toMatchObject({ since: null, tried: [], consent: 'withdrawn' })
  })

  it('ne touche à rien d autre', () => {
    for (const key of ['paywall_shown', 'offer_since', 'notifications'] as const) expect(after[key]).toEqual(before[key])
    expect(after.onboarding).toMatchObject({ v: 1, abandoned: 'deux_trois' })
  })

  it('plus rien de personnel dans l offre', () => {
    const person = readOfferPerson(after, { firstName: 'Léa' })
    expect(person.personal).toBe(false)
    expect(person.concerns).toBeNull()
    expect(person.story).toBeNull()
  })

  it('« pour toi » attend une vraie réponse, pas seulement la case', () => {
    const agreed = { data_consent: { granted: true, at: NOW, version: CONSENT_VERSION } }
    expect(knowsHer(agreed)).toBe(false)
    expect(readOfferPerson(agreed, { firstName: 'Léa' }).personal).toBe(false)
    expect(knowsHer({ ...agreed, skin: { skinTypeFace: 'mixte' } })).toBe(true)
    expect(knowsHer({ ...agreed, skin: { hairConcerns: ['secs'] } })).toBe(true)
    expect(knowsHer({ ...agreed, restrictions: { families: ['sulfate'], ingredients: [] } })).toBe(true)
    // Des réponses sans accord ne comptent jamais.
    expect(knowsHer({ skin: { skinTypeFace: 'mixte' } })).toBe(false)
  })

  it('un ancien compte sans repère ne repart pas au questionnaire', () => {
    expect(after.onboardingShown).toBe(true)
    expect(isProfileComplete(readSkinProfile(after))).toBe(false)
  })

  it('un compte sans trace du parcours n en reçoit pas une', () => {
    expect(withoutConsent({}, NOW)).not.toHaveProperty('onboarding')
  })

  it('se fait depuis le profil, à un seul endroit, aussi simplement que l accord', () => {
    const profile = read('components/profile/ProfileScreen.tsx')
    expect(profile).toContain('value={dataConsentGiven}')
    expect(profile).toContain('label={CONSENT_SWITCH.label}')
    // Le détail et la politique de confidentialité disent où : le même nom partout.
    const words = CONSENT_SWITCH.label.toLowerCase()
    for (const path of ['components/consent/ConsentDetails.tsx', 'app/legal/privacy.tsx']) {
      expect(read(path).replace(/\s+/g, ' ').toLowerCase()).toContain(`« ${words} »`)
    }
  })
})

describe('« sans ton nom ni ton e-mail »', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name)
      return statSync(path).isDirectory() ? files(path) : /\.ts$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : []
    })
  const root = join(__dirname, '../../supabase/functions')
  const functions = readdirSync(root).filter((name) => name !== '_shared' && statSync(join(root, name)).isDirectory())
  const withAi = functions.filter((name) => files(join(root, name)).some((f) => readFileSync(f, 'utf8').includes('_shared/aiClient')))

  it('aucune fonction qui parle à une IA ne lit le prénom ni l e-mail', () => {
    expect(withAi.length).toBeGreaterThan(10)
    const guilty = withAi.flatMap((name) =>
      files(join(root, name)).filter((f) => /\bfirst_name\b|\buser\??\.email\b|\bemail\b.*from\("user/.test(readFileSync(f, 'utf8'))),
    )
    expect(guilty).toEqual([])
  })
})
