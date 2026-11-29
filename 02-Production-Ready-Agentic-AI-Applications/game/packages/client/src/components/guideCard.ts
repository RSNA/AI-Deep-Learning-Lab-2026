// Where the card of a tour or of the guided first build stands: beside the part of the screen it
// is about, never over it while there is room anywhere else. On a phone, upright or sideways, and
// on the small screens of a folding phone there is no room beside anything: the card docks at the
// foot of the screen as wide as the screen, or at its top when the foot would cover what the
// player has to press.
import { useLayoutEffect, useState, type RefObject } from 'react'
import type { Rect } from '../lib/inView.ts'

/** The space kept around the lit part. */
export const GUIDE_PAD = 6
const WIDE = 340
/** A card beside the lit part may be narrower than usual when the room there is narrow. */
const NARROWER = [290, 240]
export const GUIDE_EDGE = 12
const EDGE = GUIDE_EDGE
/** A docked card is never wider than this: a line of text stays readable. */
const DOCK_MAX = 720

type Size = { w: number; h: number }
/** The window, and where a card must end: the top of the tabs at the foot of a phone, or the foot of the window. */
export type GuideScreen = Size & { floor?: number }
export type CardPlace = { left: number; top: number; width: number; docked: boolean }

/** The size of the card as it was last drawn. The card is drawn again when it changes. */
export function useCardSize(card: RefObject<HTMLElement | null>, key: string): Size | null {
  const [size, setSize] = useState<Size | null>(null)
  useLayoutEffect(() => {
    const el = card.current
    if (!el) { setSize(null); return }
    const read = () => setSize((p) => (p && p.w === el.offsetWidth && p.h === el.offsetHeight ? p : { w: el.offsetWidth, h: el.offsetHeight }))
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [card, key])
  return size
}

/** A phone, upright or sideways, and the screens of a folding phone: the card docks at an edge. A laptop window never does. */
export function guideDocks(vw: Size): boolean {
  return vw.w < 640 || (vw.h < 640 && vw.w < 1024)
}

/** Where a card must end on the screen as it is now: above the tabs of a phone, unless a window lies over them. */
export function guideFloor(): number {
  const h = window.innerHeight
  if (document.querySelector('.scrim')) return h
  const tabs = [...document.querySelectorAll<HTMLElement>('.ptabs')].find((el) => el.getClientRects().length > 0)
  return tabs ? Math.min(h, tabs.getBoundingClientRect().top) : h
}

const area = (c: { left: number; top: number; width: number }, h: number, r: { l: number; t: number; r: number; b: number } | null) =>
  (r ? Math.max(0, Math.min(c.left + c.width, r.r) - Math.max(c.left, r.l)) * Math.max(0, Math.min(c.top + h, r.b) - Math.max(c.top, r.t)) : 0)

/**
 * The place of the card: right of the lit part, left of it, below or above, whichever has room.
 * With no room on any side it stands in the corner of the screen where it covers least of the
 * part. `rect` is null while nothing is lit: the card then stands at `rest`. `press` is what the
 * player has to press, when the step asks for a press: a card is never put on it while another
 * place is free of it.
 */
export function placeCard(rect: Rect | null, vw: GuideScreen, size: Size | null, rest: 'centre' | 'corner', press: Rect | null = null): CardPlace {
  const docked = guideDocks(vw)
  const floor = Math.min(vw.floor ?? vw.h, vw.h)
  const full = Math.min(docked ? DOCK_MAX : WIDE, vw.w - 2 * EDGE)
  // The height at another width, from the one that was drawn: the same words take as much area.
  const heightAt = (w: number) => (size ? Math.ceil(size.h * Math.max(1, size.w / w)) : 200)
  const low = (h: number) => floor - h - EDGE
  const clamp = (c: { left: number; top: number; width: number }): CardPlace => ({
    width: c.width, docked,
    left: Math.max(EDGE, Math.min(c.left, vw.w - c.width - EDGE)),
    top: Math.max(EDGE, Math.min(c.top, low(heightAt(c.width)))),
  })
  const ch = heightAt(full)
  const mid = (vw.w - full) / 2
  const r = rect && { l: rect.x - GUIDE_PAD, t: rect.y - GUIDE_PAD, r: rect.x + rect.w + GUIDE_PAD, b: rect.y + rect.h + GUIDE_PAD }
  const p = press && { l: press.x, t: press.y, r: press.x + press.w, b: press.y + press.h }
  // What a place costs: any part of what must be pressed weighs more than all of the lit part.
  const cost = (c: CardPlace) => area(c, ch, p) * 1e6 + area(c, ch, r)
  const best = (places: CardPlace[]) => places.reduce((a, c) => (cost(c) < cost(a) ? c : a))
  if (docked) {
    const foot = clamp({ left: mid, top: low(ch), width: full }), head = clamp({ left: mid, top: EDGE, width: full })
    if (!r && !p) return rest === 'centre' ? clamp({ left: mid, top: (floor - ch) / 2, width: full }) : foot
    return best([foot, head])
  }
  if (!r) return clamp(rest === 'centre' ? { left: mid, top: (vw.h - ch) / 2, width: full } : { left: vw.w - full - EDGE, top: low(ch), width: full })
  const beside = (room: number) => [full, ...NARROWER].find((w) => w <= full && room >= w + 2 * EDGE && heightAt(w) <= vw.h - 2 * EDGE)
  const right = beside(vw.w - r.r)
  if (right) return clamp({ left: r.r + EDGE, top: r.t, width: right })
  const left = beside(r.l)
  if (left) return clamp({ left: r.l - left - EDGE, top: r.t, width: left })
  if (floor - r.b >= ch + 2 * EDGE) return clamp({ left: r.l, top: r.b + EDGE, width: full })
  if (r.t >= ch + 2 * EDGE) return clamp({ left: r.l, top: r.t - ch - EDGE, width: full })
  // A part that fills the screen keeps its top in view: the low corners come first.
  return best([{ left: EDGE, top: low(ch) }, { left: vw.w - full - EDGE, top: low(ch) }, { left: EDGE, top: EDGE }, { left: vw.w - full - EDGE, top: EDGE }]
    .map((c) => clamp({ ...c, width: full })))
}
