import { GameConnection, playerApi, type GameConnectionOptions } from '@lab02/protocol'

export const BUILD = __BUILD__
export let api = playerApi('')

/**
 * The standalone game (engineering spec, section 17) has no server: what the client asks goes
 * to a server inside the browser, through the two seams of the protocol package. The pages do
 * not know the difference. `standalone()` tells them only what to leave out: everything that
 * belongs to a session with a facilitator.
 */
export type LocalServer = {
  fetch: typeof fetch
  WebSocket: NonNullable<GameConnectionOptions['WebSocketImpl']>
  /** Whether the browser keeps the games after the tab is closed. */
  durable: boolean
  /** Whether the site keeps results of sessions that once ran with a facilitator. */
  sessions: boolean
}
let local: LocalServer | null = null
export function installLocalServer(server: LocalServer): void {
  local = server
  api = playerApi('', server.fetch)
}
export function standalone(): boolean {
  return local !== null
}
/** True where a result of a session with a facilitator can be looked up by its two codes: with a server, and on a standalone site that keeps such results. */
export function sessionResults(): boolean {
  return local?.sessions ?? true
}
/** False in a browser that forgets everything when its window closes. */
export function gamesAreKept(): boolean {
  return local?.durable ?? true
}

export function socketUrl(): string {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  return `${proto}://${location.host}/ws`
}

export function connect(token: string, opts: { session?: string; host?: boolean; name?: string; console?: string } = {}): GameConnection {
  return new GameConnection({
    url: socketUrl(), token, build: BUILD, session: opts.session, name: opts.name, console: opts.console, commandFrame: opts.host ? 'hostcmd' : 'cmd',
    ...(local ? { WebSocketImpl: local.WebSocket } : {}),
  })
}

export async function hostFetch<T>(token: string, path: string, body?: unknown, method?: string): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string; message?: string }> {
  try {
    const res = await fetch(path, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (!res.ok) return { ok: false, status: res.status, error: String(data.error ?? res.status), message: data.message as string | undefined }
    return { ok: true, data: data as T }
  } catch {
    return { ok: false, status: 0, error: 'network' }
  }
}

/** Reloads for a new build, but never twice within a minute, so a mismatch cannot loop. */
export function reloadForNewBuild(): void {
  try {
    const last = Number(sessionStorage.getItem('lab02.reloadAt') ?? 0)
    if (Date.now() - last < 60_000) return
    sessionStorage.setItem('lab02.reloadAt', String(Date.now()))
  } catch { /* storage unavailable: reload once anyway */ }
  location.reload()
}
