// npm run standalone:pack: prepares the pack for the standalone game (engineering spec, section
// 17). It loads and validates the pack in CONTENT_DIR as the server does, and writes
// packages/standalone/generated/: the pack as one JSON file named by its hash, its art under
// the address the views name, and the public files of the client (fonts and town art).
//
// Without CONTENT_DIR it takes the first of `content/` and `../content/` that exists, and the
// demo pack when neither does.
//
// KEPT_DB names the database of a server that ran sessions with a facilitator (a `.sqlite` file
// or its `.gz`). The report card and the game to look at again of every practice of its closed
// sessions are then written as files under `kept/`, each named by a hash of the session code
// and the rejoin code of the practice, so that only who knows both can read it. Without KEPT_DB
// it takes `../event-*/lab02.sqlite.gz` when there is one, and the site keeps no such results
// when there is none, or with KEPT_DB=none.
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { loadPack } from '@lab02/content-schema'
import { ReportCard, Review, normalizeCode } from '@lab02/protocol'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dir = process.env.CONTENT_DIR
  ? resolve(process.env.CONTENT_DIR)
  : [join(root, 'content'), join(root, '..', 'content'), join(root, 'content-demo')].find((d) => existsSync(join(d, 'game.yaml')))!
const res = loadPack(dir)
for (const w of res.warnings) console.warn(`warning  ${w.file} ${w.path}: ${w.message}`)
if (!res.ok) {
  for (const e of res.errors) console.error(`error    ${e.file} ${e.path}: ${e.message}`)
  process.exit(1)
}
const pack = res.pack
if (pack.provisional) console.warn('warning  this pack has provisional anchors: its scores are not final')

const out = join(root, 'packages', 'standalone', 'generated')
const pub = join(out, 'public')
const short = pack.hash.slice(0, 12)
rmSync(out, { recursive: true, force: true })
mkdirSync(join(pub, 'pack'), { recursive: true })
cpSync(join(root, 'packages', 'client', 'public'), pub, { recursive: true })
for (const f of pack.artFiles) {
  const to = join(pub, 'pack-art', short, f)
  mkdirSync(dirname(to), { recursive: true })
  cpSync(join(dir, 'art', f), to)
}
// The folder of the pack on this machine is nobody's business, and nothing reads it in a browser.
writeFileSync(join(pub, 'pack', `${short}.json`), JSON.stringify({ ...pack, dir: '' }))

// ------------------------------------------------------------------------------------------
// Results of sessions that ran on a server
// ------------------------------------------------------------------------------------------
function keptDb(): string | null {
  if (process.env.KEPT_DB === 'none') return null
  if (process.env.KEPT_DB) return resolve(process.env.KEPT_DB)
  const up = join(root, '..')
  for (const d of readdirSync(up).filter((x) => x.startsWith('event-')).sort().reverse()) {
    const f = join(up, d, 'lab02.sqlite.gz')
    if (existsSync(f)) return f
  }
  return null
}

/** The same name the site asks for: `keptKey` of the standalone server. */
function keptKey(session: string, rejoinCode: string): string {
  return createHash('sha256').update(`${normalizeCode(session)}:${normalizeCode(rejoinCode)}`).digest('hex').slice(0, 40)
}

function writeKept(file: string): number {
  let path = file
  let tmp: string | null = null
  if (file.endsWith('.gz')) {
    tmp = mkdtempSync(join(tmpdir(), 'lab02-kept-'))
    path = join(tmp, 'lab02.sqlite')
    writeFileSync(path, gunzipSync(readFileSync(file)))
  }
  const db = new DatabaseSync(path, { readOnly: true })
  type Row = { code: string; label: string; created: number; player_id: string; rejoin_code: string; card: string; review: Uint8Array | null; base: Uint8Array | null }
  const rows = db.prepare(`
    SELECT s.code, s.label, s.created, r.player_id, a.rejoin_code, r.card, r.review, b.data AS base
    FROM session s
    JOIN result r ON r.code = s.code
    JOIN auth a ON a.code = s.code AND a.player_id = r.player_id AND a.role = 'player' AND a.rejoin_code IS NOT NULL
    LEFT JOIN review_base b ON b.code = s.code AND b.hash = r.base
    WHERE s.kind = 'multi' AND s.closed IS NOT NULL
    GROUP BY s.code, r.player_id`).all() as unknown as Row[]
  let n = 0
  mkdirSync(join(pub, 'kept'), { recursive: true })
  for (const row of rows) {
    const card = ReportCard.safeParse(JSON.parse(row.card))
    if (!card.success) { console.warn(`warning  kept result of ${row.code}: a report card does not fit this build and is left out`); continue }
    let review: unknown = null
    if (row.review && row.base) {
      // The art of that session is kept under one address, whatever the pack of the site is by now.
      const text = JSON.stringify({ ...(JSON.parse(gunzipSync(row.base).toString()) as object), ...(JSON.parse(gunzipSync(row.review).toString()) as object) })
        .replace(/\/pack-art\/[0-9a-f]{12}\//g, '/pack-art/kept/')
      const checked = Review.safeParse(JSON.parse(text))
      if (checked.success) review = checked.data
      else console.warn(`warning  kept result of ${row.code}: a game to look at again does not fit this build (${checked.error.issues[0]?.path.join('.')})`)
    }
    const game = { summary: { session: row.code, label: row.label, startedAtMs: row.created, name: card.data.practice.name }, card: card.data, review }
    writeFileSync(join(pub, 'kept', `${keptKey(row.code, row.rejoin_code)}.json`), JSON.stringify(game))
    n++
  }
  db.close()
  if (tmp) rmSync(tmp, { recursive: true, force: true })
  if (n) for (const f of pack.artFiles) {
    const to = join(pub, 'pack-art', 'kept', f)
    mkdirSync(dirname(to), { recursive: true })
    cpSync(join(dir, 'art', f), to)
  }
  return n
}

const from = keptDb()
const kept = from ? writeKept(from) : 0
writeFileSync(join(out, 'manifest.json'), JSON.stringify({ hash: short, packUrl: `/pack/${short}.json`, kept }) + '\n')
console.log(`pack ${short} from ${dir}: ${pack.systemIds.length} health system(s), ${pack.artFiles.length} art files${kept ? `, ${kept} kept results from ${from}` : ''}`)
