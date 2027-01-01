/** La mesure : une liste blanche. Ce qui n'y est pas ne part pas. */
import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'
import { cleanEvent, EVENTS, gemForMeasure, notificationKind, notificationMessage, PAYWALL_SOURCES, screenName } from '@/lib/analytics/events'

/** Ce qu'une personne nous confie, et ce qui permettrait de le deviner. */
const SECRET: Record<string, unknown> = {
  skinType: 'mixte', skin: 'mixte', concerns: ['acne'], concern: 'acne', restrictions: ['parfum'], allergies: ['parfum'],
  since: 'plus-un-an', tried: ['dermato'], goals: ['eclat'], hair: 'crepu', promise: 'imperfections', category: 'soin-visage',
  product: 'Effaclar Duo', productName: 'Effaclar Duo', brand: 'La Roche-Posay', ean: '3337875598071', barcode: '3337875598071',
  score: 82, compat: 82, compatibility: 82, firstName: 'Lina', email: 'lina@exemple.fr', question: 'pourquoi ma peau pique',
}

describe('la mesure ne dit jamais rien de la personne ni de son produit', () => {
  it.each(Object.keys(EVENTS))('%s : aucune réponse, aucun produit', (event) => {
    const sent = cleanEvent(event, SECRET)!
    expect(sent.properties).toEqual({})
    expect(sent.problems.filter((p) => p.startsWith('inconnue'))).toHaveLength(Object.keys(SECRET).length)
  })

  it('une propriété permise ne laisse pas passer un texte libre', () => {
    const sent = cleanEvent('verdict_shown', { level: 'imperfections', gem: 'interdit', guess: 'kept' })!
    expect(sent.properties).toEqual({ level: '?', gem: '?', guess: 'kept' })
    expect(JSON.stringify(sent)).not.toMatch(/imperfections|interdit/)
  })

  it('un évènement inconnu ne part pas', () => {
    expect(cleanEvent('skin_type_chosen', { skinType: 'mixte' })).toBeNull()
    expect(cleanEvent('toString')).toBeNull()
  })

  it('un identifiant ne passe pas par le nom de l écran', () => {
    expect(screenName(['analyse', '[id]'])).toBe('analyse/[id]')
    expect(cleanEvent('screen_viewed', { screen: 'analyse/6f1c2a7e-0000-4000-8000-000000000000' })!.properties).toEqual({ screen: '?' })
    expect(cleanEvent('screen_viewed', { screen: 'ingredient/hydroquinone' })!.properties).toEqual({ screen: '?' })
  })

  it('la notification dit de quel message elle vient, jamais son texte', () => {
    expect(notificationMessage({ url: '/(tabs)', scenario: 'credits_unused', slot: 'midi' })).toBe('credits_unused')
    expect(notificationMessage({ url: '/(tabs)' })).toBe('phone')
    expect(notificationMessage(null)).toBe('phone')
    expect(notificationMessage({ scenario: 'Ta crème a 9/20' })).toBe('other')
    expect(cleanEvent('notification_opened', { kind: 'scan', message: 'credits_unused' })?.problems).toEqual([])
  })

  it('la notification donne sa sorte, pas sa cible', () => {
    expect(notificationKind('/analyse/6f1c2a7e-0000-4000-8000-000000000000')).toBe('product')
    expect(notificationKind('/ingredient/hydroquinone')).toBe('ingredient')
    expect(notificationKind('/(tabs)/scan?mode=barcode')).toBe('scan')
    expect(notificationKind('/(tabs)')).toBe('home')
    expect(notificationKind(null)).toBe('other')
    expect(notificationKind('/constructor')).toBe('other')
  })

  it('la pépite dit si elle est forte, jamais laquelle', () => {
    expect(['interdit', 'alcool', 'premiers', 'court', null].map(gemForMeasure)).toEqual(['forte', 'forte', 'simple', 'simple', 'aucune'])
  })
})

describe('la mesure reste comparable', () => {
  it('les évènements d avant gardent leur nom et leurs valeurs', () => {
    expect(cleanEvent('onboarding_step_viewed', { step: 'hook1', index: 0, mode: 'guest' })).toEqual({
      properties: { step: 'hook1', index: 0, mode: 'guest' },
      problems: [],
    })
    expect(cleanEvent('paywall_viewed', { source: 'onboarding', trial: null })!.problems).toEqual([])
    expect(cleanEvent('checkout_failed', {
      plan: 'yearly', guest: true, trial: true, source: 'replacement', outcome: 'store', code: '2', name: 'STORE_PROBLEM', native: 'SKErrorDomain 0', storefront: 'FR',
    })!.problems).toEqual([])
  })

  it('un code confirmé dit combien de lectures il a fallu, jamais le code', () => {
    expect(cleanEvent('scan_code_confirmed', { reads: 3, contradictions: 1, helped: false, where: 'app' })!.problems).toEqual([])
    expect(cleanEvent('scan_code_confirmed', { reads: 3, contradictions: 1, helped: false, where: 'app', code: '3600551187303' })!.properties).toEqual({
      reads: 3,
      contradictions: 1,
      helped: false,
      where: 'app',
    })
  })

  it('les alternatives disent où elles étaient et pourquoi, jamais le score ni la peau', () => {
    const spot = { place: 'top', case: 'below' }
    expect(cleanEvent('alternative_shown', { count: 4, free: false, where: 'app', ...spot })).toEqual({
      properties: { count: 4, free: false, where: 'app', ...spot },
      problems: [],
    })
    // Par quelle marche, et la dernière quand il n'y a rien. Jamais le rayon.
    expect(cleanEvent('alternative_shown', { count: 4, free: false, where: 'app', ...spot, via: 'next' })!.problems).toEqual([])
    expect(cleanEvent('alternative_shown', { count: 0, free: false, where: 'app', ...spot, last: 'what' })!.problems).toEqual([])
    expect(cleanEvent('alternative_shown', { count: 1, free: false, where: 'app', ...spot, via: 'parfum/brume' })!.properties.via).toBe('?')
    expect(cleanEvent('product_kind_said', { other: true })!.problems).toEqual([])
    for (const event of ['lock_viewed', 'lock_tapped']) {
      expect(cleanEvent(event, { source: 'replacement', place: 'bottom', case: 'unchecked' })).toEqual({
        properties: { source: 'replacement', place: 'bottom', case: 'unchecked' },
        problems: [],
      })
      // Les autres verrous n'ont ni place ni cas : ce n'est pas un oubli.
      expect(cleanEvent(event, { source: 'history' })!.problems).toEqual([])
    }
    expect(cleanEvent('lock_tapped', { source: 'replacement', place: 'bottom', case: 'unchecked', title: 4 })!.problems).toEqual([])
    expect(cleanEvent('lock_viewed', { source: 'replacement', place: 'peau mixte', case: '58' })!.properties).toEqual({
      source: 'replacement',
      place: '?',
      case: '?',
    })
  })

  it('une source oubliée se voit', () => {
    expect(cleanEvent('paywall_viewed', { trial: true })!.problems).toEqual(['manque : source'])
    expect(PAYWALL_SOURCES).not.toContain('app')
  })
})

describe('dans le code', () => {
  const files: string[] = []
  const walk = (dir: string) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f)
      if (f === 'node_modules' || f === '__tests__' || f === 'events.ts') continue
      if (statSync(p).isDirectory()) walk(p)
      else if (/\.tsx?$/.test(f)) files.push(p)
    }
  }
  for (const dir of ['app', 'components', 'hooks', 'lib']) walk(dir)

  it('chaque évènement envoyé est déclaré, et tout passe par la même porte', () => {
    const unknown = new Set<string>()
    for (const f of files) {
      const src = readFileSync(f, 'utf8')
      for (const m of src.matchAll(/\b(?:phCapture|trackPaywall|track)\(\s*'([a-z_]+)'/g)) if (!(m[1] in EVENTS)) unknown.add(`${f} : ${m[1]}`)
      if (/posthog-react-native/.test(src) && !/analytics[\\/]posthog\.ts$/.test(f)) unknown.add(`${f} : accès direct à PostHog`)
      if (/screen_viewed/.test(src) && /usePathname/.test(src)) unknown.add(`${f} : usePathname donne l'identifiant`)
    }
    expect([...unknown]).toEqual([])
  })
})
