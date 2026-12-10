// The countdown. A browser counts down from the last clock message and never trusts its own
// wall clock against the server's (engineering spec, section 7.4).
import { useEffect, useState } from 'react'
import type { Clock } from '@lab02/protocol'

export type ClockRef = { clock: Clock; at: number }

export function gameNow(c: ClockRef, perfNow = performance.now()): number {
  return c.clock.running ? c.clock.gameMs + (perfNow - c.at) * c.clock.scale : c.clock.gameMs
}

/**
 * The speed of the clock at 1× in the stage on screen. It is 1 but in a game of the standalone
 * site, where every phase runs as long as the longest one and a shorter phase runs its clock
 * slower (section 17.1). Countdowns divide game time by it, so at 1× they count real seconds.
 */
export function baseOf(c: ClockRef | null): number {
  return c?.clock.base ?? 1
}

/** The speed of the player: 1× is the pace every phase has at first. */
export function speedOf(c: ClockRef | null): number {
  return c ? c.clock.scale / baseOf(c) : 1
}

/** Seconds left in the timed stage, or in the host's guide for an untimed one. */
export function secondsLeft(c: ClockRef | null, guide = false): number | null {
  if (!c) return null
  const end = guide ? c.clock.stageEndsAtMs ?? c.clock.guideEndsAtMs : c.clock.stageEndsAtMs
  if (end === null) return null
  return Math.max(0, (end - gameNow(c)) / 1000 / baseOf(c))
}

/** The timer of a timed stage stands at zero: in a single-player game the phase then waits for its player. */
export function timeIsUp(c: ClockRef | null): boolean {
  return secondsLeft(c) === 0
}

export function useTick(ms = 250): number {
  const [n, setN] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setN((x) => x + 1), ms)
    return () => clearInterval(id)
  }, [ms])
  return n
}

export function fmt(seconds: number | null): string {
  if (seconds === null) return '--:--'
  const s = Math.ceil(seconds)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** A speed of the clock as the game writes it: ¼×, ½×, 1×, 2×, 4×. */
export function speedLabel(x: number): string {
  return `${x === 0.25 ? '¼' : x === 0.5 ? '½' : String(x)}×`
}

/** Minutes to the nearest quarter, as a person writes them: 5¼, 10½, 42. */
export function minutesText(seconds: number): string {
  const q = Math.round((seconds / 60) * 4) / 4
  const whole = Math.floor(q)
  const part = ['', '¼', '½', '¾'][Math.round((q - whole) * 4)]!
  return whole === 0 && part ? part : `${whole}${part}`
}
