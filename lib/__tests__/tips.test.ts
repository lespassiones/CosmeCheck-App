/** L'astuce du jour : une par jour, elle change à minuit chez la personne, pas à minuit UTC. */
import { DAILY_TIPS, tipOfDay } from '@/lib/tips'

describe('l astuce du jour', () => {
  it('la même toute la journée, une autre le lendemain', () => {
    const morning = tipOfDay(new Date(2027, 0, 5, 0, 5))
    expect(tipOfDay(new Date(2027, 0, 5, 23, 55))).toBe(morning)
    expect(tipOfDay(new Date(2027, 0, 6, 0, 5))).not.toBe(morning)
  })

  it('toutes passent avant qu une seule revienne', () => {
    const seen = new Set(DAILY_TIPS.map((_, i) => tipOfDay(new Date(2027, 0, 1 + i))))
    expect(seen.size).toBe(DAILY_TIPS.length)
  })

  it('ni tiret cadratin ni demi-cadratin', () => {
    expect(DAILY_TIPS.filter((t) => /[—–]/.test(t))).toEqual([])
  })
})
