// The landing page of the standalone game (engineering spec, section 17.1): what the game is,
// where it comes from and how it plays. Its button leads to the start page (`/home`), where a
// player sets up a new game or goes back to one of theirs.
import { useEffect, useState } from 'react'
import { PHASES, type PhaseId, type PhasePlan } from '@lab02/protocol'
import { COPY, PHASE_NUMBER } from '../copy.ts'
import { minutesText } from '../lib/clock.ts'
import { api } from '../lib/net.ts'
import { store } from '../lib/storage.ts'
import { ThemeButton } from '../components/ui.tsx'
import { TownStrip } from '../components/town.tsx'

/** The tone of each phase, as the slide of the three phases colours them. */
const TONE: Record<PhaseId, string> = { planning: 'sky', development: 'sun', maintaining: 'go' }

export function LandingPage({ go }: { go: (path: string) => void }) {
  const [phases, setPhases] = useState<PhasePlan | null>(null)
  const [hasGames] = useState(() => store.results().length > 0)
  useEffect(() => {
    let live = true
    void api.open().then((r) => { if (live && r.ok && r.data.phases) setPhases(r.data.phases) })
    return () => { live = false }
  }, [])
  const play = (
    <button type="button" className="btn go big lp-play" onClick={() => go('/home')}>{COPY.landingPlay} →</button>
  )
  return (
    <div style={{ minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
      <TownStrip><div className="cornerbtn"><ThemeButton plain /></div></TownStrip>
      <main className="lp">
        <section className="lp-hero">
          <div className="lp-title">
            <div className="eyebrow" style={{ fontSize: 13 }}>{COPY.eyebrow}</div>
            <h1>{COPY.aloneHeading}</h1>
          </div>
          <div className="lp-intro">
            <p className="lp-lead">{COPY.aloneLead}</p>
            <div className="lp-ctas">
              {play}
              {hasGames && <button type="button" className="btn lp-games" onClick={() => go('/home')}>{COPY.landingGames}</button>}
            </div>
          </div>
          <aside className="panel lp-origin">
            <div className="panel-head sun">{COPY.originTitle}</div>
            <div className="panel-body"><p>{COPY.landingOrigin}</p></div>
          </aside>
        </section>

        <section className="lp-section" aria-labelledby="lp-how">
          <h2 id="lp-how" className="lp-h2">{COPY.howTitle}</h2>
          <div className="lp-cards">
            {PHASES.map((p) => (
              <div key={p} className={`lp-card st-${TONE[p]}`}>
                <div className="lp-card-head">
                  <span className="lp-tag">{COPY.phaseWord(PHASE_NUMBER[p])}</span>
                  <span>{phases?.[p].label ?? ''}</span>
                </div>
                <div className="lp-card-text">
                  <p>{COPY.phaseBlurb[p]}</p>
                  {phases && <span className="lp-mins">{COPY.phaseMinutes(minutesText(phases[p].playSeconds))}</span>}
                </div>
              </div>
            ))}
          </div>
          <p className="lp-flow">{COPY.howFlow}</p>
        </section>

        <section className="panel">
          <div className="panel-head lav">{COPY.knowTitle}</div>
          <div className="panel-body">
            <dl className="lp-know">
              {COPY.know.map((k) => (
                <div key={k.term} className="lp-know-row">
                  <dt>{k.term}</dt>
                  <dd>{k.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head sky">{COPY.aboutTitle}</div>
          <div className="panel-body">
            <p className="lp-about">{COPY.aboutBy}</p>
            <a className="linkbtn lp-source" href={COPY.aboutSourceUrl} target="_blank" rel="noreferrer">{COPY.aboutSource}</a>
          </div>
        </section>

        <div className="lp-end">{play}</div>
      </main>
    </div>
  )
}
