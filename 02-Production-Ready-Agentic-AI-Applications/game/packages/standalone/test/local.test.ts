// The server of the standalone game (engineering spec, section 17), driven the way the browser
// drives it: `playerApi` on its `fetch` and `GameConnection` on its `WebSocket`. The bots are
// the ones that play against the real server.
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { loadPack, type Pack } from '@lab02/content-schema'
import { GameConnection, Review, playerApi, type ConnStatus, type GameSummary, type PlayerView } from '@lab02/protocol'
import { LocalServer, keptKey, type Channel, type KeptGame } from '../src/local/server.ts'
import { memoryStorage, type GameStorage } from '../src/local/storage.ts'

const DEMO = fileURLToPath(new URL('../../../content-demo', import.meta.url))
const loaded = loadPack(DEMO)
if (!loaded.ok) throw new Error('the demo pack does not load')
const pack: Pack = loaded.pack

type Bot = { conn: GameConnection; token: string; rejoinCode: string; session: string; stage: string | null; view: PlayerView | null; status: ConnStatus; seen: string[] }
type Srv = { server: LocalServer; api: ReturnType<typeof playerApi>; storage: GameStorage; wall: { now: number } }

const cleanups: (() => Promise<void> | void)[] = []
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c()
})

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function until(cond: () => boolean, ms = 5000, what = 'condition'): Promise<void> {
  const t0 = Date.now()
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`)
    await sleep(5)
  }
}

/** A browser tab: a server of its own on the storage of the browser. `wall` is its clock. */
function tab(storage: GameStorage = memoryStorage(), opts: { channel?: Channel; wall?: { now: number }; kept?: (key: string) => Promise<unknown> } = {}): Srv {
  const wall = opts.wall ?? { now: 0 }
  const server = new LocalServer({ pack, storage, origin: 'https://game.example', build: 'test', tickMs: 10, channel: opts.channel ?? null, ...(opts.wall ? { wallNow: () => wall.now } : {}), ...(opts.kept ? { kept: opts.kept } : {}) })
  cleanups.push(() => server.stop())
  return { server, api: playerApi('', server.fetch), storage, wall }
}

function attach(srv: Srv, r: { token: string; rejoinCode: string; session: string }): Bot {
  const conn = new GameConnection({ url: 'local', token: r.token, build: 'test', WebSocketImpl: srv.server.WebSocket, minDelayMs: 5, maxDelayMs: 20 })
  const bot: Bot = { conn, token: r.token, rejoinCode: r.rejoinCode, session: r.session, stage: null, view: null, status: 'connecting', seen: [] }
  conn.on('*', (m) => {
    bot.seen.push(m.t)
    const v = (m as { view?: PlayerView }).view
    if ((m.t === 'welcome' || m.t === 'view') && v) { bot.view = v; bot.stage = v.stage }
  })
  conn.onStatus((s) => { bot.status = s })
  cleanups.push(() => conn.close())
  return bot
}

async function start(srv: Srv, name: string): Promise<Bot> {
  const r = await srv.api.solo({ name })
  if (!r.ok) throw new Error(`refused: ${r.error}`)
  const bot = attach(srv, r.data)
  await until(() => bot.stage !== null, 5000, 'welcome')
  return bot
}

/** The player moves the game on until `stage`: through the slides, and out of each phase at once. */
async function moveTo(bot: Bot, stage: string): Promise<void> {
  for (let i = 0; i < 80 && bot.stage !== stage; i++) {
    const s = bot.view!.solo!
    const before = `${bot.stage}:${bot.view!.slide?.index ?? ''}`
    const type = s.timed ? 'solo.end_now' : s.slide && !s.slide.last ? 'solo.slide' : 'solo.next'
    const r = await bot.conn.command(type, type === 'solo.slide' ? { delta: 1 } : {})
    if (!r.ok) throw new Error(`${type} refused at ${bot.stage}: ${r.error}`)
    await until(() => `${bot.stage}:${bot.view!.slide?.index ?? ''}` !== before, 5000, `leaving ${before}`)
  }
  expect(bot.stage).toBe(stage)
}

/** Two ends of a channel between two tabs of one browser. */
function channels(): [Channel, Channel] {
  const a: Channel = { onmessage: null, postMessage: (msg) => { setTimeout(() => b.onmessage?.({ data: msg }), 0) } }
  const b: Channel = { onmessage: null, postMessage: (msg) => { setTimeout(() => a.onmessage?.({ data: msg }), 0) } }
  return [a, b]
}

describe('the server inside the browser', () => {
  it('offers a single-player game to anyone, with no passcode, and knows no session with a facilitator', async () => {
    const srv = tab()
    const open = await srv.api.open()
    expect(open.ok && open.data).toMatchObject({ session: null, solo: true, soloPasscode: false })
    expect(await srv.api.session('ABC234')).toMatchObject({ ok: false, status: 404, error: 'unknown_session' })
    expect(await srv.api.join({ code: 'ABC234', name: 'A Stranger' })).toMatchObject({ ok: false, status: 404 })
    expect(await srv.api.rejoin({ code: 'ABC234', rejoinCode: 'ABCDEF' })).toMatchObject({ ok: false, status: 404 })
    expect(await srv.api.board('ABC234')).toMatchObject({ ok: false, status: 404 })
    expect((await srv.server.fetch('/api/host/sessions')).status).toBe(404)
  })

  it('refuses a name the pack refuses, and a socket with a token it never gave', async () => {
    const srv = tab()
    expect(await srv.api.solo({ name: 'ab' })).toMatchObject({ ok: false, status: 400, error: 'name_invalid' })
    const stranger = attach(srv, { token: 'not-a-token-of-this-browser', rejoinCode: 'ABCDEF', session: 'ABC234' })
    await until(() => stranger.status === 'unauthorized', 5000, 'the socket is refused')
    expect(await srv.api.content('not-a-token-of-this-browser', 'planning')).toMatchObject({ ok: false, status: 401 })
  })

  it('plays a whole game from the lobby to the report card, and keeps what the result page asks for', async () => {
    const srv = tab()
    const bot = await start(srv, 'Alone Branch')
    expect(bot.view!.solo).toEqual({ next: 'intro', timed: false, slide: null })
    expect((await bot.conn.command('solo.end_now')).error).toBe('wrong_stage')
    expect(await srv.api.content(bot.token, 'planning')).toMatchObject({ ok: false, status: 403, error: 'not_open' })

    await moveTo(bot, 'planning.play')
    expect(bot.view!.solo).toEqual({ next: null, timed: true, slide: null })
    expect((await bot.conn.command('solo.next')).error).toBe('wrong_stage')
    const content = await srv.api.content(bot.token, 'planning')
    expect(content.ok && content.data.phase).toBe('planning')
    const inv = (content as { data: { investigations: { id: string }[] } }).data.investigations[0]!.id
    expect((await bot.conn.command('planning.investigate', { id: inv })).ok).toBe(true)
    expect((await bot.conn.command('planning.investigate', { id: 'no-such-thing' })).ok).toBe(false)
    expect((await bot.conn.command('planning.fly', {})).error).toBe('bad_message')

    // Before a phase is scored the list names the game as open, with no card.
    const early = await srv.api.results({ games: [{ session: bot.session, rejoinCode: bot.rejoinCode }] })
    expect((early as { data: { games: GameSummary[] } }).data.games[0]).toMatchObject({ kind: 'solo', open: true, stage: 'planning.play', name: 'Alone Branch', card: null, review: false })
    expect(await srv.api.result({ session: bot.session, rejoinCode: bot.rejoinCode })).toMatchObject({ ok: false, status: 404 })

    await moveTo(bot, 'winners')
    expect(bot.view!.reportCard?.final).toBe(true)
    expect(bot.view!.solo).toEqual({ next: 'closed', timed: false, slide: null })
    expect((await bot.conn.command('solo.next')).ok).toBe(true)
    await until(() => bot.stage === 'closed', 5000, 'the game ends')
    // Every message passed its schema: none was dropped on the way.
    expect(bot.seen).toContain('standing')
    expect(bot.seen).toContain('clock')

    const kept = await srv.api.results({ games: [{ session: bot.session, rejoinCode: bot.rejoinCode }, { session: 'NOPE12', rejoinCode: 'ABCDEF' }, { session: bot.session, rejoinCode: 'WRONG2' }] })
    const games = (kept as { data: { games: GameSummary[] } }).data.games
    expect(games).toHaveLength(1)
    expect(games[0]).toMatchObject({ session: bot.session, kind: 'solo', open: false, stage: 'closed', name: 'Alone Branch', review: true })
    expect(games[0]!.card!.final).toBe(true)

    const result = await srv.api.result({ session: bot.session, rejoinCode: bot.rejoinCode })
    expect(result.ok && result.data.card.final).toBe(true)
    const review = await srv.api.review({ session: bot.session, rejoinCode: bot.rejoinCode })
    expect(review.ok).toBe(true)
    const r = (review as { data: { card: unknown; review: Review } }).data
    expect(Review.safeParse(r.review).success).toBe(true)
    expect(r.card).not.toBeNull()
    expect(r.review.session).toMatchObject({ code: bot.session, kind: 'solo', joinUrl: 'https://game.example' })
    expect(r.review.content.map((c) => c.phase)).toEqual(['planning', 'development', 'maintaining'])
    expect(r.review.view.planning!.reveal).not.toBeNull()
    expect(r.review.view.maintaining!.reveal).not.toBeNull()
    expect(await srv.api.review({ session: bot.session, rejoinCode: 'WRONG2' })).toMatchObject({ ok: false, status: 404 })

    // A game that has ended takes no player.
    const late = attach(srv, bot)
    await until(() => late.status === 'ended', 5000, 'the ended game is not opened')
  })

  it('comes back as it was in a tab that is opened later, with the result of a game that ended', async () => {
    const storage = memoryStorage()
    const first = tab(storage)
    const bot = await start(first, 'Away Branch')
    await moveTo(bot, 'planning.play')
    const content = await first.api.content(bot.token, 'planning')
    const inv = (content as { data: { investigations: { id: string }[] } }).data.investigations[0]!.id
    expect((await bot.conn.command('planning.investigate', { id: inv })).ok).toBe(true)
    bot.conn.close()
    await first.server.stop()

    const second = tab(storage)
    const kept = await second.api.results({ games: [{ session: bot.session, rejoinCode: bot.rejoinCode }] })
    expect((kept as { data: { games: GameSummary[] } }).data.games[0]).toMatchObject({ open: true, stage: 'planning.play', name: 'Away Branch', card: null })
    const back = attach(second, bot)
    await until(() => back.stage === 'planning.play', 5000, 'back in the game')
    const p = back.view!.planning!
    expect([...p.running.map((x) => x.id), ...p.tiles.map((x) => x.investigation)]).toContain(inv)
    await moveTo(back, 'winners')
    expect((await back.conn.command('solo.next')).ok).toBe(true)
    await until(() => back.stage === 'closed')
    back.conn.close()
    await second.server.stop()

    const third = tab(storage)
    const result = await third.api.result({ session: bot.session, rejoinCode: bot.rejoinCode })
    expect(result.ok && result.data.card.final).toBe(true)
    const review = await third.api.review({ session: bot.session, rejoinCode: bot.rejoinCode })
    expect(review.ok && Review.safeParse(review.data.review).success).toBe(true)
  })

  it('keeps the result of a game that was played on older content, and does not open that game again', async () => {
    const storage = memoryStorage()
    const srv = tab(storage)
    const bot = await start(srv, 'Old Branch')
    await moveTo(bot, 'development.play')
    bot.conn.close()
    await srv.server.stop()
    const rec = (await storage.get(bot.session))!
    await storage.put({ ...rec, contentHash: 'an-older-pack' })

    const later = tab(storage)
    const kept = await later.api.results({ games: [{ session: bot.session, rejoinCode: bot.rejoinCode }] })
    const game = (kept as { data: { games: GameSummary[] } }).data.games[0]!
    expect(game).toMatchObject({ open: false, stage: 'development.play', review: true })
    expect(game.card).not.toBeNull()
    const back = attach(later, bot)
    await until(() => back.status === 'ended', 5000, 'the old game is not opened')
  })

  it('stops the clock while the player is away, runs it at the speed the player sets, and does not count the time a page was asleep', async () => {
    const wall = { now: 1_000_000 }
    const storage = memoryStorage()
    const srv = tab(storage, { wall })
    const bot = await start(srv, 'Clock Branch')
    await moveTo(bot, 'planning.play')
    const clockOf = async () => (await storage.get(bot.session))!.clock.gameMs
    const tick = async (ms: number) => { wall.now += ms; await sleep(30) }

    await tick(4000)
    const t0 = await clockOf()
    await tick(4000)
    expect(await clockOf() - t0).toBe(4000)
    expect((await bot.conn.command('solo.speed', { speed: 2 })).ok).toBe(true)
    const t1 = await clockOf()
    await tick(4000)
    expect(await clockOf() - t1).toBe(8000)
    expect((await bot.conn.command('solo.speed', { speed: 3 })).error).toBe('bad_message')
    expect((await bot.conn.command('solo.speed', { speed: 1 })).ok).toBe(true)

    // Ten minutes without a tick: the page was asleep, and none of it is played.
    const t2 = await clockOf()
    wall.now += 600_000
    await sleep(30)
    expect(await clockOf() - t2).toBeLessThan(1000)

    // Away: the clock stands. Back: it runs.
    bot.conn.close()
    await sleep(20)
    const t3 = await clockOf()
    await tick(60_000)
    expect(await clockOf()).toBe(t3)
    const back = attach(srv, bot)
    await until(() => back.stage === 'planning.play')
    await tick(4000)
    expect(await clockOf() - t3).toBe(4000)
  })

  it('is played in one tab at a time: a second tab takes the game with what the first one did', async () => {
    const storage = memoryStorage()
    const [ca, cb] = channels()
    const a = tab(storage, { channel: ca })
    const b = tab(storage, { channel: cb })
    const one = await start(a, 'Two Tabs')
    await moveTo(one, 'planning.play')
    const content = await a.api.content(one.token, 'planning')
    const inv = (content as { data: { investigations: { id: string }[] } }).data.investigations[0]!.id
    expect((await one.conn.command('planning.investigate', { id: inv })).ok).toBe(true)

    const two = attach(b, one)
    await until(() => two.stage === 'planning.play', 5000, 'the second tab is in')
    await until(() => one.status === 'superseded', 5000, 'the first tab is told')
    const p = two.view!.planning!
    expect([...p.running.map((x) => x.id), ...p.tiles.map((x) => x.investigation)]).toContain(inv)
    // And back again, with one press in the first tab.
    const again = attach(a, one)
    await until(() => again.stage === 'planning.play', 5000, 'the first tab is back')
    await until(() => two.status === 'superseded', 5000, 'the second tab is told')
  })

  it('shows the result of a session that ran on a server to who knows its two codes, where the site keeps it', async () => {
    // A game played here gives the card and the review that such a file holds.
    const made = tab()
    const bot = await start(made, 'Room Branch')
    await moveTo(bot, 'winners')
    expect((await bot.conn.command('solo.next')).ok).toBe(true)
    await until(() => bot.stage === 'closed')
    const r = await made.api.review({ session: bot.session, rejoinCode: bot.rejoinCode })
    if (!r.ok) throw new Error('no review')
    const game: KeptGame = { summary: { session: 'ROOM22', label: 'The room of that day', startedAtMs: 1_700_000_000_000, name: 'Room Branch' }, card: r.data.card, review: r.data.review }
    const files = new Map([[await keptKey('ROOM22', 'ABC234'), game]])
    const asked: string[] = []
    const srv = tab(memoryStorage(), { kept: async (key) => { asked.push(key); return files.get(key) ?? null } })
    expect(srv.server.sessions).toBe(true)
    expect(made.server.sessions).toBe(false)

    const list = await srv.api.results({ games: [{ session: 'room22', rejoinCode: ' abc234 ' }, { session: 'ROOM22', rejoinCode: 'WRONG2' }] })
    const games = (list as { data: { games: GameSummary[] } }).data.games
    expect(games).toHaveLength(1)
    expect(games[0]).toMatchObject({ session: 'ROOM22', label: 'The room of that day', kind: 'multi', open: false, stage: 'closed', name: 'Room Branch', review: true, startedAtMs: 1_700_000_000_000 })
    expect(games[0]!.card!.final).toBe(true)
    const card = await srv.api.result({ session: 'ROOM22', rejoinCode: 'ABC234' })
    expect(card.ok && card.data.card.final).toBe(true)
    const review = await srv.api.review({ session: 'ROOM22', rejoinCode: 'ABC234' })
    expect(review.ok && Review.safeParse(review.data.review).success).toBe(true)
    expect(await srv.api.result({ session: 'ROOM22', rejoinCode: 'WRONG2' })).toMatchObject({ ok: false, status: 404 })
    expect(await srv.api.review({ session: 'ROOM22', rejoinCode: 'WRONG2' })).toMatchObject({ ok: false, status: 404 })
    // Each pair of codes is asked for once, and a code that is no code is not asked for at all.
    expect(await srv.api.result({ session: 'not a code!', rejoinCode: 'ABC234' })).toMatchObject({ ok: false, status: 404 })
    expect(asked).toHaveLength(2)
    // A site that keeps no such results answers as before.
    expect(await made.api.result({ session: 'ROOM22', rejoinCode: 'ABC234' })).toMatchObject({ ok: false, status: 404 })
  })

  it('keeps forty games and lets the oldest that ended go first', async () => {
    const storage = memoryStorage()
    const srv = tab(storage)
    const first = await srv.api.solo({ name: 'Practice 0' })
    if (!first.ok) throw new Error(first.error)
    for (let i = 1; i <= 41; i++) expect((await srv.api.solo({ name: `Practice ${i}` })).ok).toBe(true)
    const all = await storage.all()
    expect(all).toHaveLength(40)
    expect(all.map((g) => g.code)).not.toContain(first.data.session)
  })
})
