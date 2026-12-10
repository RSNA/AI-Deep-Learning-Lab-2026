// Where the standalone game keeps its games: the IndexedDB of the browser, one record a game.
// A browser that has no IndexedDB (some private windows) keeps them in memory, so the game
// still plays and is gone when the tab closes.
import type { PhaseId, SoloPaces, StageId } from '@lab02/protocol'

/** One single-player game, as it is kept between two visits. */
export type GameRecord = {
  code: string
  /** Wall time the game was started, and the wall time it ended, or null while it is open. */
  created: number
  closed: number | null
  stage: StageId
  /** The practice, as its player named it. */
  name: string
  contentHash: string
  playerId: string
  rejoinCode: string
  token: string
  clock: { gameMs: number; scale: number }
  /** The speed each phase starts at, as the player chose it before the game. Absent in a game kept before 2026-12-09: each phase starts at the speed the clock has. */
  paces?: SoloPaces | null
  /**
   * The speed of the clock at 1× in each phase, so that every phase runs as long as the longest
   * one (section 17.1). Absent in a game kept before 2026-12-10: its phases run as long as in the lab.
   */
  bases?: Record<PhaseId, number> | null
  /** The state of the engine, as JSON. */
  state: string
  /** The report card and the game to look at again, as JSON, from the first scored phase on. */
  card: string | null
  review: string | null
}

export type GameStorage = {
  get(code: string): Promise<GameRecord | null>
  byToken(token: string): Promise<GameRecord | null>
  put(rec: GameRecord): Promise<void>
  delete(code: string): Promise<void>
  /** Every game without its state: what a list needs. */
  all(): Promise<GameRecord[]>
  /** Whether the games outlive the tab. */
  readonly durable: boolean
}

export function memoryStorage(): GameStorage {
  const games = new Map<string, GameRecord>()
  return {
    durable: false,
    get: async (code) => games.get(code) ?? null,
    byToken: async (token) => [...games.values()].find((g) => g.token === token) ?? null,
    put: async (rec) => { games.set(rec.code, { ...rec }) },
    delete: async (code) => { games.delete(code) },
    all: async () => [...games.values()],
  }
}

const DB = 'lab02-standalone'
const STORE = 'games'

function open(idb: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = idb.open(DB, 1)
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: 'code' })
      store.createIndex('token', 'token', { unique: true })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB did not open'))
    req.onblocked = () => reject(new Error('IndexedDB is blocked'))
  })
}

function done<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'))
  })
}

/** The storage of this browser. Falls back to memory when IndexedDB is missing or refuses to open. */
export async function browserStorage(): Promise<GameStorage> {
  const idb = (globalThis as { indexedDB?: IDBFactory }).indexedDB
  if (!idb) return memoryStorage()
  let db: IDBDatabase
  try {
    db = await open(idb)
  } catch {
    return memoryStorage()
  }
  const store = (mode: IDBTransactionMode) => db.transaction(STORE, mode).objectStore(STORE)
  // A write that fails (the disk is full, the browser took the database away) must not stop the
  // game: it plays on from memory and says nothing more than the console does.
  const quiet = async <T>(run: () => Promise<T>, fallback: T): Promise<T> => {
    try { return await run() } catch (err) { console.error('lab02: storage', err); return fallback }
  }
  return {
    durable: true,
    get: (code) => quiet(async () => (await done(store('readonly').get(code)) as GameRecord | undefined) ?? null, null),
    byToken: (token) => quiet(async () => (await done(store('readonly').index('token').get(token)) as GameRecord | undefined) ?? null, null),
    put: (rec) => quiet(async () => { await done(store('readwrite').put(rec)) }, undefined),
    delete: (code) => quiet(async () => { await done(store('readwrite').delete(code)) }, undefined),
    all: () => quiet(async () => (await done(store('readonly').getAll())) as GameRecord[], []),
  }
}
