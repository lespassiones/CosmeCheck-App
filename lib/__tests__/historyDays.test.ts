/**
 * Journées de l'historique : numéro de jour local et nom, fuseau en paramètre.
 */
import { dayIndex, dayLabel, sinceLabel, type OffsetAt } from '@/lib/history/days'

/** Heure de Paris en 2026 : +2 h du 29 mars au 25 octobre, +1 h sinon. */
const paris: OffsetAt = (ms) =>
  ms >= Date.parse('2026-03-29T01:00:00Z') && ms < Date.parse('2026-10-25T01:00:00Z') ? 120 : 60
const utc: OffsetAt = () => 0
const newYork: OffsetAt = () => -300

const day = (iso: string, offsetAt: OffsetAt = paris) => dayIndex(Date.parse(iso), offsetAt)
const TODAY = day('2026-12-31T22:00:00Z') // 31 décembre, 23 h à Paris

describe('dayIndex', () => {
  it('coupe la journée à minuit, heure locale', () => {
    // 23 h 30 en temps universel = 0 h 30 le lendemain à Paris.
    expect(day('2026-12-26T23:30:00Z')).toBe(day('2026-12-27T12:00:00Z'))
    expect(day('2026-12-26T22:59:59Z')).toBe(day('2026-12-27T12:00:00Z') - 1)
  })

  it('dépend du fuseau, pas seulement de la date', () => {
    const iso = '2026-12-27T02:00:00Z'
    expect(day(iso, utc)).toBe(day('2026-12-27T12:00:00Z', utc))
    expect(day(iso, newYork)).toBe(day('2026-12-26T18:00:00Z', newYork))
  })

  it("prend le décalage du jour concerné, pas celui d'aujourd'hui (heure d'été)", () => {
    // 22 h 30 en temps universel le 14 juillet = 0 h 30 le 15 à Paris.
    expect(day('2026-07-14T22:30:00Z')).toBe(day('2026-07-15T10:00:00Z'))
    // La même heure en décembre est encore le 14.
    expect(day('2026-12-14T22:30:00Z')).toBe(day('2026-12-14T10:00:00Z'))
  })

  it('compte avant 1970 sans se tromper de sens', () => {
    expect(dayIndex(-1, utc)).toBe(-1)
    expect(dayIndex(0, utc)).toBe(0)
  })
})

describe('dayLabel', () => {
  it("nomme aujourd'hui, hier, puis le jour en toutes lettres", () => {
    expect(dayLabel(TODAY, TODAY)).toBe("Aujourd'hui")
    expect(dayLabel(TODAY - 1, TODAY)).toBe('Hier')
    expect(dayLabel(day('2026-12-27T12:00:00Z'), TODAY)).toBe('Dimanche 27 décembre')
    expect(dayLabel(day('2026-08-15T12:00:00Z'), TODAY)).toBe('Samedi 15 août')
  })

  it('écrit « 1er » pour le premier du mois', () => {
    expect(dayLabel(day('2026-12-01T12:00:00Z'), TODAY)).toBe('Mardi 1er décembre')
  })

  it("ajoute l'année seulement si ce n'est pas la même", () => {
    const newYear = day('2027-01-02T12:00:00Z')
    expect(dayLabel(day('2026-12-27T12:00:00Z'), newYear)).toBe('Dimanche 27 décembre 2026')
    expect(dayLabel(day('2025-12-27T12:00:00Z'), TODAY)).toBe('Samedi 27 décembre 2025')
    // La veille du jour de l'an reste « Hier », même d'une autre année.
    expect(dayLabel(day('2026-12-31T12:00:00Z'), day('2027-01-01T12:00:00Z'))).toBe('Hier')
  })

  it("range une date dans le futur (horloge en retard) avec aujourd'hui", () => {
    expect(dayLabel(TODAY + 1, TODAY)).toBe("Aujourd'hui")
  })
})

describe('sinceLabel', () => {
  it('se lit en début de phrase', () => {
    expect(sinceLabel(TODAY, TODAY)).toBe("Aujourd'hui")
    expect(sinceLabel(TODAY - 1, TODAY)).toBe('Depuis hier')
    expect(sinceLabel(day('2026-12-27T12:00:00Z'), TODAY)).toBe('Depuis dimanche 27 décembre')
  })
})
