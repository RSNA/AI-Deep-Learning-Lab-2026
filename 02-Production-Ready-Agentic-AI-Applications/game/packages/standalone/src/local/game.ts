// One single-player game in the browser: its state, its clock and its one player. It does for
// the standalone game what a room of the server does for a session (engineering spec, sections
// 6.14 and 17): it stamps every command with game time, hands it to the engine, sends the views
// the engine marks as changed, and keeps the game in the storage of the browser.
import type { Pack } from '@lab02/content-schema'
import { advance, apply, createSession, project, soloCommand, type ApplyResult, type Outcome, type SessionState } from '@lab02/engine'
import { CLOSE, PHASES, PLAY_STAGES, PROTOCOL_VERSION, PhaseContent, PlayerCommand, PlayerServerMessage, phaseOfStage, type ErrorCode, type PhaseId, type SoloPaces, type StageId } from '@lab02/protocol'
import type { GameRecord, GameStorage } from './storage.ts'

export type Env = {
  pack: Pack
  storage: GameStorage
  /** The address of the site, for the links a view carries. */
  origin: string
  build: string
  /** Wall clock in ms. Nothing else in the standalone game reads the time. */
  wallNow: () => number
}

/** The player's end of a game: the socket the client holds. */
export type Wire = { send(msg: unknown): void; close(code: number): void }

/** `base` is the speed of the clock at 1× in the stage on screen: the scale is the speed of the player times it. */
type ClockState = { gameMs: number; running: boolean; scale: number; base: number; wallAt: number }
type AckRecord = { ok: boolean; error?: ErrorCode; data?: unknown }

export const SOLO_LABEL = 'Single player'
/** The stages at which the game to look at again is kept: a phase was scored, or the game is over. */
const REVIEW_STAGES: readonly StageId[] = ['planning.reveal', 'development.reveal', 'maintaining.reveal', 'winners', 'closed']
/** A changed game is written this long after its last write at the latest. */
const WRITE_EVERY_MS = 500
/** The clock of a running game is written this often, so that a closed tab loses two seconds at most. */
const CLOCK_EVERY_MS = 2000
/**
 * No tick for this long means the page was asleep (a phone that was put away, a laptop that
 * was closed). That time is not played. A tab in the background still ticks about once a
 * minute, so its game runs on, as it does with a server.
 */
const ASLEEP_MS = 90_000
const DEDUP_SIZE = 50

export class LocalGame {
  readonly code: string
  readonly token: string
  readonly playerId: string
  state: SessionState
  private clock: ClockState
  private wire: Wire | null = null
  private rec: GameRecord
  private dirty = false
  private lastWrite: number
  private lastClockWrite: number
  private lastClockSend = 0
  private lastTick: number
  private readonly dedup = new Map<string, AckRecord>()

  private constructor(private readonly env: Env, rec: GameRecord, state: SessionState) {
    this.rec = rec
    this.code = rec.code
    this.token = rec.token
    this.playerId = rec.playerId
    this.state = state
    const wall = env.wallNow()
    // A game comes back with its clock standing: it runs again when its player is connected.
    this.clock = { gameMs: rec.clock.gameMs, running: false, scale: rec.clock.scale, base: this.baseOf(state.stage), wallAt: wall }
    this.lastWrite = wall
    this.lastClockWrite = wall
    this.lastTick = wall
  }

  /** A new game for one practice. The caller has checked the name. */
  static create(env: Env, opts: { code: string; name: string; avatar: string | null; playerId: string; token: string; rejoinCode: string; paces?: SoloPaces | null }):
    { ok: true; game: LocalGame } | { ok: false; error: ErrorCode } {
    const state = createSession(env.pack, { code: opts.code, label: SOLO_LABEL, mode: 'rehearsal', kind: 'solo', nowMs: 0 })
    const res = apply(state, env.pack, { actor: 'system', type: 'join', payload: { playerId: opts.playerId, name: opts.name, avatar: opts.avatar, system: null } }, 0)
    if (!res.ok) return { ok: false, error: res.error }
    const rec: GameRecord = {
      code: opts.code, created: env.wallNow(), closed: null, stage: state.stage, name: state.players[opts.playerId]!.name,
      contentHash: env.pack.hash, playerId: opts.playerId, rejoinCode: opts.rejoinCode, token: opts.token,
      clock: { gameMs: 0, scale: 1 }, paces: opts.paces ?? null, bases: project.phaseBases(env.pack), state: JSON.stringify(state), card: null, review: null,
    }
    return { ok: true, game: new LocalGame(env, rec, state) }
  }

  /** A game as it was kept. Null when it was played on other content: its state no longer fits. */
  static restore(env: Env, rec: GameRecord): LocalGame | null {
    if (rec.contentHash !== env.pack.hash) return null
    let state: SessionState
    try { state = JSON.parse(rec.state) as SessionState } catch { return null }
    if (!state.players?.[rec.playerId]) return null
    const game = new LocalGame(env, { ...rec }, state)
    advance(state, env.pack, game.now())
    return game
  }

  get attached(): boolean {
    return this.wire !== null
  }

  // ----------------------------------------------------------------------------------------
  // Clock
  // ----------------------------------------------------------------------------------------
  now(): number {
    const c = this.clock
    return c.running ? c.gameMs + (this.env.wallNow() - c.wallAt) * c.scale : c.gameMs
  }

  private clockInfo() {
    return { gameMs: Math.round(this.now()), running: this.clock.running, scale: this.clock.scale, ...(this.rec.bases ? { base: this.clock.base } : {}) }
  }

  /** The speed of the clock at 1× in a stage: below 1 in a phase shorter than the longest one, and 1 out of the phases. */
  private baseOf(stage: StageId): number {
    const phase = phaseOfStage(stage)
    return phase && this.rec.bases ? this.rec.bases[phase] : 1
  }

  private setClock(running: boolean, scale = this.clock.scale, base = this.clock.base): void {
    this.clock = { gameMs: this.now(), running, scale, base, wallAt: this.env.wallNow() }
    this.dirty = true
    this.sendClock()
  }

  // ----------------------------------------------------------------------------------------
  // The tick: timers and persistence
  // ----------------------------------------------------------------------------------------
  tick(): void {
    const wall = this.env.wallNow()
    const gap = wall - this.lastTick
    this.lastTick = wall
    if (this.clock.running && gap > ASLEEP_MS) this.clock = { ...this.clock, wallAt: this.clock.wallAt + gap }
    if (!this.state.closed) this.handle(advance(this.state, this.env.pack, this.now()))
    if (this.clock.running && wall - this.lastClockWrite >= CLOCK_EVERY_MS) this.dirty = true
    if (wall - this.lastClockSend >= 5000) this.sendClock()
    if (this.dirty && wall - this.lastWrite >= WRITE_EVERY_MS) void this.persist()
  }

  /** Write the game to the storage of the browser. */
  persist(): Promise<void> {
    const wall = this.env.wallNow()
    this.rec = { ...this.rec, stage: this.state.stage, clock: { gameMs: this.now(), scale: this.clock.scale }, state: JSON.stringify(this.state) }
    this.dirty = false
    this.lastWrite = wall
    this.lastClockWrite = wall
    return this.env.storage.put(this.rec)
  }

  /** The record as it stands, for the lists of the start page. */
  record(): GameRecord {
    return this.rec
  }

  /** Act on what the engine returned: the view when it changed, what was said, the results. */
  private handle(out: Outcome): void {
    if (out.dirty === 'all' || out.dirty.length || out.events.length) this.dirty = true
    if (out.dirty === 'all' || out.dirty.includes(this.playerId)) this.sendView()
    let stageChanged = false
    let beat = false
    let pace: number | null = null
    const base = this.baseOf(this.state.stage)
    for (const ev of out.events) {
      switch (ev.kind) {
        case 'stage': {
          stageChanged = true
          // A phase that opens starts at the pace its player chose before the game. It is set
          // when the phase opens and never again, so the Speed buttons keep the last word.
          const phase = PLAY_STAGES.includes(ev.stage) ? phaseOfStage(ev.stage) : null
          if (phase && this.rec.paces) pace = this.rec.paces[phase]
          break
        }
        case 'beat':
          beat = true
          break
        case 'moment': {
          if (ev.playerId !== this.playerId || !this.wire) break
          const m = project.moment(this.state, this.env.pack, ev.playerId, ev.ref)
          if (m) this.send({ t: 'moment', moment: m })
          break
        }
        case 'closed':
          this.rec = { ...this.rec, closed: this.env.wallNow() }
          this.setClock(false)
          break
      }
    }
    // The speed of the player carries over from one stage to the next, and a phase that opens
    // takes its pace. The scale follows the base of the stage either way.
    if (!this.state.closed && (pace !== null || base !== this.clock.base)) {
      const scale = (pace ?? this.clock.scale / this.clock.base) * base
      if (scale !== this.clock.scale || base !== this.clock.base) this.setClock(this.clock.running, scale, base)
    }
    if (stageChanged) {
      this.keepResults()
      void this.persist()
      this.sendClock()
      this.sendStanding()
    } else if (beat) {
      this.sendStanding()
    }
  }

  /**
   * Keep the report card, and at a reveal the game to look at again, with the record. They
   * outlive the content: a game that was played on an older pack cannot be opened again, yet
   * its result can still be shown.
   */
  private keepResults(): void {
    const card = this.reportCard()
    if (!card) return
    this.rec = { ...this.rec, card: JSON.stringify(card) }
    if (!REVIEW_STAGES.includes(this.state.stage)) return
    const review = this.review()
    if (review) this.rec = { ...this.rec, review: JSON.stringify(review) }
  }

  // ----------------------------------------------------------------------------------------
  // What the player may see
  // ----------------------------------------------------------------------------------------
  private playerView() {
    return project.playerView(this.state, this.env.pack, this.playerId, this.rec.rejoinCode, this.rec.created)
  }

  /** The report card from the phases scored so far. Null before any. */
  reportCard() {
    if (!this.state.closedPhases.length) return null
    return project.reportCard(this.state, this.env.pack, this.playerId, this.rec.rejoinCode, this.rec.created)
  }

  /** The game to look at again. Null before a phase is scored. */
  review() {
    if (!this.state.closedPhases.length) return null
    const { pack, origin } = this.env
    return {
      ...project.reviewBase(this.state, pack, this.playerId, origin),
      ...project.reviewMine(this.state, pack, this.playerId, this.rec.rejoinCode, this.rec.created),
    }
  }

  /** The content of a phase that has opened, made for this player's board. */
  content(phase: string): { ok: true; content: PhaseContent } | { ok: false; status: number; error: string } {
    if (!(PHASES as readonly string[]).includes(phase)) return { ok: false, status: 404, error: 'not_found' }
    const ph = phase as PhaseId
    if (!this.state.opened.includes(ph)) return { ok: false, status: 403, error: 'not_open' }
    const { pack } = this.env
    const content = ph === 'planning' ? project.planningContent(this.state, pack, this.playerId)
      : ph === 'development' ? project.developmentContent(this.state, pack, this.playerId)
        : project.maintainingContent(this.state, pack, this.playerId)
    const checked = PhaseContent.safeParse(content)
    if (!checked.success) {
      console.error('lab02: content refused by its schema', phase, checked.error.issues[0]?.path.join('.'))
      return { ok: false, status: 500, error: 'internal' }
    }
    return { ok: true, content: checked.data }
  }

  // ----------------------------------------------------------------------------------------
  // Sending
  // ----------------------------------------------------------------------------------------
  /** Every message passes its strict schema first, as it does on the server. */
  private send(msg: unknown): void {
    if (!this.wire) return
    const r = PlayerServerMessage.safeParse(msg)
    if (!r.success) {
      console.error('lab02: message refused by its schema', (msg as { t: string }).t, r.error.issues[0]?.path.join('.'))
      return
    }
    this.wire.send(msg)
  }

  private sendView(): void {
    if (this.wire) this.send({ t: 'view', view: this.playerView() })
  }

  private sendStanding(): void {
    if (this.wire) this.send({ t: 'standing', standing: project.standing(this.state, this.env.pack, this.playerId) })
  }

  private sendClock(): void {
    this.lastClockSend = this.env.wallNow()
    if (this.wire) this.send({ t: 'clock', clock: project.clockView(this.state, this.env.pack, this.clockInfo()) })
  }

  // ----------------------------------------------------------------------------------------
  // The player comes and goes
  // ----------------------------------------------------------------------------------------
  attach(wire: Wire): void {
    const old = this.wire
    this.wire = wire
    if (old && old !== wire) {
      old.send({ t: 'superseded' })
      old.close(CLOSE.superseded)
    }
    this.lastTick = this.env.wallNow()
    // The clock of a single-player game stands still while its player is away (section 6.14).
    if (!this.clock.running && !this.state.closed) this.setClock(true)
    this.handle(advance(this.state, this.env.pack, this.now()))
    const { pack } = this.env
    this.send({
      t: 'welcome',
      protocol: PROTOCOL_VERSION,
      build: this.env.build,
      role: 'player',
      session: project.sessionInfo(this.state, pack, this.env.origin),
      system: project.systemPublic(this.state, pack, this.state.players[this.playerId]!.system),
      ladder: project.ladder(pack),
      art: project.packArt(pack),
      clock: project.clockView(this.state, pack, this.clockInfo()),
      view: this.playerView(),
    })
    this.sendStanding()
  }

  detach(wire: Wire): void {
    if (this.wire !== wire) return
    this.wire = null
    if (this.clock.running && !this.state.closed) {
      this.handle(advance(this.state, this.env.pack, this.now()))
      this.setClock(false)
    }
    void this.persist()
  }

  /** Another tab of this browser took the game: this one lets go of it. */
  async supersede(): Promise<void> {
    const wire = this.wire
    if (wire) {
      wire.send({ t: 'superseded' })
      this.detach(wire)
      wire.close(CLOSE.superseded)
    }
    await this.persist()
  }

  // ----------------------------------------------------------------------------------------
  // Commands
  // ----------------------------------------------------------------------------------------
  command(cid: string, type: string, payload: unknown): void {
    const ack = (r: AckRecord) => this.send({ t: 'ack', cid, ok: r.ok, ...(r.error ? { error: r.error } : {}), ...(r.data ? { data: r.data } : {}) })
    const seen = this.dedup.get(cid)
    if (seen) return ack(seen)
    const parsed = PlayerCommand.safeParse({ type, payload })
    if (!parsed.success) return ack({ ok: false, error: 'bad_message' })
    const { pack } = this.env
    const now = this.now()
    this.handle(advance(this.state, pack, now))
    // The speed of the game is the scale of its clock. The engine counts in game time and never
    // sees the scale, so a faster or slower game is scored like any other.
    if (parsed.data.type === 'solo.speed') {
      if (this.state.closed) return ack({ ok: false, error: 'wrong_stage' })
      const { speed } = parsed.data.payload
      if (speed * this.clock.base !== this.clock.scale) this.setClock(this.clock.running, speed * this.clock.base)
      return ack({ ok: true })
    }
    // The player moves the game on (section 6.14). Each of those commands is applied as the
    // facilitator's command it stands for.
    let res: ApplyResult
    let moved = false
    if (type.startsWith('solo.')) {
      const mapped = soloCommand(this.state, pack, type, parsed.data.payload)
      if (typeof mapped === 'string') return ack({ ok: false, error: mapped })
      res = apply(this.state, pack, { actor: 'host', type: mapped.type, payload: mapped.payload }, now)
      moved = true
    } else {
      res = apply(this.state, pack, { actor: 'player', playerId: this.playerId, type, payload: parsed.data.payload }, now)
    }
    const rec: AckRecord = res.ok ? { ok: true } : { ok: false, error: res.error, ...(res.data ? { data: res.data } : {}) }
    if (res.ok) {
      this.dedup.set(cid, rec)
      if (this.dedup.size > DEDUP_SIZE) this.dedup.delete(this.dedup.keys().next().value!)
    }
    ack(rec)
    if (res.ok) {
      this.handle(res)
      if (moved) this.sendClock()
    }
  }
}
