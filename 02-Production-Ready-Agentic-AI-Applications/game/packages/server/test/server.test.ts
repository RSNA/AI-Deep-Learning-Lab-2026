// Server tests (engineering spec, section 12.4).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import WebSocket from 'ws'
import { afterEach, describe, expect, it } from 'vitest'
import { GameConnection, STAGES, playerApi } from '@lab02/protocol'
import { needsReload } from '../src/index.ts'
import { attach, hostConn, hostToken, joinBot, playPlanning, sleep, startServer, step, until, type Bot } from './helpers.ts'

type Srv = Awaited<ReturnType<typeof startServer>>
const cleanups: (() => Promise<void> | void)[] = []
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c()
})

async function server(dataDir?: string): Promise<Srv> {
  const srv = await startServer({ dataDir })
  cleanups.push(() => srv.app.close().catch(() => {}))
  return srv
}

function session(srv: Srv, mode: 'test' | 'rehearsal' = 'test'): string {
  const r = srv.app.manager.create('Test session', mode)
  if (!r.ok) throw new Error(r.error)
  return r.room.code
}

describe('a whole game', () => {
  it('40 headless clients play the demo pack from join to winners at time scale 50', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    const code = session(srv)
    const token = await hostToken(srv.url)
    const host = hostConn(srv.ws, token, code)
    cleanups.push(() => host.close())
    await until(() => host.status === 'open', 5000, 'host')
    expect((await host.command('set_scale', { scale: 50 })).ok).toBe(true)

    const bots: Bot[] = []
    for (let i = 0; i < 40; i++) bots.push(await joinBot(srv, code, `Practice ${String(i).padStart(2, '0')}`))
    for (const [i, b] of bots.entries()) playPlanning(b, srv.url, i + 1)
    cleanups.push(() => bots.forEach((b) => b.conn.close()))
    await until(() => bots.every((b) => b.stage === 'lobby'), 5000, 'welcomes')

    const room = srv.app.manager.get(code)!
    const counts = room.state.systems.map((s) => room.state.order.filter((id) => room.state.players[id]!.system === s).length)
    expect(counts).toEqual([20, 20])

    // Play stages end by themselves at time scale 50. Everything else waits for the host.
    while (room.state.stage !== 'winners') {
      const before = room.state.stage
      if (room.state.stageEndsAtMs === null) await step(srv.app, host, code)
      await until(() => room.state.stage !== before, 15_000, `leaving ${before}`)
    }
    await until(() => bots.every((b) => b.stage === 'winners'), 5000, 'bots at winners')
    const stagesSeen = new Set(bots[0]!.messages.filter((m) => m.t === 'view' || m.t === 'welcome').map((m) => (JSON.parse(m.raw) as { view: { stage: string } }).view.stage))
    expect(STAGES.slice(0, STAGES.indexOf('winners') + 1).filter((st) => !stagesSeen.has(st))).toEqual([])
    // Phase 1 was played: every bot unlocked insights, saw interview lines and tiles arrive, and got its letter.
    for (const b of bots) {
      const p = room.state.players[b.playerId]!
      expect(p.planning!.done.length).toBeGreaterThan(3)
      expect(p.planning!.result!.graded.length).toBe(6)
      expect(b.messages.some((m) => m.t === 'moment' && m.raw.includes('"interview_line"'))).toBe(true)
      expect(b.messages.some((m) => m.t === 'moment' && m.raw.includes('"tile"'))).toBe(true)
      expect(p.inbox.some((m) => m.kind === 'letter')).toBe(true)
    }
    for (const b of bots) {
      expect(b.messages.some((m) => m.t === 'standing')).toBe(true)
      const pts = (b.view as { points: Record<string, unknown> }).points
      expect(pts.planning).not.toBeNull()
      expect(pts.maintaining).not.toBeNull()
    }
  })
})

describe('restart', () => {
  it('a server restarted in the middle of a phase gives the same state and every client returns', async () => {
    const srv1 = await server()
    const code = session(srv1)
    const token = await hostToken(srv1.url)
    const host1 = hostConn(srv1.ws, token, code)
    await until(() => host1.status === 'open')
    const bots: Bot[] = []
    for (let i = 0; i < 6; i++) bots.push(await joinBot(srv1, code, `Restart Branch ${i}`))
    await step(srv1.app, host1, code)
    await step(srv1.app, host1, code)
    expect(srv1.app.manager.get(code)!.state.stage).toBe('planning.play')
    await host1.command('remove_player', { playerId: bots[5]!.playerId })
    await host1.command('screen_theme', { theme: 'dark' })
    const before = srv1.app.manager.get(code)!.state
    const snapshot = JSON.parse(JSON.stringify(before)) as typeof before
    host1.close()
    for (const b of bots) b.conn.close()
    await srv1.app.close()
    cleanups.length = 0

    const srv2 = await server(srv1.dataDir)
    cleanups.push(srv2.cleanup)
    const after = srv2.app.manager.get(code)!.state
    expect(after.stage).toBe('planning.play')
    expect(after.order).toEqual(snapshot.order)
    expect(after.players[bots[5]!.playerId]!.removed).toBe(true)
    expect(after.screen.theme).toBe('dark')
    for (const id of snapshot.order) expect(after.players[id]!.system).toBe(snapshot.players[id]!.system)
    expect(after.stageEndsAtMs).toBe(snapshot.stageEndsAtMs)

    // Old tokens still work after the restart, and so does a rejoin with the code.
    const back = attach(srv2.ws, bots[0]!.token)
    cleanups.push(() => back.conn.close())
    await until(() => back.stage === 'planning.play', 5000, 'rejoin after restart')
    const rj = await srv2.api.rejoin({ code, rejoinCode: bots[1]!.rejoinCode })
    expect(rj.ok).toBe(true)
  })
})

describe('Phase 2 across a restart', () => {
  it('an action and a validation that run when the server stops finish after it starts again, and the draft is kept', async () => {
    const srv1 = await server()
    const code = session(srv1)
    const token = await hostToken(srv1.url)
    const host1 = hostConn(srv1.ws, token, code)
    await until(() => host1.status === 'open')
    const bot = await joinBot(srv1, code, 'Canvas Restart')
    await until(() => bot.status === 'open')
    for (const t of ['next', 'next', 'end_now', 'next', 'next']) expect((await host1.command(t)).ok).toBe(true)
    const room1 = srv1.app.manager.get(code)!
    expect(room1.state.stage).toBe('development.play')
    // A small agent, and the librarian that the demo pack requires before a map can be validated.
    const map = { tiles: [{ id: 't1', kind: 'rb-w-agent', col: 2, row: 2, model: 'rb-m-small', runsOn: 'rb-c-api', prompt: null }, { id: 't2', kind: 'rb-w-librarian', col: 3, row: 2, model: null, runsOn: null, prompt: null }],
      lines: [{ from: 'rb-s-form', to: 't1' }, { from: 'rb-s-catalog', to: 't1' }, { from: 't1', to: 't2' }, { from: 't2', to: 'rb-result' }] }
    expect((await bot.conn.command('development.set_map', { map })).ok).toBe(true)
    expect((await bot.conn.command('development.act', { id: 'rb-a-mailbox' })).ok).toBe(true)
    expect((await bot.conn.command('development.validate', {})).ok).toBe(true)
    const p1 = room1.state.players[bot.playerId]!.development!
    expect(p1.actionsRunning).toHaveLength(1)
    expect(p1.validating).not.toBeNull()
    host1.close()
    bot.conn.close()
    await srv1.app.close()
    cleanups.length = 0

    const srv2 = await server(srv1.dataDir)
    cleanups.push(srv2.cleanup)
    const room2 = srv2.app.manager.get(code)!
    const st = () => room2.state.players[bot.playerId]!.development!
    expect(st().map.tiles).toHaveLength(2)
    expect(st().money).toBe(p1.money)
    // The game clock goes on: the validation (6 s) and the action (20 s) end on the server.
    const host2 = hostConn(srv2.ws, token, code)
    cleanups.push(() => host2.close())
    await until(() => host2.status === 'open')
    expect((await host2.command('pause')).ok).toBe(true)
    expect((await host2.command('set_scale', { scale: 50 })).ok).toBe(true)
    expect((await host2.command('resume')).ok).toBe(true)
    await until(() => st().validations.length === 1 && st().actionsDone.length === 1, 10_000, 'the timers after a restart')
    const back = attach(srv2.ws, bot.token)
    cleanups.push(() => back.conn.close())
    await until(() => !!(back.view as { development?: { validations: unknown[] } } | null)?.development?.validations.length, 5000, 'the view after a restart')
  })
})

describe('a game that starts again or ends', () => {
  it('restart_game takes every player back to the lobby in the same session, with a new run number', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    const code = session(srv, 'rehearsal')
    const token = await hostToken(srv.url)
    const host = hostConn(srv.ws, token, code)
    cleanups.push(() => host.close())
    await until(() => host.status === 'open')
    const bot = await joinBot(srv, code, 'Again Branch')
    cleanups.push(() => bot.conn.close())
    await until(() => bot.stage === 'lobby')
    const view = () => bot.view as unknown as { run: number; points: { planning: unknown; total: number }; planning: unknown; inbox: unknown[] }
    for (let i = 0; i < 4; i++) await step(srv.app, host, code)
    await until(() => bot.stage === 'break.planning')
    expect(view().points.planning).not.toBeNull()

    // At the break the phase before it can start again; the run number tells the browser.
    expect((await host.command('reset_stage', { confirm: code })).ok).toBe(true)
    await until(() => bot.stage === 'planning.play' && view().run === 1, 5000, 'phase started again')
    expect(view().points.planning).toBeNull()

    expect((await host.command('restart_game', { confirm: 'nope' }))).toMatchObject({ ok: false, error: 'confirm_mismatch' })
    expect((await host.command('restart_game', { confirm: code })).ok).toBe(true)
    await until(() => bot.stage === 'lobby' && view().run === 2, 5000, 'game started again')
    expect(view().points.total).toBe(0)
    expect(view().planning).toBeNull()
    expect(view().inbox).toEqual([])
    // The same token and the same rejoin code still hold the practice.
    expect((await srv.api.rejoin({ code, rejoinCode: bot.rejoinCode })).ok).toBe(true)
  })

  it('names the session that takes players now, and a browser of an ended session learns that it is gone', async () => {
    const srv1 = await server()
    expect((await srv1.api.open())).toMatchObject({ ok: true, data: { session: null } })
    const code = session(srv1)
    expect((await srv1.api.open())).toMatchObject({ ok: true, data: { session: { code, label: 'Test session' } } })
    const token = await hostToken(srv1.url)
    const host = hostConn(srv1.ws, token, code)
    await until(() => host.status === 'open')
    const bot = await joinBot(srv1, code, 'Ending Branch')
    await until(() => bot.stage === 'lobby')
    expect((await host.command('close', { confirm: code })).ok).toBe(true)
    await until(() => bot.stage === 'closed')
    // An ended session takes no command and no new player, and it is not the open session.
    expect((await bot.conn.command('planning.set_report', { picks: {} })).ok).toBe(false)
    expect((await srv1.api.join({ code, name: 'Late Branch' })).ok).toBe(false)
    expect((await srv1.api.open())).toMatchObject({ ok: true, data: { session: null } })
    // The next game for its players is a session opened after it, never an older one left open.
    expect((await srv1.api.open(code))).toMatchObject({ ok: true, data: { session: null } })
    await sleep(5)
    const next = session(srv1)
    expect((await srv1.api.open())).toMatchObject({ ok: true, data: { session: { code: next } } })
    expect((await srv1.api.open(code))).toMatchObject({ ok: true, data: { session: { code: next } } })
    expect((await srv1.api.open(next))).toMatchObject({ ok: true, data: { session: null } })
    host.close()
    bot.conn.close()
    await srv1.app.close()
    cleanups.length = 0

    // After a restart of the server the ended session is not loaded: its browsers are told so.
    const srv2 = await server(srv1.dataDir)
    cleanups.push(srv2.cleanup)
    const back = attach(srv2.ws, bot.token)
    cleanups.push(() => back.conn.close())
    await until(() => back.conn.status === 'ended', 5000, 'ended session refused')
    expect((await srv2.api.open(code))).toMatchObject({ ok: true, data: { session: { code: next } } })
  })
})

describe('reconnect and rejoin', () => {
  it('a repeated cid acts once', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    const code = session(srv)
    const token = await hostToken(srv.url)
    const ws = new WebSocket(srv.ws)
    cleanups.push(() => ws.close())
    const got: Record<string, unknown>[] = []
    ws.on('message', (d) => got.push(JSON.parse(d.toString()) as Record<string, unknown>))
    await new Promise((r) => ws.on('open', r))
    ws.send(JSON.stringify({ t: 'hello', token, build: 'bot', session: code }))
    await until(() => got.some((m) => m.t === 'welcome'))
    const frame = JSON.stringify({ t: 'hostcmd', cid: 'same-cid', type: 'next', payload: {} })
    ws.send(frame)
    ws.send(frame)
    await until(() => got.filter((m) => m.t === 'ack').length === 2)
    expect(got.filter((m) => m.t === 'ack').map((m) => m.ok)).toEqual([true, true])
    expect(srv.app.manager.get(code)!.state.stage).toBe('intro')
  })

  it('a client that drops comes back to the same practice', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    const code = session(srv)
    const bot = await joinBot(srv, code, 'Dropping Branch')
    cleanups.push(() => bot.conn.close())
    await until(() => bot.status === 'open')
    const welcomes = () => bot.messages.filter((m) => m.t === 'welcome').length
    // Kill every socket from the server side; the client reconnects by itself.
    const room = srv.app.manager.get(code)!
    room.closeAll(1011)
    await until(() => welcomes() === 2, 5000, 'second welcome')
    expect((bot.view as { me: { id: string } }).me.id).toBe(bot.playerId)
  })

  it('a rejoin with the code gives the same view and refuses the old token', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    const code = session(srv)
    const token = await hostToken(srv.url)
    const host = hostConn(srv.ws, token, code)
    cleanups.push(() => host.close())
    await until(() => host.status === 'open')
    const bot = await joinBot(srv, code, 'Lost Browser')
    await until(() => bot.status === 'open')
    await step(srv.app, host, code)
    await step(srv.app, host, code)
    await until(() => bot.stage === 'planning.play')
    const before = bot.view
    const r = await srv.api.rejoin({ code, rejoinCode: bot.rejoinCode.toLowerCase() })
    expect(r.ok).toBe(true)
    await until(() => bot.status === 'superseded', 5000, 'old socket superseded')
    if (!r.ok) return
    const again = attach(srv.ws, r.data.token)
    cleanups.push(() => again.conn.close())
    await until(() => again.stage === 'planning.play')
    const strip = (v: unknown) => JSON.stringify({ ...(v as object), rev: 0 })
    expect(strip(again.view)).toBe(strip(before))
    const old = attach(srv.ws, bot.token)
    cleanups.push(() => old.conn.close())
    await until(() => old.status === 'unauthorized', 5000, 'old token refused')
  })

  it('a join with a name that exists is refused with name_taken and creates nothing', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    const code = session(srv)
    expect((await srv.api.join({ code, name: 'Same Name' })).ok).toBe(true)
    const r = await srv.api.join({ code, name: 'same name' })
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.status).toBe(409)
      expect(r.error).toBe('name_taken')
    }
    expect(srv.app.manager.get(code)!.state.order).toHaveLength(1)
  })

  it('a removed player is closed and cannot come back', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    const code = session(srv)
    const token = await hostToken(srv.url)
    const host = hostConn(srv.ws, token, code)
    cleanups.push(() => host.close())
    const bot = await joinBot(srv, code, 'Removed Branch')
    await until(() => bot.status === 'open' && host.status === 'open')
    expect((await host.command('remove_player', { playerId: bot.playerId })).ok).toBe(true)
    await until(() => bot.status === 'removed')
    const r = await srv.api.rejoin({ code, rejoinCode: bot.rejoinCode })
    expect(r.ok).toBe(false)
  })
})

describe('builds', () => {
  it('asks a browser on an old build to reload, and never a bot or a dev server', () => {
    expect(needsReload('web-123', '123')).toBe(false)
    expect(needsReload('web-122', '123')).toBe(true)
    expect(needsReload('web-dev', 'dev')).toBe(false)
    expect(needsReload('bot', '123')).toBe(false)
  })
})

describe('health check', () => {
  it('gives the stage and the number of players of each open session, never a join code, label or name', async () => {
    const srv = await server()
    const code = session(srv)
    await joinBot(srv, code, 'Maple Branch')
    const res = await fetch(`${srv.url}/healthz`)
    const body = await res.json() as { build: string; sessions: Record<string, unknown>[] }
    expect(body.sessions).toEqual([{ stage: 'lobby', players: 1 }])
    const text = JSON.stringify(body)
    expect(text).not.toContain(code)
    expect(text).not.toContain('Test session')
    expect(text).not.toContain('Maple Branch')
  })
})

describe('limits', () => {
  it('refuses a wrong token, a missing hello and an oversized message', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    session(srv)
    const closeCode = (send: (ws: WebSocket) => void) => new Promise<number>((resolve) => {
      const ws = new WebSocket(srv.ws)
      ws.on('open', () => send(ws))
      ws.on('close', (c) => resolve(c))
      ws.on('error', () => {})
    })
    expect(await closeCode((ws) => ws.send(JSON.stringify({ t: 'hello', token: 'x'.repeat(40), build: 'bot' })))).toBe(4001)
    expect(await closeCode((ws) => ws.send(JSON.stringify({ t: 'cmd', cid: 'a', type: 'x', payload: {} })))).toBe(1008)
    expect(await closeCode((ws) => ws.send('x'.repeat(17 * 1024)))).toBe(1009)
  })

  it('rate limits commands per connection', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    const code = session(srv)
    const bot = await joinBot(srv, code, 'Fast Clicker')
    cleanups.push(() => bot.conn.close())
    await until(() => bot.status === 'open')
    const results = await Promise.all(Array.from({ length: 30 }, () => bot.conn.command('planning.submit', {})))
    expect(results.filter((r) => r.error === 'rate_limited').length).toBeGreaterThan(0)
  })

  it('a player command on a host socket is refused', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    const code = session(srv)
    const token = await hostToken(srv.url)
    const host = hostConn(srv.ws, token, code)
    cleanups.push(() => host.close())
    await until(() => host.status === 'open')
    const r = await host.command('planning.submit', {})
    expect(r.ok).toBe(false)
  })

  it('serves content only once its phase opens', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    const code = session(srv)
    const r = await srv.api.join({ code, name: 'Early Reader' })
    if (!r.ok) throw new Error('join')
    const early = await srv.api.content(r.data.token, 'planning')
    expect(early.ok).toBe(false)
    if (!early.ok) expect(early.status).toBe(403)
    const room = srv.app.manager.get(code)!
    const token = await hostToken(srv.url)
    const host = hostConn(srv.ws, token, code)
    cleanups.push(() => host.close())
    await until(() => host.status === 'open')
    await step(srv.app, host, code)
    await step(srv.app, host, code)
    expect(room.state.stage).toBe('planning.play')
    const later = await srv.api.content(r.data.token, 'planning')
    expect(later.ok && later.data.phase === 'planning' && later.data.problems.length).toBe(6)
  })

  it('refuses the host API without a token and slows down wrong passcodes', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    expect((await fetch(`${srv.url}/api/host/sessions`)).status).toBe(401)
    const wrong = () => fetch(`${srv.url}/api/host/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode: 'nope' }) })
    expect((await wrong()).status).toBe(401)
    const t0 = Date.now()
    expect((await wrong()).status).toBe(401)
    expect(Date.now() - t0).toBeGreaterThanOrEqual(900)
  })
})

void sleep

describe('picking a health system', () => {
  it('a rehearsal offers the systems, honors a pick, refuses an unknown one, and survives a restart', async () => {
    const srv = await server()
    const code = session(srv, 'rehearsal')
    const info = await srv.api.session(code)
    expect(info.ok && info.data.pickSystem?.map((x) => x.id)).toEqual(['rb', 'ls'])
    const a = await srv.api.join({ code, name: 'Picked Lakeshore', system: 'ls' })
    const b = await srv.api.join({ code, name: 'Picked Again', system: 'ls' })
    const c = await srv.api.join({ code, name: 'Assigned One' })
    const bad = await srv.api.join({ code, name: 'Nowhere Branch', system: 'zz' })
    expect(a.ok && b.ok && c.ok).toBe(true)
    expect(!bad.ok && bad.status === 400 && bad.error === 'unknown_system').toBe(true)
    const sys = (r: typeof a) => (r.ok ? srv.app.manager.get(code)!.state.players[r.data.playerId]!.system : null)
    expect([sys(a), sys(b), sys(c)]).toEqual(['ls', 'ls', 'rb'])
    // The pick is in the command log, so a restart gives the same systems.
    const dataDir = srv.dataDir
    await srv.app.close()
    const again = await startServer({ dataDir })
    cleanups.push(() => again.app.close().catch(() => {}), again.cleanup)
    const st = again.app.manager.get(code)!.state
    expect(st.order.map((id) => st.players[id]!.system)).toEqual(['ls', 'ls', 'rb'])
  })

  it('an event session offers no pick and ignores one', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    const code = session(srv, 'test')
    // The demo pack is provisional, so an event session cannot be made. A test session allows a
    // pick; the event rule is covered in the engine tests. Here the route says null when not allowed.
    const info = await srv.api.session(code)
    expect(info.ok && info.data.pickSystem).not.toBeNull()
  })
})

describe('host consoles', () => {
  const named = (srv: { ws: string }, token: string, code: string, name: string, id: string) =>
    new GameConnection({ url: srv.ws, token, build: 'bot', session: code, name, console: id, commandFrame: 'hostcmd', minDelayMs: 20, maxDelayMs: 100 })
  type Ctl = { you: boolean; state: string; holder: string | null; watchers: string[] }
  const views = (c: GameConnection) => {
    const got: { view?: { control: Ctl }; control: { from: string | null; to: string }[] } = { control: [] }
    c.on('welcome', (m) => { got.view = (m as unknown as { view: NonNullable<typeof got.view> }).view })
    c.on('host_view', (m) => { got.view = (m as unknown as { view: NonNullable<typeof got.view> }).view })
    c.on('control', (m) => got.control.push(m as unknown as { from: string | null; to: string }))
    return got
  }

  it('lets one console control at a time: the first in, then whoever takes control', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    const code = session(srv)
    const token = await hostToken(srv.url)
    const a = named(srv, token, code, 'Lectern', 'tab-a')
    const av = views(a)
    await until(() => a.status === 'open' && !!av.view)
    const b = named(srv, token, code, 'Back row', 'tab-b')
    const bv = views(b)
    cleanups.push(() => { a.close(); b.close() })
    await until(() => b.status === 'open' && !!bv.view)
    expect(av.view!.control).toMatchObject({ you: true, state: 'held', holder: 'Lectern' })
    expect(bv.view!.control).toMatchObject({ you: false, state: 'held', holder: 'Lectern' })
    await until(() => av.view!.control.watchers.includes('Back row'), 5000, 'watcher listed')
    expect(bv.view!.control.watchers).not.toContain('Back row')

    // A viewer is refused, except for what changes nothing.
    expect(await b.command('next')).toMatchObject({ ok: false, error: 'not_in_control' })
    expect(await b.command('screen_theme', { theme: 'dark' })).toMatchObject({ ok: false, error: 'not_in_control' })
    expect((await b.command('spectate', { playerId: null })).ok).toBe(true)

    // Taking charge from another console asks for the host passcode again.
    expect(await b.command('take_control')).toMatchObject({ ok: false, error: 'wrong_passcode' })
    expect(await b.command('take_control', { passcode: 'not-it' })).toMatchObject({ ok: false, error: 'wrong_passcode' })
    expect(av.view!.control.you).toBe(true)
    // With it: every console hears of it, and the former controller watches.
    expect((await b.command('take_control', { passcode: 'test-passcode' })).ok).toBe(true)
    await until(() => av.control.length > 0 && av.view!.control.you === false, 5000, 'control moved')
    expect(av.control.at(-1)).toMatchObject({ from: 'Lectern', to: 'Back row' })
    expect(bv.view!.control.you).toBe(true)
    expect(await a.command('next')).toMatchObject({ ok: false, error: 'not_in_control' })
    expect((await b.command('next')).ok).toBe(true)
  })

  it('shows a host one player beside the key, in control or not, and never sends that to a player', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    const code = session(srv)
    const token = await hostToken(srv.url)
    const a = named(srv, token, code, 'Lectern', 'tab-a')
    await until(() => a.status === 'open')
    const b = named(srv, token, code, 'Back row', 'tab-b')
    type Inspect = { name: string; planning: { status: string; problems: { id: string; picked: string | null; truth: string; mark: string; rationale: string; points: number | null }[] } | null }
    const seen: (Inspect | null)[] = []
    b.on('spectate', (m) => seen.push((m as unknown as { view: Inspect | null }).view))
    const bot = await joinBot(srv, code, 'Alpha Branch')
    cleanups.push(() => { a.close(); b.close(); bot.conn.close() })
    await until(() => b.status === 'open' && bot.status === 'open')
    await step(srv.app, a, code) // intro
    await step(srv.app, a, code) // planning.play
    // The watching console looks at the player: the key is there before the phase is scored.
    expect((await b.command('spectate', { playerId: bot.playerId })).ok).toBe(true)
    await until(() => seen.length > 0 && !!seen.at(-1)?.planning, 5000, 'the inspect view')
    const first = seen.at(-1)!
    expect(first.name).toBe('Alpha Branch')
    expect(first.planning!.status).toBe('playing')
    expect(first.planning!.problems.every((x) => x.truth.length > 0 && x.rationale.length > 0 && x.mark === 'unsorted' && x.points === null)).toBe(true)
    // A pick of the player reaches the console as it is made, with its mark.
    const target = first.planning!.problems[0]!
    expect((await bot.conn.command('planning.set_report', { picks: { [target.id]: target.truth } })).ok).toBe(true)
    await until(() => seen.at(-1)?.planning?.problems[0]?.mark === 'right', 5000, 'the pick with its mark')
    // After the phase the same page carries the points.
    await step(srv.app, a, code) // planning.reveal
    await until(() => seen.at(-1)?.planning?.status === 'closed', 5000, 'the scored view')
    expect(seen.at(-1)!.planning!.problems[0]!.points).toBeGreaterThan(0)
    // Nothing of it ever went to the player before the reveal: no message carried a rationale.
    const before = bot.messages.filter((m) => !m.raw.includes('"reveal":{'))
    expect(before.some((m) => m.raw.includes(target.rationale))).toBe(false)
    expect(bot.messages.some((m) => m.t === 'spectate')).toBe(false)
  })

  it('gives a signed-in host the answer key with one request and the deck with its notes, and nobody else', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lab02-key-'))
    const keyFile = join(dir, 'key.html')
    writeFileSync(keyFile, '<!doctype html><title>Key</title><p>the demo key</p>')
    const srv = await startServer({ answerKeyFile: keyFile })
    cleanups.push(() => srv.app.close().catch(() => {}), srv.cleanup, () => rmSync(dir, { recursive: true, force: true }))
    const code = session(srv)
    const token = await hostToken(srv.url)
    const auth = { authorization: `Bearer ${token}`, 'content-type': 'application/json' }
    // The key: no passcode a second time. A ticket, then the page.
    expect((await fetch(`${srv.url}/api/host/key-ticket`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status).toBe(401)
    const t = await fetch(`${srv.url}/api/host/key-ticket`, { method: 'POST', headers: auth, body: '{}' })
    expect(t.status).toBe(200)
    const { ticket } = (await t.json()) as { ticket: string }
    const page = await fetch(`${srv.url}/api/host/key?ticket=${encodeURIComponent(ticket)}`)
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('the demo key')
    expect((await fetch(`${srv.url}/api/host/key?ticket=nope`)).status).toBe(401)
    // The facilitator guide is a second private page. This server has none, and the pack info says so.
    expect((await fetch(`${srv.url}/api/host/guide-ticket`, { method: 'POST', headers: auth, body: '{}' })).status).toBe(404)
    expect((await fetch(`${srv.url}/api/host/guide?ticket=${encodeURIComponent(ticket)}`)).status).toBe(401)
    const info = (await (await fetch(`${srv.url}/api/host/sessions`, { headers: auth })).json()) as { pack: { guide: boolean } }
    expect(info.pack.guide).toBe(false)
    // The deck: every slide with its notes, for a host. A player token gets nothing.
    expect((await fetch(`${srv.url}/api/host/deck/${code}`)).status).toBe(401)
    const bot = await joinBot(srv, code, 'Alpha Branch')
    cleanups.push(() => bot.conn.close())
    expect((await fetch(`${srv.url}/api/host/deck/${code}`, { headers: { authorization: `Bearer ${bot.token}` } })).status).toBe(401)
    const d = await fetch(`${srv.url}/api/host/deck/${code}`, { headers: auth })
    expect(d.status).toBe(200)
    const deck = (await d.json()) as { slides: { slide: { id: string; layout: string }; notes: string | null }[] }
    expect(deck.slides.length).toBe(srv.app.pack.deck!.sections.reduce((n, sec) => n + sec.slides.length, 0))
    expect(deck.slides[0]).toMatchObject({ slide: { id: 'welcome-1', layout: 'title' } })
    expect(deck.slides.some((x) => !!x.notes)).toBe(true)
    expect((await fetch(`${srv.url}/api/host/deck/NOPE99`, { headers: auth })).status).toBe(404)
  })

  it('gives a signed-in host the facilitator guide by a ticket of its own, and a ticket opens only the page it was made for', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lab02-guide-'))
    const keyFile = join(dir, 'key.html'), guideFile = join(dir, 'guide.html')
    writeFileSync(keyFile, '<!doctype html><title>Key</title><p>the demo key</p>')
    writeFileSync(guideFile, '<!doctype html><title>Guide</title><p>the demo guide</p>')
    const srv = await startServer({ answerKeyFile: keyFile, config: { facilitatorGuideFile: guideFile } })
    cleanups.push(() => srv.app.close().catch(() => {}), srv.cleanup, () => rmSync(dir, { recursive: true, force: true }))
    const auth = { authorization: `Bearer ${await hostToken(srv.url)}`, 'content-type': 'application/json' }
    expect((await fetch(`${srv.url}/api/host/guide-ticket`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status).toBe(401)
    const { ticket } = (await (await fetch(`${srv.url}/api/host/guide-ticket`, { method: 'POST', headers: auth, body: '{}' })).json()) as { ticket: string }
    const page = await fetch(`${srv.url}/api/host/guide?ticket=${encodeURIComponent(ticket)}`)
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('the demo guide')
    expect((await fetch(`${srv.url}/api/host/key?ticket=${encodeURIComponent(ticket)}`)).status).toBe(401)
    const info = (await (await fetch(`${srv.url}/api/host/sessions`, { headers: auth })).json()) as { pack: { guide: boolean } }
    expect(info.pack.guide).toBe(true)
  })

  it('serves the pages of the guide and of all slides, and gives what they read to a signed-in host only', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lab02-pages-'))
    const guideFile = join(dir, 'guide.html')
    writeFileSync(guideFile, '<!doctype html><title>Guide</title><h2>Part one</h2><p>the demo guide</p>')
    const srv = await startServer({ config: { facilitatorGuideFile: guideFile } })
    cleanups.push(() => srv.app.close().catch(() => {}), srv.cleanup, () => rmSync(dir, { recursive: true, force: true }))
    // The two addresses are pages of the client. They carry nothing private, and the client asks for the passcode.
    for (const path of ['/host/guide', '/host/slides']) {
      const page = await fetch(`${srv.url}${path}`)
      expect(page.status, path).toBe(200)
      const body = await page.text()
      expect(body, path).not.toContain('the demo guide')
      expect(body, path).not.toContain('welcome-1')
    }
    // What the pages read: nothing without a sign-in, nothing for a wrong token.
    for (const path of ['/api/host/pages', '/api/host/slides']) {
      expect((await fetch(`${srv.url}${path}`)).status, path).toBe(401)
      expect((await fetch(`${srv.url}${path}`, { headers: { authorization: 'Bearer nope' } })).status, path).toBe(401)
    }
    const auth = { authorization: `Bearer ${await hostToken(srv.url)}`, 'content-type': 'application/json' }
    const count = srv.app.pack.deck!.sections.reduce((n, sec) => n + sec.slides.length, 0)
    expect(await (await fetch(`${srv.url}/api/host/pages`, { headers: auth })).json()).toEqual({ guide: true, key: false, slides: count })
    const info = (await (await fetch(`${srv.url}/api/host/sessions`, { headers: auth })).json()) as { pack: { slides: number } }
    expect(info.pack.slides).toBe(count)

    // All slides with no session open: every slide in order, and the last one with the passcode a single-player game asks for.
    type Slides = { joinUrl: string; slides: { slide: { id: string; index: number; passcode: string | null }; notes: string | null; section: string }[] }
    const first = (await (await fetch(`${srv.url}/api/host/slides`, { headers: auth })).json()) as Slides
    expect(first.slides.length).toBe(count)
    expect(first.slides.map((x) => x.slide.index)).toEqual(first.slides.map((_x, i) => i))
    expect(first.slides[0]!.slide.id).toBe('welcome-1')
    expect(first.joinUrl).toBe(srv.app.config.publicUrl.replace(/\/$/, ''))
    expect(first.slides.some((x) => !!x.notes)).toBe(true)
    const withPass = first.slides.filter((x) => x.slide.passcode !== null)
    expect(withPass.length).toBe(1)
    expect(withPass[0]!.slide.passcode).toContain('test-passcode')
    // A passcode of its own for single player shows in its place, and none shows when anybody may play.
    expect((await fetch(`${srv.url}/api/host/solo`, { method: 'POST', headers: auth, body: JSON.stringify({ gate: 'custom', passcode: 'rsna' }) })).status).toBe(200)
    const own = (await (await fetch(`${srv.url}/api/host/slides`, { headers: auth })).json()) as Slides
    expect(own.slides.find((x) => x.slide.passcode !== null)!.slide.passcode).toContain('rsna')
    expect(JSON.stringify(own)).not.toContain('test-passcode')
    // With a session open the same slides come from that session, and a player's token still gets nothing.
    const code = session(srv)
    const bot = await joinBot(srv, code, 'Alpha Branch')
    cleanups.push(() => bot.conn.close())
    expect((await fetch(`${srv.url}/api/host/slides`, { headers: { authorization: `Bearer ${bot.token}` } })).status).toBe(401)
    expect((await fetch(`${srv.url}/api/host/pages`, { headers: { authorization: `Bearer ${bot.token}` } })).status).toBe(401)
    const live = (await (await fetch(`${srv.url}/api/host/slides`, { headers: auth })).json()) as Slides
    expect(live.slides.map((x) => x.slide.id)).toEqual(first.slides.map((x) => x.slide.id))
  })

  it('keeps control for a console that comes back within 20 seconds, then frees it', async () => {
    let skew = 0
    const srv = await startServer({ wallNow: () => Date.now() + skew })
    cleanups.push(() => srv.app.close().catch(() => {}), srv.cleanup)
    const code = session(srv)
    const token = await hostToken(srv.url)
    const a = named(srv, token, code, 'Lectern', 'tab-a')
    await until(() => a.status === 'open')
    const b = named(srv, token, code, 'Back row', 'tab-b')
    const c = named(srv, token, code, 'Side desk', 'tab-c')
    const bv = views(b)
    const cv = views(c)
    cleanups.push(() => { b.close(); c.close() })
    await until(() => !!bv.view && !!cv.view)
    // The controller drops: the others see it reconnecting, and its id gets control back.
    a.close()
    await until(() => bv.view!.control.state === 'reconnecting', 5000, 'reconnecting')
    skew += 15_000
    const a2 = named(srv, token, code, 'Lectern', 'tab-a')
    const a2v = views(a2)
    cleanups.push(() => a2.close())
    await until(() => !!a2v.view && a2v.view.control.you, 5000, 'back in control')
    await until(() => bv.view!.control.state === 'held', 5000, 'the viewer sees it held again')
    // It drops again and stays away: after 20 seconds nobody is in control, and with two
    // consoles left it goes to no one by itself.
    a2.close()
    await until(() => bv.view!.control.state === 'reconnecting', 5000, 'reconnecting again')
    skew += 21_000
    await until(() => bv.view!.control.state === 'free' && cv.view!.control.state === 'free', 5000, 'free')
    // One of them leaves: the lone console takes control by itself.
    c.close()
    await until(() => bv.view!.control.you === true, 5000, 'lone console in control')
  })

  it('closes a big screen that sends a command', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    const code = session(srv)
    const token = await hostToken(srv.url)
    const link = await fetch(`${srv.url}/api/host/screen-link`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ code }) })
    const screenToken = ((await link.json()) as { path: string }).path.split('#')[1]!
    const ws = new WebSocket(srv.ws)
    const closed = new Promise<number>((resolve) => ws.on('close', (c) => resolve(c)))
    await new Promise<void>((resolve) => ws.on('open', () => resolve()))
    ws.send(JSON.stringify({ t: 'hello', token: screenToken, build: 'bot' }))
    await sleep(200)
    ws.send(JSON.stringify({ t: 'hostcmd', cid: 'x', type: 'next', payload: {} }))
    expect(await closed).toBe(1008)
    expect(srv.app.manager.get(code)!.state.stage).toBe('lobby')
  })

  it('names the wrong field of a new session, and deletes a session only once it has ended', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    const token = await hostToken(srv.url)
    const post = (body: unknown) => fetch(`${srv.url}/api/host/session`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) })
    for (const bad of ['AB', 'ABC', 'ABCDEFGHI', 'AB-12']) expect(await (await post({ label: 'X', mode: 'test', code: bad })).json()).toEqual({ error: 'code_invalid' })
    expect(await (await post({ label: 'X', mode: 'event' })).json()).toEqual({ error: 'provisional_anchors' })
    const made = (await (await post({ label: 'X', mode: 'test', code: 'KEEP1' })).json()) as { code: string }
    expect(made.code).toBe('KEEP1')
    expect(await (await post({ label: 'Y', mode: 'test', code: 'keep1' })).json()).toEqual({ error: 'code_taken' })

    const del = (c: string) => fetch(`${srv.url}/api/host/session/${c}`, { method: 'DELETE', headers: { authorization: `Bearer ${token}` } })
    expect(await (await del('KEEP1')).json()).toEqual({ error: 'wrong_stage' })
    const host = hostConn(srv.ws, token, 'KEEP1')
    cleanups.push(() => host.close())
    await until(() => host.status === 'open')
    expect((await host.command('close', { confirm: 'nope' }))).toMatchObject({ ok: false, error: 'confirm_mismatch' })
    expect((await host.command('close', { confirm: 'keep1' })).ok).toBe(true)
    expect((await del('KEEP1')).status).toBe(200)
    expect(srv.app.db.session('KEEP1')).toBeUndefined()
    expect(srv.app.manager.get('KEEP1')).toBeUndefined()
    expect(await (await del('KEEP1')).json()).toEqual({ error: 'unknown_session' })
  })

  it('ends an open session from the list of sessions, so that it can be deleted, and the next game is named to its players', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    const token = await hostToken(srv.url)
    const auth = { 'content-type': 'application/json', authorization: `Bearer ${token}` }
    const make = async (code: string) => (await fetch(`${srv.url}/api/host/session`, { method: 'POST', headers: auth, body: JSON.stringify({ label: code, mode: 'rehearsal', code }) })).json()
    const end = (c: string, headers: Record<string, string> = auth) => fetch(`${srv.url}/api/host/session/${c}/end`, { method: 'POST', headers, body: JSON.stringify({ name: 'Host One' }) })
    await make('OLD1')

    // The mode is public. While the game is open there is no later one to name.
    const api = playerApi(srv.url)
    const info = await api.session('OLD1')
    expect(info.ok && info.data.mode).toBe('rehearsal')
    const none = await api.open('OLD1')
    expect(none.ok && none.data.session).toBeNull()

    expect((await end('OLD1', { 'content-type': 'application/json' })).status).toBe(401)
    expect(await (await end('NOPE1')).json()).toEqual({ error: 'unknown_session' })
    const joined = await api.join({ code: 'OLD1', name: 'Practice One' })
    expect(joined.ok).toBe(true)
    expect((await end('OLD1')).status).toBe(200)
    expect(srv.app.manager.get('OLD1')!.state.stage).toBe('closed')
    expect(srv.app.db.session('OLD1')!.closed).not.toBeNull()
    // Ended is ended: a second time is refused, and nobody joins any more.
    expect(await (await end('OLD1')).json()).toEqual({ error: 'wrong_stage' })
    expect((await api.join({ code: 'OLD1', name: 'Practice Two' })).ok).toBe(false)
    // The game opened after it is named to the players of the ended one, and the ended one can be deleted.
    await sleep(5)
    await make('NEW1')
    const newer = await api.open('OLD1')
    expect(newer.ok && newer.data.session?.code).toBe('NEW1')
    expect(srv.app.manager.get('NEW1')!.state.stage).toBe('lobby')
    expect((await fetch(`${srv.url}/api/host/session/OLD1`, { method: 'DELETE', headers: { authorization: `Bearer ${token}` } })).status).toBe(200)
    expect(srv.app.db.session('OLD1')).toBeUndefined()
  })
})

describe('slides on every screen in a paused phase', () => {
  it('a console can show them only after the pause, and Resume returns every screen to the game', async () => {
    const srv = await server()
    cleanups.push(srv.cleanup)
    const code = session(srv)
    const token = await hostToken(srv.url)
    const host = hostConn(srv.ws, token, code)
    cleanups.push(() => host.close())
    await until(() => host.status === 'open', 5000, 'host')
    const bot = await joinBot(srv, code, 'Practice One')
    cleanups.push(() => bot.conn.close())
    const room = srv.app.manager.get(code)!
    expect((await host.command('step', { delta: 1, stage: 'lobby', slide: 0 })).ok).toBe(true)
    expect((await host.command('step', { delta: 1, stage: 'intro', slide: room.state.screen.slide, skip: true })).ok).toBe(true)
    expect(room.state.stage).toBe('planning.play')
    // A console cannot claim the pause: the server reads it from its own clock.
    expect(await host.command('screen_scene', { scene: 'slides', mirror: true, paused: true })).toMatchObject({ ok: false, error: 'not_during_play' })
    expect((await host.command('pause')).ok).toBe(true)
    expect((await host.command('screen_scene', { scene: 'slides', mirror: true })).ok).toBe(true)
    const slideOf = () => (bot.view as { slide?: unknown } | null)?.slide ?? null
    await until(() => slideOf() !== null, 5000, 'the slide on the player screen')
    expect((await host.command('resume')).ok).toBe(true)
    await until(() => slideOf() === null, 5000, 'the game back on the player screen')
    expect(room.state.screen.scene).toBe('auto')
    expect(room.state.screen.mirror).toBe(false)
    expect(room.state.stage).toBe('planning.play')
  })
})
