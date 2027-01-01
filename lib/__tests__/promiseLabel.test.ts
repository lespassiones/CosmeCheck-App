import { promiseLabel } from '@/lib/history/promiseLabel'

describe('promiseLabel', () => {
  it('dit tout dès 360 de large', () => {
    for (const width of [360, 384, 411]) expect(promiseLabel(width, 1, false)).toBe('Analyser la promesse')
    expect(promiseLabel(360, 1, true)).toBe('Revoir sa promesse')
  })
  it('se raccourcit à 320 et en grandes polices', () => {
    expect(promiseLabel(320, 1, false)).toBe('Sa promesse')
    expect(promiseLabel(320, 1, true)).toBe('Sa promesse')
    expect(promiseLabel(384, 1.3, false)).toBe('Sa promesse')
  })
  it('laisse sa place à « Pas encore noté »', () => {
    expect(promiseLabel(360, 1, false, false)).toBe('Sa promesse')
    expect(promiseLabel(384, 1, false, false)).toBe('Analyser la promesse')
  })
})
