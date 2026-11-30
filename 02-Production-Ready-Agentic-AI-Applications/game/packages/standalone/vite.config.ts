import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The standalone game: a static site with the pack inside (engineering spec, section 17).
// `npm run standalone:pack` writes `generated/` first: the pack as one JSON file, its art, and
// the public files of the client.
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))
const manifestFile = here('./generated/manifest.json')
if (!existsSync(manifestFile)) throw new Error('packages/standalone/generated is missing. Run `npm run standalone:pack` first (or `npm run standalone:dev` and `npm run standalone:build`, which do it).')
const manifest = JSON.parse(readFileSync(manifestFile, 'utf8')) as { packUrl: string; hash: string; kept: number }

export default defineConfig({
  plugins: [react()],
  publicDir: here('./generated/public'),
  // The engine reads the types and the helpers of the pack. The loader, which reads the pack
  // from disk, stays out of the browser.
  resolve: { alias: [{ find: /^@lab02\/content-schema$/, replacement: here('../content-schema/src/browser.ts') }] },
  define: {
    __BUILD__: JSON.stringify(`alone-${process.env.BUILD_ID ?? 'dev'}-${manifest.hash}`),
    __PACK_URL__: JSON.stringify(manifest.packUrl),
    __KEPT__: JSON.stringify(manifest.kept > 0),
  },
  server: { host: true, port: Number(process.env.STANDALONE_PORT ?? 5174) },
  preview: { host: true, port: Number(process.env.STANDALONE_PORT ?? 5174), strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false, chunkSizeWarningLimit: 1200 },
})
