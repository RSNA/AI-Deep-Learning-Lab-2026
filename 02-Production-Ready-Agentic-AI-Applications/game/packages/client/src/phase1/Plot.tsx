// A finished investigation on a phone (engineering spec, section 10.4). On a phone the evidence
// is behind another tab, so an investigation whose insight has a plot (a chart, the bars of an
// audit) shows that plot in its own row when it ends, with the way to the whole card. An
// interview already keeps its lines there. The plot stays until the player goes on, opens the
// card, or looks at the Evidence tab.
import { useState } from 'react'
import type { PlanningView, Tile } from '@lab02/protocol'
import { AuditBars, Chart } from './Cards.tsx'
import { P1 } from './copy.ts'

/** For each player and run of the phase: the investigations whose plot is not shown in the list (any more). */
const settled = new Map<string, Set<string>>()

const withPlot = (t: Tile) => t.type === 'chart' || t.type === 'audit'

/** Everything that is done now counts as seen: the player is looking at the evidence. */
export function plotsSeen(who: string, pv: PlanningView): void {
  const s = settled.get(who)
  if (s) for (const t of pv.tiles) s.add(t.investigation)
}

/**
 * The plots to show in the list of investigations. What was done when the list was first drawn
 * in this browser (a refresh, a rejoin) is not shown again.
 */
export function useFreshPlots(who: string, pv: PlanningView): { plotOf: (inv: string) => Tile | null; settle: (inv: string) => void } {
  const [, redraw] = useState(0)
  if (!settled.has(who)) settled.set(who, new Set(pv.tiles.map((t) => t.investigation)))
  const s = settled.get(who)!
  return {
    plotOf: (inv) => {
      if (s.has(inv)) return null
      const tile = pv.tiles.find((t) => t.investigation === inv)?.tile
      return tile && withPlot(tile) ? tile : null
    },
    settle: (inv) => { s.add(inv); redraw((n) => n + 1) },
  }
}

/** The plot of an investigation that has just ended, in its row of the list. */
export function FinishedPlot({ tile, onCard, onGo }: { tile: Tile; onCard: () => void; onGo: () => void }) {
  return (
    <div className="ilines ended iplot" role="status" data-plot>
      <div className="iplot-h">{tile.headline}</div>
      {tile.type === 'chart' && <Chart data={tile.data} />}
      {tile.type === 'audit' && <><div className="cap">{P1.sample(tile.data.sampleSize)}</div><AuditBars data={tile.data} /></>}
      <div className="iend">{P1.plotEnded}</div>
      <div className="iend-btns">
        <button type="button" className="btn small" onClick={onCard}>{P1.readCard}</button>
        <button type="button" className="btn small go" onClick={onGo}>{P1.keepGoing}</button>
      </div>
    </div>
  )
}
