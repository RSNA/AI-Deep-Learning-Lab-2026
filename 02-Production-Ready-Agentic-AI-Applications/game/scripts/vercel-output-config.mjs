// Writes the config of a prebuilt Vercel deployment (Build Output API, version 3) from
// vercel.json: the headers, then the files as they are, then the start page for every address
// that is not a file, so that `/play` and `/result/…` open the game.
import { readFileSync } from 'node:fs'

const v = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
const routes = []
for (const h of v.headers ?? []) {
  routes.push({ src: `^${h.source}$`, headers: Object.fromEntries(h.headers.map((x) => [x.key, x.value])), continue: true })
}
routes.push({ handle: 'filesystem' })
for (const r of v.rewrites ?? []) routes.push({ src: `^${r.source}$`, dest: r.destination })
process.stdout.write(JSON.stringify({ version: 3, routes }, null, 2) + '\n')
