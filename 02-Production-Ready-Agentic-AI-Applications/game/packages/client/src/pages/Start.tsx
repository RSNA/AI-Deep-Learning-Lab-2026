// The start page (engineering spec, section 10.2): what a visitor without a join link sees. The
// session a facilitator has open, a single-player game while that is switched on, every game
// this browser played with its result, and the field for a session code.
import { useCallback, useEffect, useState } from 'react'
import { PHASES, normalizeCode, type GameSummary, type OpenSession, type PhasePlan, type SoloPaces, type SoloSpeed } from '@lab02/protocol'
import { COPY, PHASE_NUMBER } from '../copy.ts'
import { minutesText, speedLabel } from '../lib/clock.ts'
import { plainError } from '../lib/errors.ts'
import { api, gamesAreKept, standalone } from '../lib/net.ts'
import { enterGame } from '../lib/player.ts'
import { store, type KeptResult } from '../lib/storage.ts'
import { AvatarPicker, firstAvatar } from '../components/practice.tsx'
import { ThemeButton } from '../components/ui.tsx'
import { TownStrip } from '../components/town.tsx'

/** The day and the time a game started, in the visitor's own time zone. */
export function startedText(ms: number): string {
  return new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

/** What a game is called in a list: a session by its name, a single-player game by when it started. */
export function gameTitle(g: { kind: 'multi' | 'solo'; label: string; startedAtMs: number }): string {
  return g.kind === 'solo' ? startedText(g.startedAtMs) : g.label
}

/**
 * The games this browser kept, as the server knows them now. A game the server no longer
 * holds is dropped from the browser's list, so the list never names a result that is gone.
 */
export function useGames(): { games: GameSummary[] | null; kept: KeptResult[] } {
  const [kept, setKept] = useState<KeptResult[]>(() => store.results())
  const [games, setGames] = useState<GameSummary[] | null>(() => (store.results().length ? null : []))
  useEffect(() => {
    const mine = store.results()
    if (!mine.length) return
    let live = true
    void api.results({ games: mine.map((g) => ({ session: g.session, rejoinCode: g.rejoinCode })) }).then((r) => {
      if (!live) return
      if (!r.ok) { setGames([]); return }
      const held = new Set(r.data.games.map((g) => g.session))
      store.dropResults(mine.filter((g) => !held.has(g.session)).map((g) => g.session))
      setKept(store.results())
      setGames(r.data.games)
    })
    return () => { live = false }
  }, [])
  return { games, kept }
}

export function GameList({ games, kept, go }: { games: GameSummary[]; kept: KeptResult[]; go: (path: string) => void }) {
  // Back into a game that is still open, with the practice this browser holds for it.
  const resume = (g: GameSummary) => {
    const k = kept.find((x) => x.session === g.session)
    if (!k?.token || !k.playerId) { go(`/j/${g.session}#rejoin`); return }
    store.setPlayer({ session: k.session, token: k.token, playerId: k.playerId, rejoinCode: k.rejoinCode })
    go('/play')
  }
  return (
    <div className="gamelist">
      {games.map((g) => (
        <div key={g.session} className="gamerow">
          <span className="ginfo">
            <b>{gameTitle(g)}</b>
            <span className="muted">{COPY.gameKind[g.kind]}{g.kind === 'multi' ? ` · ${startedText(g.startedAtMs)}` : ''} · {g.name}</span>
          </span>
          <span className="gpoints">{g.card ? COPY.gamePoints(g.card.total, g.card.maxTotal) : g.open ? COPY.gameInProgress : COPY.gameNotScored}</span>
          <span className="gbtns">
            {g.open && <button type="button" className="btn small go" onClick={() => resume(g)}>{COPY.gameContinue}</button>}
            {g.card && <button type="button" className="btn small" onClick={() => go(`/result/${g.session}`)}>{COPY.gameResult}</button>}
          </span>
        </div>
      ))}
    </div>
  )
}

/** The paces a player may give a phase, from the shortest time to the longest. Each is a speed of the clock. */
const PACE_SPEEDS: readonly SoloSpeed[] = [2, 1, 0.5, 0.25]
const LAB_PACES: SoloPaces = { planning: 1, development: 1, maintaining: 1 }

/**
 * How long each phase of a single-player game runs (section 17.1). A pace is the speed the clock
 * of a phase starts at, shown as the minutes it gives, so the timer and the Speed buttons of the
 * game mean what they always meant.
 */
function PacePicker({ phases, paces, setPaces }: { phases: PhasePlan; paces: SoloPaces; setPaces: (p: SoloPaces) => void }) {
  const total = PHASES.reduce((t, p) => t + phases[p].playSeconds / paces[p], 0)
  return (
    <div className="pacebox">
      <fieldset className="pace">
        <legend className="lbl">{COPY.paceTitle}</legend>
        <div className="hint">{COPY.paceLine(minutesText(phases[PHASES[0]].playSeconds))}</div>
        {PHASES.map((p) => (
          <div key={p} className="pacerow">
            <span id={`pace-${p}`} className="pacename">{COPY.phaseTag(PHASE_NUMBER[p], phases[p].label)}</span>
            <div className="seg paceseg" role="group" aria-labelledby={`pace-${p}`}>
              {PACE_SPEEDS.map((x) => {
                const min = minutesText(phases[p].playSeconds / x)
                return (
                  <button key={x} type="button" aria-pressed={paces[p] === x} aria-label={COPY.paceOption(min, speedLabel(x))} onClick={() => setPaces({ ...paces, [p]: x })}>
                    <span className="pacemin">{COPY.paceMinutes(min)}</span>
                    <span className="pacesub">{x === 1 ? `${speedLabel(x)} · ${COPY.paceUsual}` : speedLabel(x)}</span>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
        <div className="pacetotal" role="status">{COPY.paceTotal(minutesText(total))}</div>
        <p className="pacenote">{COPY.paceSpeed}</p>
      </fieldset>
    </div>
  )
}

function SoloForm({ rule, go, needsPasscode, phases }: { rule: { min: number; max: number }; go: (path: string) => void; needsPasscode: boolean; phases?: PhasePlan | undefined }) {
  const [last] = useState(() => store.last())
  const [paces, setPaces] = useState<SoloPaces>(LAB_PACES)
  const [avatar, setAvatar] = useState<string>(() => firstAvatar(last))
  const [name, setName] = useState(() => last?.name ?? '')
  const [passcode, setPasscode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setErr(null)
    const r = await api.solo({ name, avatar, ...(needsPasscode ? { passcode } : {}), ...(phases ? { paces } : {}) })
    setBusy(false)
    if (!r.ok) { setErr(r.error); return }
    enterGame(r.data, { name: name.trim(), label: COPY.soloWord, kind: 'solo' })
    go('/play')
  }
  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <AvatarPicker avatar={avatar} setAvatar={setAvatar} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label className="lbl" htmlFor="solo-practice">{COPY.namePractice}</label>
        <input id="solo-practice" className="field" autoComplete="off" maxLength={rule.max + 8} value={name} onChange={(e) => setName(e.target.value)} aria-describedby="solo-err" />
        {err && err !== 'wrong_passcode' && <div id="solo-err" className="err" role="alert">{plainError(err, rule)}</div>}
      </div>
      {needsPasscode && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label className="lbl" htmlFor="solo-passcode">{COPY.soloPasscode}</label>
          <input id="solo-passcode" className="field" type="password" autoComplete="off" maxLength={200} value={passcode} onChange={(e) => setPasscode(e.target.value)} aria-describedby="solo-pass-hint solo-pass-err" />
          <div id="solo-pass-hint" className="hint">{COPY.soloPasscodeHint}</div>
          {err === 'wrong_passcode' && <div id="solo-pass-err" className="err" role="alert">{COPY.soloPasscodeWrong}</div>}
        </div>
      )}
      {phases && <PacePicker phases={phases} paces={paces} setPaces={setPaces} />}
      <button className="btn go big startsolo" type="submit" disabled={busy || name.trim().length < rule.min || (needsPasscode && !passcode)}
        title={name.trim().length < rule.min ? COPY.soloNeedsName : needsPasscode && !passcode ? COPY.soloNeedsPasscode : undefined}>{busy ? COPY.soloStarting : standalone() ? COPY.aloneStart : COPY.soloStart}</button>
    </form>
  )
}

export function StartPage({ go }: { go: (path: string) => void }) {
  const [open, setOpen] = useState<OpenSession | null>(null)
  const [code, setCode] = useState('')
  const [bad, setBad] = useState(false)
  const { games, kept } = useGames()
  const alone = standalone()
  const load = useCallback(() => api.open().then((r) => { if (r.ok) setOpen(r.data) }), [])
  useEffect(() => {
    void load()
    // Only a server can open a session while this page is shown.
    if (alone) return
    const id = setInterval(() => void load(), 10_000)
    return () => clearInterval(id)
  }, [load, alone])
  const yourGames = games && games.length > 0 && (
    <section className="panel">
      <div className="panel-head lav">{COPY.yourGames}</div>
      <div className="panel-body">
        <div className="hint">{COPY.yourGamesLine}</div>
        <GameList games={games} kept={kept} go={go} />
      </div>
    </section>
  )
  return (
    <div style={{ minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
      <TownStrip height={160}><div className="cornerbtn"><ThemeButton plain /></div></TownStrip>
      <main style={{ maxWidth: 640, width: '100%', margin: '0 auto', padding: '18px 16px 28px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {alone && <button type="button" className="linkbtn" style={{ alignSelf: 'flex-start', paddingTop: 0 }} onClick={() => go('/')}>← {COPY.toLanding}</button>}
          <div className="eyebrow" style={{ fontSize: 13 }}>{COPY.eyebrow}</div>
          {(open?.title || alone) && <h1 className="start-title">{alone ? COPY.aloneHeading : open?.title}</h1>}
          {!alone && <p className="muted" style={{ fontSize: 16 }}>{COPY.startIntro}</p>}
        </div>

        {alone && yourGames}

        {open?.session ? (
          <section className="panel newgame">
            <div className="panel-head">{COPY.liveTitle}</div>
            <div className="panel-body">
              <div style={{ fontWeight: 800, fontSize: 17 }}>{open.session.label}</div>
              <div className="hint">{COPY.liveLine}</div>
              <button type="button" className="btn go big" onClick={() => go(`/j/${open.session!.code}`)}>{COPY.liveJoin}</button>
            </div>
          </section>
        ) : open && !alone && <p className="muted" role="status">{COPY.noLive}</p>}

        {open && (
          <section className="panel">
            <div className="panel-head sun">{alone ? COPY.aloneTitle : COPY.soloTitle}</div>
            <div className="panel-body">
              {open.solo ? (
                <>
                  <p style={{ fontSize: 15, lineHeight: 1.45 }}>{alone ? COPY.aloneLine : COPY.soloLine}</p>
                  {alone && <div className="hint" role={gamesAreKept() ? undefined : 'status'}>{gamesAreKept() ? COPY.aloneGamesLine : COPY.aloneNotKept}</div>}
                  <SoloForm rule={open.nameRule} go={go} needsPasscode={open.soloPasscode} phases={alone ? open.phases : undefined} />
                </>
              ) : <p className="muted" role="status">{COPY.soloOff}</p>}
            </div>
          </section>
        )}

        {!alone && yourGames}

        {!alone && <form onSubmit={(e) => {
          e.preventDefault()
          const c = normalizeCode(code)
          if (!/^[A-Z0-9]{4,8}$/.test(c)) { setBad(true); return }
          go(`/j/${c}`)
        }} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label className="lbl" htmlFor="code">{COPY.haveCode}</label>
          <div className="coderow">
            <input id="code" className="field code" value={code} onChange={(e) => { setCode(e.target.value); setBad(false) }} maxLength={8} autoComplete="off" aria-describedby="code-hint code-err" />
            <button className="btn" type="submit">{COPY.go}</button>
          </div>
          <div id="code-hint" className="hint">{COPY.noSessionHint}</div>
          {bad && <div id="code-err" className="err" role="alert">{COPY.codeRule}</div>}
        </form>}
      </main>
    </div>
  )
}
