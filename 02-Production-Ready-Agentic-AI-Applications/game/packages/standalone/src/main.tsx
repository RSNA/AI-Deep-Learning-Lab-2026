// The standalone game (engineering spec, section 17): the single-player game as a static site.
// The pages are the ones of the client. What they ask of a server is answered in this browser,
// by a server that runs the same engine on the pack that ships with the site.
import { StrictMode, useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Pack } from '@lab02/content-schema'
import '../../client/src/styles/theme.css'
import '../../client/src/styles/base.css'
import '../../client/src/styles/phase1.css'
import '../../client/src/styles/phase2.css'
import '../../client/src/styles/firstbuild.css'
import '../../client/src/styles/phase3.css'
import '../../client/src/styles/slides.css'
import '../../client/src/styles/card.css'
import { BUILD, installLocalServer, reloadForNewBuild } from '../../client/src/lib/net.ts'
import { initTheme } from '../../client/src/lib/theme.ts'
import { PlayPage } from '../../client/src/pages/Play.tsx'
import { ResultPage } from '../../client/src/pages/Result.tsx'
import { LandingPage } from '../../client/src/pages/Landing.tsx'
import { StartPage } from '../../client/src/pages/Start.tsx'
import { LocalServer, type Channel } from './local/server.ts'
import { browserStorage } from './local/storage.ts'

initTheme()

// A tab that was opened before a release asks for a part of the old build that is gone. The
// page loads again, on the new build, and the game is where it was: it is kept in the browser.
window.addEventListener('vite:preloadError', (ev) => {
  ev.preventDefault()
  reloadForNewBuild()
})

function App() {
  const [path, setPath] = useState(() => location.pathname + location.search)
  const go = useCallback((to: string) => {
    if (to !== location.pathname + location.search + location.hash) history.pushState(null, '', to)
    setPath(location.pathname + location.search)
  }, [])
  useEffect(() => {
    const on = () => setPath(location.pathname + location.search)
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, [])
  const pathname = path.split('?')[0]!
  const known = pathname === '/' || pathname === '/home' || pathname === '/play' || /^\/result(?:\/[A-Za-z0-9]{4,8})?\/?$/.test(pathname)
  // An address of the game with a facilitator (a join link, the console, the projector) leads to the start page.
  useEffect(() => {
    if (!known) history.replaceState(null, '', '/')
  }, [known])
  if (pathname === '/play') return <PlayPage go={go} />
  const res = /^\/result(?:\/([A-Za-z0-9]{4,8}))?\/?$/.exec(pathname)
  if (res) return <ResultPage key={res[1] ?? ''} code={res[1] ?? null} go={go} />
  // The landing page says what the game is. The start page (`/home`) sets up a new game and lists the games of this browser.
  if (pathname === '/home') return <StartPage go={go} />
  return <LandingPage go={go} />
}

/** Tabs of one browser tell each other who plays a game, so that it is played in one tab at a time. */
function tabChannel(): Channel | null {
  if (typeof BroadcastChannel === 'undefined') return null
  const bc = new BroadcastChannel('lab02-standalone')
  const channel: Channel = { postMessage: (msg) => bc.postMessage(msg), onmessage: null }
  bc.onmessage = (ev) => channel.onmessage?.({ data: ev.data })
  return channel
}

async function boot(): Promise<void> {
  const root = createRoot(document.getElementById('root')!)
  try {
    const [res, storage] = await Promise.all([fetch(__PACK_URL__), browserStorage()])
    if (!res.ok) throw new Error(`the game content did not load (${res.status})`)
    const pack = (await res.json()) as Pack
    const server = new LocalServer({
      pack, storage, origin: location.origin, build: BUILD, channel: tabChannel(),
      // Results of sessions that ran on a server, where this site keeps any: one file a practice.
      ...(__KEPT__ ? { kept: async (key: string) => { const r = await fetch(`/kept/${key}.json`); return r.ok ? await r.json() : null } } : {}),
    })
    installLocalServer(server)
    // A page that is hidden may never run again, so the game is written the moment it is.
    window.addEventListener('pagehide', () => server.flush())
    document.addEventListener('visibilitychange', () => { if (document.hidden) server.flush() })
    root.render(<StrictMode><App /></StrictMode>)
  } catch (err) {
    console.error('lab02: the game did not start', err)
    root.render(
      <main style={{ maxWidth: 520, margin: '0 auto', padding: '48px 16px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h1>The game did not load</h1>
        <p style={{ fontSize: 16 }}>Something went wrong while the game was loading, most likely the connection. Your saved games are safe in this browser.</p>
        <button type="button" className="btn go" style={{ alignSelf: 'flex-start' }} onClick={() => location.reload()}>Try again</button>
      </main>,
    )
  }
}

void boot()
