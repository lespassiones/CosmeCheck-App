/** Des cartes entières, et toujours un bout de la suivante. */
import { carouselCard } from '@/lib/design/carousel'

const PAGE = { edge: 16, gap: 12 }
const card = (screen: number, count = 6, fontScale = 1) => carouselCard({ screen, count, fontScale, ...PAGE })

describe('les cartes d un carrousel', () => {
  it('deux entières et un bout de la troisième sur un téléphone, une seule sur un tout petit', () => {
    expect([360, 375, 384, 411, 430].map((w) => card(w))).toEqual([142, 149, 154, 167, 177])
    expect(card(320)).toBe(256)
  })
  it('la suivante dépasse toujours, sans jamais se montrer en entier', () => {
    for (let screen = 300; screen <= 1100; screen++) {
      for (const fontScale of [0.85, 1, 1.3, 2]) {
        const step = card(screen, 20, fontScale) + PAGE.gap
        const seen = (screen - PAGE.edge) % step
        expect(seen).toBeGreaterThanOrEqual(30)
        expect(seen).toBeLessThan(step - PAGE.gap)
      }
    }
  })
  it('grandes polices : une carte large', () => {
    expect(card(411, 6, 1.5)).toBe(347)
  })
  it('deux pépites qui tiennent se partagent la page', () => {
    expect(card(375, 2)).toBe(165)
  })
})
