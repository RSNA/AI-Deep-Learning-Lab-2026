// Where the card of a tour or of the guided first build stands (components/guideCard.ts): beside
// the lit part on a laptop, docked at the foot or the head of a phone, and never on what the
// player has to press while another place is free of it.
import { describe, expect, it } from 'vitest'
import { guideDocks, placeCard } from '../src/components/guideCard.ts'

const size = { w: 366, h: 200 }
const over = (c: { left: number; top: number; width: number }, h: number, r: { x: number; y: number; w: number; h: number }) =>
  Math.max(0, Math.min(c.left + c.width, r.x + r.w) - Math.max(c.left, r.x)) * Math.max(0, Math.min(c.top + h, r.y + r.h) - Math.max(c.top, r.y))

describe('the card of a guide', () => {
  it('docks on a phone, upright or sideways, and on a folding phone, and never in a laptop window', () => {
    expect(guideDocks({ w: 390, h: 664 })).toBe(true)
    expect(guideDocks({ w: 844, h: 390 })).toBe(true)
    expect(guideDocks({ w: 466, h: 598 })).toBe(true)
    expect(guideDocks({ w: 890, h: 546 })).toBe(true)
    expect(guideDocks({ w: 820, h: 1180 })).toBe(false)
    expect(guideDocks({ w: 1280, h: 590 })).toBe(false)
    expect(guideDocks({ w: 1366, h: 620 })).toBe(false)
  })

  it('stands at the foot of a phone, above the tabs, as wide as the screen', () => {
    const c = placeCard({ x: 0, y: 120, w: 390, h: 60 }, { w: 390, h: 664, floor: 602 }, size, 'corner')
    expect(c.docked).toBe(true)
    expect(c.width).toBe(366)
    expect(c.top + size.h).toBeLessThanOrEqual(602 - 12)
    expect(c.top).toBeGreaterThan(300)
  })

  it('goes to the head of the screen when the foot would lie on what must be pressed', () => {
    const press = { x: 280, y: 470, w: 90, h: 44 }
    const c = placeCard({ x: 0, y: 460, w: 390, h: 64 }, { w: 390, h: 664, floor: 602 }, size, 'corner', press)
    expect(c.top).toBe(12)
    expect(over(c, size.h, press)).toBe(0)
  })

  it('keeps off what must be pressed on a laptop too, when no side of the lit part has room', () => {
    // The lit part fills the window; the press is in the low right corner, where the card would stand first.
    const press = { x: 900, y: 500, w: 300, h: 80 }
    const c = placeCard({ x: 0, y: 0, w: 1280, h: 720 }, { w: 1280, h: 720 }, { w: 340, h: 220 }, 'corner', press)
    expect(c.docked).toBe(false)
    expect(over(c, 220, press)).toBe(0)
  })

  it('stands beside the lit part on a laptop as before', () => {
    const c = placeCard({ x: 20, y: 100, w: 240, h: 300 }, { w: 1280, h: 720 }, { w: 340, h: 220 }, 'centre')
    expect(c.left).toBe(20 + 240 + 6 + 12)
    expect(c.top).toBe(100 - 6)
    expect(c.width).toBe(340)
  })
})
