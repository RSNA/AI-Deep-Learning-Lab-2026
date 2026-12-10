// The server of the standalone game, inside the browser (engineering spec, section 17). The
// client asks it what it asks the real server, through the two seams of the protocol package:
// `playerApi` takes its `fetch`, and `GameConnection` takes its `WebSocket`. It knows one kind
// of game, the single-player game, and nothing of sessions, facilitators or projectors.
import type { Pack } from '@lab02/content-schema'
import { checkName, project } from '@lab02/engine'
import {
  CLOSE, CODE_ALPHABET, CODE_LENGTH, CmdEnvelope, Hello, ReportCard, ResultBody, ResultsBody, Review, SoloBody, normalizeCode,
  type GameSummary, type JoinResult, type OpenSession,
} from '@lab02/protocol'
import { LocalGame, SOLO_LABEL, type Env, type Wire } from './game.ts'
import type { GameRecord, GameStorage } from './storage.ts'

/** The games a browser keeps. The oldest go when there are more. */
const KEEP_GAMES = 40
/** How long a tab waits for another tab to let go of a game before it takes it. */
const CLAIM_WAIT_MS = 150

/** What tabs of one browser tell each other, so that a game is played in one tab at a time. */
export type Channel = {
  postMessage(msg: unknown): void
  onmessage: ((ev: { data: unknown }) => void) | null
}
type ChannelMsg = { t: 'claim'; code: string; from: string } | { t: 'released'; code: string; to: string }

/**
 * The result of a practice in a session that once ran on a server, kept as a file of the site
 * so that its report card and its phases can still be looked at (`scripts/standalone-pack.ts`
 * writes the files). Nothing of it can be played.
 */
export type KeptGame = {
  summary: { session: string; label: string; startedAtMs: number; name: string }
  card: unknown
  review: unknown
}

/** The name of the file that keeps a result: only who knows both codes can ask for it. */
export async function keptKey(session: string, rejoinCode: string): Promise<string> {
  const text = new TextEncoder().encode(`${normalizeCode(session)}:${normalizeCode(rejoinCode)}`)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', text))
  return [...hash.slice(0, 20)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export type LocalOptions = {
  pack: Pack
  storage: GameStorage
  origin: string
  build: string
  wallNow?: () => number
  tickMs?: number
  channel?: Channel | null
  /** Reads a kept result by its key, or null when the site keeps none by that key. Without it the site keeps no such results. */
  kept?: (key: string) => Promise<unknown>
}

type SocketEvents = {
  onopen: ((ev: unknown) => void) | null
  onmessage: ((ev: { data: unknown }) => void) | null
  onclose: ((ev: { code: number }) => void) | null
  onerror: ((ev: unknown) => void) | null
}

function randomInt(n: number): number {
  const buf = new Uint32Array(1)
  // Without bias: values above the largest multiple of n are drawn again.
  const limit = Math.floor(0x1_0000_0000 / n) * n
  for (;;) {
    crypto.getRandomValues(buf)
    if (buf[0]! < limit) return buf[0]! % n
  }
}
function newCode(): string {
  let out = ''
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]
  return out
}
function newHex(bytes: number): string {
  const buf = new Uint8Array(bytes)
  crypto.getRandomValues(buf)
  return [...buf].map((b) => b.toString(16).padStart(2, '0')).join('')
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
const bad = (status: number, error: string): Response => json(status, { error })

export class LocalServer {
  private readonly env: Env
  /** The games that are being played in this tab. A game leaves the memory when its player does. */
  private readonly live = new Map<string, LocalGame>()
  private readonly tickMs: number
  private timer: ReturnType<typeof setInterval> | null = null
  private readonly channel: Channel | null
  private readonly tab = newHex(6)
  private readonly waiting = new Map<string, () => void>()
  private readonly readKept: LocalOptions['kept']
  private readonly keptSeen = new Map<string, KeptGame | null>()

  constructor(opts: LocalOptions) {
    this.env = { pack: opts.pack, storage: opts.storage, origin: opts.origin.replace(/\/$/, ''), build: opts.build, wallNow: opts.wallNow ?? (() => Date.now()) }
    this.tickMs = opts.tickMs ?? 250
    this.channel = opts.channel ?? null
    this.readKept = opts.kept
    if (this.channel) this.channel.onmessage = (ev) => void this.heard(ev.data as ChannelMsg)
  }

  /** Whether this site keeps results of sessions that ran on a server. */
  get sessions(): boolean {
    return this.readKept !== undefined
  }

  /** Whether the browser keeps the games after the tab is closed. */
  get durable(): boolean {
    return this.env.storage.durable
  }

  // ----------------------------------------------------------------------------------------
  // Games in memory
  // ----------------------------------------------------------------------------------------
  private startTicking(): void {
    if (this.timer) return
    this.timer = setInterval(() => {
      let any = false
      for (const g of this.live.values()) if (g.attached) { any = true; g.tick() }
      if (!any && this.timer) { clearInterval(this.timer); this.timer = null }
    }, this.tickMs)
  }

  /** The player of a game has gone: it was written, and it leaves the memory. */
  private left(game: LocalGame | null): void {
    if (game && !game.attached && this.live.get(game.code) === game) this.live.delete(game.code)
  }

  /** Write every game in memory now: the page is about to be hidden or closed. */
  flush(): void {
    for (const g of this.live.values()) void g.persist()
  }

  /** Stop the clock of this server and forget its games. For tests. */
  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    await Promise.all([...this.live.values()].map((g) => g.persist()))
    this.live.clear()
  }

  /** Another tab asks for a game: this one writes it, lets go of it, and says so. */
  private async heard(msg: ChannelMsg): Promise<void> {
    if (!msg || typeof msg !== 'object') return
    if (msg.t === 'released' && msg.to === this.tab) { this.waiting.get(msg.code)?.(); return }
    if (msg.t !== 'claim' || msg.from === this.tab) return
    const game = this.live.get(msg.code)
    if (!game) return
    this.live.delete(msg.code)
    await game.supersede()
    this.channel?.postMessage({ t: 'released', code: msg.code, to: msg.from } satisfies ChannelMsg)
  }

  /** Tell the other tabs that this one plays the game now, and give them a moment to write it. */
  private claim(code: string): Promise<void> {
    if (!this.channel) return Promise.resolve()
    return new Promise((resolve) => {
      const done = () => { clearTimeout(timer); this.waiting.delete(code); resolve() }
      const timer = setTimeout(done, CLAIM_WAIT_MS)
      this.waiting.set(code, done)
      this.channel!.postMessage({ t: 'claim', code, from: this.tab } satisfies ChannelMsg)
    })
  }

  /** The game of a token, in memory and ready for its player. */
  private async wake(token: string): Promise<LocalGame | 'unauthorized' | 'ended'> {
    for (const g of this.live.values()) if (g.token === token) return g.state.closed ? 'ended' : g
    const first = await this.env.storage.byToken(token)
    if (!first) return 'unauthorized'
    await this.claim(first.code)
    const rec = await this.env.storage.get(first.code)
    if (!rec || rec.token !== token) return 'unauthorized'
    if (rec.closed !== null) return 'ended'
    const game = LocalGame.restore(this.env, rec)
    if (!game || game.state.closed) return 'ended'
    this.live.set(game.code, game)
    return game
  }

  // ----------------------------------------------------------------------------------------
  // What `playerApi` asks
  // ----------------------------------------------------------------------------------------
  readonly fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, 'http://local')
    const method = (init?.method ?? 'GET').toUpperCase()
    const path = url.pathname
    let body: unknown = null
    if (typeof init?.body === 'string') { try { body = JSON.parse(init.body) } catch { return bad(400, 'bad_message') } }
    try {
      if (method === 'GET' && path === '/api/open') return json(200, this.open())
      if (method === 'POST' && path === '/api/solo') return await this.solo(body)
      if (method === 'POST' && path === '/api/results') return await this.results(body)
      if (method === 'POST' && path === '/api/result') return await this.result(body)
      if (method === 'POST' && path === '/api/review') return await this.review(body)
      const content = /^\/api\/content\/([a-z]+)$/.exec(path)
      if (method === 'GET' && content) return await this.content(new Headers(init?.headers).get('authorization'), content[1]!)
      // Sessions with a facilitator do not exist here.
      if (path.startsWith('/api/session/') || path.startsWith('/api/board/') || path === '/api/join' || path === '/api/rejoin') return bad(404, 'unknown_session')
      return bad(404, 'not_found')
    } catch (err) {
      console.error('lab02: request failed', path, err)
      return bad(500, 'internal')
    }
  }) as typeof fetch

  private open(): OpenSession {
    const { game } = this.env.pack
    const rule = game.join.practice_name
    return { session: null, solo: true, soloPasscode: false, title: game.game.title, nameRule: { min: rule.min_chars, max: rule.max_chars }, phases: project.phasePlan(this.env.pack) }
  }

  private async solo(raw: unknown): Promise<Response> {
    const body = SoloBody.safeParse(raw)
    if (!body.success) return bad(400, 'bad_message')
    const { pack, storage } = this.env
    const named = checkName(body.data.name, pack.game.join.practice_name, () => false)
    if (!named.ok) return bad(400, named.error)
    const all = await storage.all()
    const taken = new Set(all.map((g) => g.code))
    let code = newCode()
    while (taken.has(code)) code = newCode()
    const made = LocalGame.create(this.env, { code, name: named.name, avatar: body.data.avatar ?? null, playerId: `p${newHex(6)}`, token: newHex(32), rejoinCode: newCode(), paces: body.data.paces ?? null })
    if (!made.ok) return bad(400, made.error)
    await made.game.persist()
    // The oldest games make room. A game that is still open goes last.
    const old = all.sort((a, b) => Number(a.closed === null) - Number(b.closed === null) || a.created - b.created)
    for (const g of old.slice(0, Math.max(0, all.length + 1 - KEEP_GAMES))) await storage.delete(g.code)
    const rec = made.game.record()
    return json(200, { playerId: rec.playerId, token: rec.token, rejoinCode: rec.rejoinCode, session: code } satisfies JoinResult)
  }

  /** The record a browser asks for by the code of its game and the code of its practice. */
  private async kept(session: string, rejoinCode: string): Promise<GameRecord | null> {
    const code = normalizeCode(session)
    const rec = this.live.get(code)?.record() ?? await this.env.storage.get(code)
    return rec && rec.rejoinCode === normalizeCode(rejoinCode) ? rec : null
  }

  /** The result of a practice in a session that ran on a server, when the site keeps it. */
  private async keptSession(session: string, rejoinCode: string): Promise<KeptGame | null> {
    if (!this.readKept) return null
    const code = normalizeCode(session)
    const rejoin = normalizeCode(rejoinCode)
    if (!/^[A-Z0-9]{4,8}$/.test(code) || !/^[A-Z0-9]{4,8}$/.test(rejoin)) return null
    const key = await keptKey(code, rejoin)
    const seen = this.keptSeen.get(key)
    if (seen !== undefined) return seen
    let game: KeptGame | null = null
    try {
      const raw = (await this.readKept(key)) as KeptGame | null
      if (raw && typeof raw === 'object' && raw.summary?.session === code) game = raw
    } catch { /* the file is not there, or the connection failed: no result */ }
    this.keptSeen.set(key, game)
    return game
  }

  private cardOf(rec: GameRecord): ReportCard | null {
    const live = this.live.get(rec.code)
    let card: unknown = live ? live.reportCard() : null
    if (!live && rec.card) { try { card = JSON.parse(rec.card) } catch { card = null } }
    const checked = ReportCard.safeParse(card)
    if (card && !checked.success) console.error('lab02: report card refused by its schema', checked.error.issues[0]?.path.join('.'))
    return checked.success ? checked.data : null
  }

  private async results(raw: unknown): Promise<Response> {
    const body = ResultsBody.safeParse(raw)
    if (!body.success) return bad(400, 'bad_message')
    const games: GameSummary[] = []
    for (const g of body.data.games) {
      const rec = await this.kept(g.session, g.rejoinCode)
      if (!rec) {
        const old = await this.keptSession(g.session, g.rejoinCode)
        const card = ReportCard.safeParse(old?.card)
        if (old) games.push({
          session: old.summary.session, label: old.summary.label, kind: 'multi', startedAtMs: old.summary.startedAtMs,
          open: false, stage: 'closed', name: old.summary.name, card: card.success ? card.data : null, review: Review.safeParse(old.review).success,
        })
        continue
      }
      const live = this.live.get(rec.code)
      games.push({
        session: rec.code, label: SOLO_LABEL, kind: 'solo', startedAtMs: rec.created,
        // Open: its practice can go back in, unless the content changed since.
        open: rec.closed === null && rec.contentHash === this.env.pack.hash,
        stage: live ? live.state.stage : rec.closed !== null ? 'closed' : rec.stage,
        name: rec.name,
        card: this.cardOf(rec),
        review: live ? live.state.closedPhases.length > 0 : rec.review !== null,
      })
    }
    return json(200, { games })
  }

  private async result(raw: unknown): Promise<Response> {
    const body = ResultBody.safeParse(raw)
    if (!body.success) return bad(400, 'bad_message')
    const rec = await this.kept(body.data.session, body.data.rejoinCode)
    let card = rec ? this.cardOf(rec) : null
    if (!rec) {
      const old = ReportCard.safeParse((await this.keptSession(body.data.session, body.data.rejoinCode))?.card)
      if (old.success) card = old.data
    }
    return card ? json(200, { card }) : bad(404, 'not_found')
  }

  private async review(raw: unknown): Promise<Response> {
    const body = ResultBody.safeParse(raw)
    if (!body.success) return bad(400, 'bad_message')
    const rec = await this.kept(body.data.session, body.data.rejoinCode)
    if (!rec) {
      const old = await this.keptSession(body.data.session, body.data.rejoinCode)
      const review = Review.safeParse(old?.review)
      if (!review.success) return bad(404, 'not_found')
      const card = ReportCard.safeParse(old!.card)
      return json(200, { card: card.success ? card.data : null, review: review.data })
    }
    const live = this.live.get(rec.code)
    let review: unknown = live ? live.review() : null
    if (!live && rec.review) { try { review = JSON.parse(rec.review) } catch { review = null } }
    const checked = Review.safeParse(review)
    if (review && !checked.success) console.error('lab02: review refused by its schema', checked.error.issues[0]?.path.join('.'))
    if (!checked.success) return bad(404, 'not_found')
    return json(200, { card: this.cardOf(rec), review: checked.data })
  }

  private async content(authorization: string | null, phase: string): Promise<Response> {
    const token = authorization?.startsWith('Bearer ') ? authorization.slice(7).trim() : null
    if (!token) return bad(401, 'unauthorized')
    let game = [...this.live.values()].find((g) => g.token === token) ?? null
    if (!game) {
      const rec = await this.env.storage.byToken(token)
      if (!rec) return bad(401, 'unauthorized')
      game = LocalGame.restore(this.env, rec)
      if (!game) return bad(404, 'not_found')
    }
    const r = game.content(phase)
    return r.ok ? json(200, r.content) : bad(r.status, r.error)
  }

  // ----------------------------------------------------------------------------------------
  // What `GameConnection` asks: a socket that ends here
  // ----------------------------------------------------------------------------------------
  /** The `WebSocket` of this server. Its address is not read: the hello names the game. */
  readonly WebSocket: new (url: string) => SocketEvents & { readyState: number; send(data: string): void; close(code?: number, reason?: string): void } = (() => {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const server = this
    return class LocalSocket implements SocketEvents {
      readyState = 0
      onopen: SocketEvents['onopen'] = null
      onmessage: SocketEvents['onmessage'] = null
      onclose: SocketEvents['onclose'] = null
      onerror: SocketEvents['onerror'] = null
      private game: LocalGame | null = null
      /** What the client sent is handled in order: the hello reads the storage, and a command waits for it. */
      private inbound: Promise<void> = Promise.resolve()
      private readonly outbound: ({ data: string } | { close: number })[] = []
      private pumping = false
      private readonly wire: Wire = {
        send: (msg) => this.push({ data: JSON.stringify(msg) }),
        close: (code) => this.end(code),
      }

      constructor(_url: string) {
        setTimeout(() => {
          if (this.readyState !== 0) return
          this.readyState = 1
          this.onopen?.({})
        }, 0)
      }

      /** Messages reach the client after the code that caused them has returned, as from a network. */
      private push(item: { data: string } | { close: number }): void {
        this.outbound.push(item)
        if (this.pumping) return
        this.pumping = true
        queueMicrotask(() => {
          this.pumping = false
          for (const it of this.outbound.splice(0)) {
            if ('data' in it) this.onmessage?.({ data: it.data })
            else this.onclose?.({ code: it.close })
          }
        })
      }

      /** The server's side closes the socket. */
      private end(code: number): void {
        if (this.readyState === 3) return
        this.readyState = 3
        this.game?.detach(this.wire)
        server.left(this.game)
        this.game = null
        this.push({ close: code })
      }

      send(data: string): void {
        this.inbound = this.inbound.then(() => this.receive(data)).catch((err) => console.error('lab02: socket', err))
      }

      private async receive(data: string): Promise<void> {
        if (this.readyState !== 1) return
        let msg: unknown
        try { msg = JSON.parse(data) } catch { return this.end(1007) }
        if (!this.game) {
          const hello = Hello.safeParse(msg)
          if (!hello.success) return this.end(1008)
          const game = await server.wake(hello.data.token)
          if (this.readyState !== 1) return
          if (game === 'unauthorized') { this.wire.send({ t: 'error', error: 'unauthorized' }); return this.end(CLOSE.unauthorized) }
          if (game === 'ended') { this.wire.send({ t: 'error', error: 'unknown_session' }); return this.end(CLOSE.closed) }
          this.game = game
          game.attach(this.wire)
          server.startTicking()
          return
        }
        const env = CmdEnvelope.safeParse(msg)
        if (!env.success) return this.wire.send({ t: 'error', error: 'bad_message' })
        this.game.command(env.data.cid, env.data.type, env.data.payload)
      }

      /** The client closes the socket. */
      close(code = 1000): void {
        if (this.readyState === 3) return
        this.readyState = 3
        this.game?.detach(this.wire)
        server.left(this.game)
        this.game = null
        this.outbound.length = 0
        setTimeout(() => this.onclose?.({ code }), 0)
      }
    }
  })()
}
