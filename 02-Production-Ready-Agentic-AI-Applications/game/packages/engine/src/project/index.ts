// Projection: the only code that turns pack data into something a browser may see
// (engineering spec, section 9). Every outgoing object is built field by field. Nothing here
// spreads, passes through or strips a pack object.
import { fromPackMap, mapShape, overPools, phase3Build, readyDetails, readyReasons, ruledLines, tileMinutes, type BuildFile, type CanvasMap as PackCanvasMap, type Pack } from '@lab02/content-schema'
import type {
  Board, BoardColumn, BoardRow, Character, Clock, ColumnId, DevelopmentContent, DevelopmentView,
  LadderRung, Moment, PackArt, PhaseId, PhasePlan, PlanningContent, PlanningView, PlayerView, ScreenView, SessionInfo,
  ReviewBase, ReviewMine, SlideView, Standing, StageId, SystemPublic, SystemRef,
} from '@lab02/protocol'
import type { HostDeck, HostInspect, HostPlayerRow, HostView } from '@lab02/protocol/host'
import { COLUMNS, PHASES, PLAY_STAGES, phaseOfStage, resetPhaseOf } from '@lab02/protocol'
import { livePhase, overallPoints, rankOf } from '../leaderboard.ts'
import { PHASE_MODULES } from '../phases/index.ts'
import { bandwidthFree, markOf } from '../phases/planning.ts'
import { developersFree, runsUsed, shownActions, submitted, unlockedOf } from '../phases/development.ts'
import { bestReaders, evaluate, running as runningOf, type Evaluation } from '../canvas.ts'
import { mapHints } from '../hints.ts'
import { actionView, boardNumber, canvasContent, canvasLegend, detailView, incompleteTiles, mapView, marksView, missedView, referenceViews, runningView, tileView } from './canvas.ts'
import { maintainingContent, maintainingInspect, maintainingStatus, maintainingView } from './maintaining.ts'
import { deckSlides, sectionOf } from '../deck.ts'
import { SEGMENT_OF_STAGE, guideLengthMs, kindOf, nextStageOf, shownScene, slidesMirrored, stageLengthMs } from '../session.ts'
import type { DevelopmentState, GameMs, MomentRef, PlayerId, PlayerLetter, PlayerState, SessionState } from '../state.ts'
import { reportCard, reportCardShown } from './reportCard.ts'

export { reportCard, reportCardShown } from './reportCard.ts'

// ------------------------------------------------------------------------------------------
// Session, system, ladder, art
// ------------------------------------------------------------------------------------------
export function systemRefs(s: SessionState, pack: Pack): SystemRef[] {
  return s.systems.map((id, index) => ({ id, index, name: pack.systems[id]!.system.public.name }))
}

export function sessionInfo(s: SessionState, pack: Pack, publicUrl: string): SessionInfo {
  const ph = pack.game.phases
  return {
    code: s.code,
    label: s.label,
    title: pack.game.game.title,
    mode: s.mode,
    kind: kindOf(s),
    systems: systemRefs(s, pack),
    // The address of the site, with no code: the server sends a visitor from there to the
    // session that is open (section 7.2), so a room reads and types one short address.
    joinUrl: publicUrl.replace(/\/$/, ''),
    phaseLabels: { planning: ph.planning.label, development: ph.development.label, maintaining: ph.maintaining.label },
  }
}

/** The game seconds each phase plays in the lab: its timed stage, as the content sets it. */
function labSeconds(pack: Pack): Record<PhaseId, number> {
  const seconds = (phase: PhaseId) => {
    const stage = PLAY_STAGES.find((st) => phaseOfStage(st) === phase)
    return stage ? (stageLengthMs(pack, stage) ?? 0) / 1000 : 0
  }
  return { planning: seconds('planning'), development: seconds('development'), maintaining: seconds('maintaining') }
}

/**
 * The speed of the clock at 1× in each phase of a game of the standalone site (section 17.1).
 * There every phase runs as long as the longest phase of the lab, so a shorter phase runs its
 * clock slower. The game time of every phase stays what the lab had, and it is scored the same.
 */
export function phaseBases(pack: Pack): Record<PhaseId, number> {
  const lab = labSeconds(pack)
  const equal = Math.max(...PHASES.map((p) => lab[p]))
  return { planning: lab.planning / equal, development: lab.development / equal, maintaining: lab.maintaining / equal }
}

/** Each phase by its name and how long it plays at 1× on the standalone site, the same for every phase: what its start page offers to pace (section 17.1). */
export function phasePlan(pack: Pack): PhasePlan {
  const ph = pack.game.phases
  const lab = labSeconds(pack)
  const equal = Math.round(Math.max(...PHASES.map((p) => lab[p])))
  return {
    planning: { label: ph.planning.label, playSeconds: equal },
    development: { label: ph.development.label, playSeconds: equal },
    maintaining: { label: ph.maintaining.label, playSeconds: equal },
  }
}

export function systemPublic(s: SessionState, pack: Pack, systemId: string): SystemPublic {
  const sys = pack.systems[systemId]!.system.public
  return {
    id: systemId,
    index: s.systems.indexOf(systemId),
    name: sys.name,
    setting: sys.setting,
    premise: sys.premise,
    practiceProfile: sys.practice_profile.map((r) => ({ label: r.label, value: r.value })),
    baseline: sys.baseline.map((r) => (r.unit === undefined ? { label: r.label, value: r.value } : { label: r.label, value: r.value, unit: r.unit })),
    cast: peopleOf(pack, systemId).map(characterView),
    banter: (pack.systems[systemId]!.story?.banter ?? []).map((b) => ({
      id: b.id, lines: b.lines.map((l) => ({ speaker: l.speaker, text: l.text })),
    })),
  }
}

/** Everyone in a practice: the cast of system.yaml, then the extras of the system. */
function peopleOf(pack: Pack, systemId: string): Pack['characters'][number][] {
  const ids = pack.systems[systemId]!.system.public.cast
  const cast = ids.map((id) => pack.characters.find((x) => x.id === id)!)
  const extras = pack.characters.filter((c) => c.extra && (c.system === systemId || c.system === 'all') && !ids.includes(c.id))
  return [...cast, ...extras]
}

function characterView(c: Pack['characters'][number]): Character {
  const look: Character['look'] = {}
  const l = c.look
  if (l?.hair !== undefined) look.hair = l.hair
  if (l?.hair_style !== undefined) look.hairStyle = l.hair_style
  if (l?.skin !== undefined) look.skin = l.skin
  if (l?.top !== undefined) look.top = l.top
  if (l?.detail !== undefined) look.detail = l.detail
  return {
    id: c.id, name: c.public.name, role: c.public.role, portrait: c.public.portrait,
    look, extra: !!c.extra, clickLines: [...(c.click_lines ?? [])],
  }
}

export function ladder(pack: Pack): LadderRung[] {
  const classes = pack.game.phases.planning.classes
  return pack.game.ladder.map((r) => {
    const c = classes.find((x) => x.rungs.includes(r.rung))!
    return { rung: r.rung, label: r.label, fitsWhen: r.fits_when, example: r.example, classId: c.id, classShort: c.short }
  })
}

export function packArt(pack: Pack): PackArt {
  const portraits: string[] = []
  for (const f of pack.artFiles) {
    const m = /^portraits\/([a-z0-9_-]+)\.png$/.exec(f)
    if (m) portraits.push(m[1]!)
  }
  return {
    base: `/pack-art/${pack.hash.slice(0, 12)}/`,
    portraits,
    room: pack.artFiles.includes('room/room_day.png') && pack.artFiles.includes('room/scene.json'),
  }
}

export function clockView(s: SessionState, pack: Pack, clk: { gameMs: GameMs; running: boolean; scale: number; base?: number }): Clock {
  const guide = guideLengthMs(pack, s.stage)
  return {
    gameMs: clk.gameMs,
    running: clk.running,
    scale: clk.scale,
    ...(clk.base !== undefined ? { base: clk.base } : {}),
    stage: s.stage,
    stageEndsAtMs: s.stageEndsAtMs,
    guideEndsAtMs: guide === null ? null : s.stageStartedMs + guide,
    warnings: [...pack.game.clock.warnings_seconds_left],
  }
}

// ------------------------------------------------------------------------------------------
// Phase 1
// ------------------------------------------------------------------------------------------
export function planningContent(s: SessionState, pack: Pack, playerId: PlayerId): PlanningContent {
  const p = s.players[playerId]!
  const sp = pack.systems[p.system]!
  const rules = pack.game.phases.planning
  const brief = sp.story?.briefs?.planning
  const stands = pack.game.story_time?.planning?.investigation_stands_for ?? {}
  return {
    phase: 'planning',
    brief: brief ? { from: brief.from, title: brief.title, text: brief.text } : null,
    rules: {
      bandwidth: rules.investigations.bandwidth,
      economy: (rules.scoring.economy?.max ?? 0) > 0,
      classes: rules.class_order.map((id) => {
        const c = rules.classes.find((x) => x.id === id)!
        return { id: c.id, label: c.label, short: c.short, fitsWhen: c.fits_when, rungs: [...c.rungs], capacity: c.capacity }
      }),
    },
    problems: (sp.problems ?? []).map((x) => ({ id: x.id, title: x.public.title, description: x.public.description })),
    investigations: (sp.insights ?? []).map((x) => ({
      id: x.id, method: x.method, character: x.character,
      title: x.public.title, teaser: x.public.teaser,
      bandwidth: x.bandwidth, seconds: x.seconds,
      storyTime: stands[String(x.bandwidth)] ?? null,
    })),
  }
}

/** The interview lines of a running investigation that are out so far. */
function releasedLines(pack: Pack, p: PlayerState, id: string, released: number): string[] {
  const inv = pack.systems[p.system]!.insights!.find((x) => x.id === id)!
  if (inv.tile.type !== 'quote') return []
  return inv.tile.data.text.split('\n').slice(0, released)
}

function planningView(s: SessionState, pack: Pack, p: PlayerState): PlanningView | null {
  const st = p.planning
  if (!st) return null
  const closed = s.closedPhases.includes('planning')
  const sp = pack.systems[p.system]!
  let reveal: PlanningView['reveal'] = null
  if (closed && st.result) {
    reveal = {
      problems: (sp.problems ?? []).map((x) => {
        const out: NonNullable<PlanningView['reveal']>['problems'][number] = {
          id: x.id, class: x.key.class, tier: x.key.tier, flagship: x.key.flagship, rationale: x.key.rationale,
        }
        if (x.key.burden) out.burden = { kind: x.key.burden.kind, size: x.key.burden.size, note: x.key.burden.note }
        return out
      }),
      graded: st.result.graded.map((g) => ({ problem: g.problem, picked: g.picked, points: g.points })),
      classify: st.result.classify, flagship: st.result.flagship,
      // A result stored before the economy part existed has neither field.
      economy: st.result.economy ?? 0,
      investigations: { started: st.result.investigations?.started ?? 0, total: st.result.investigations?.total ?? 0 },
    }
  }
  const picks: Record<string, string> = {}
  for (const [k, v] of Object.entries(st.picks)) picks[k] = v
  return {
    status: closed ? 'closed' : st.submittedAtMs !== null ? 'submitted' : 'playing',
    bandwidthFree: bandwidthFree(pack, p),
    running: st.running.map((r) => ({ id: r.id, startedAtMs: r.startedAtMs, completesAtMs: r.completesAtMs, lines: releasedLines(pack, p, r.id, r.released) })),
    tiles: st.done.map((d) => ({
      investigation: d.id, unlockedAtMs: d.atMs,
      tile: tileView(sp.insights!.find((x) => x.id === d.id)!.tile),
    })),
    picks,
    reveal,
  }
}


// ------------------------------------------------------------------------------------------
// Phase 2: the canvas
// ------------------------------------------------------------------------------------------
export function developmentContent(s: SessionState, pack: Pack, playerId: PlayerId): DevelopmentContent {
  const p = s.players[playerId]!
  const sp = pack.systems[p.system]!
  const b = sp.build!
  const shown = { unlocked: unlockedOf(pack, p), actions: shownActions(pack, p) }
  return {
    phase: 'development',
    ...canvasContent(pack, sp, b, {
      brief: sp.story?.briefs?.development, validations: b.validate.runs, freeValidations: b.validate.free ?? 0, validateSeconds: b.validate.seconds,
      actionGroups: pack.game.phases.development.action_groups ?? [],
    }, shown),
    actions: shown.actions.map(actionView),
  }
}

function developmentView(s: SessionState, pack: Pack, p: PlayerState): DevelopmentView | null {
  const st = p.development
  if (!st) return null
  const b = pack.systems[p.system]!.build!
  const show = pack.game.phases.development.show_running ?? true
  const closed = s.closedPhases.includes('development')
  const reasons = readyReasons(st.map, b)
  const run = runningOf(st.map, b)
  const insights: DevelopmentView['insights'] = []
  for (const d of st.actionsDone) {
    const a = b.actions.find((x) => x.id === d.id)
    if (a?.insight) insights.push({ action: a.id, tile: tileView(a.insight) })
  }
  let reveal: DevelopmentView['reveal'] = null
  if (closed && st.result) {
    const ref = fromPackMap(b.key.reference.map)
    const refEval = evaluate(ref, b)
    reveal = {
      accuracy: st.result.accuracy, raw: st.result.raw,
      cases: b.cases.map((k) => ({ title: k.public.title, text: k.public.text, solved: st.result!.perCase[k.id] ?? 0, reference: refEval.perCase[k.id] ?? 0 })),
      reference: { map: mapView(ref), summary: b.key.reference.public_summary, accuracy: refEval.accuracy },
      references: referenceViews(b, b),
    }
  }
  const sub = submitted(st)
  return {
    money: st.money,
    developers: { total: b.budget.developers, free: developersFree(pack, p) },
    board: boardNumber({ unlocked: unlockedOf(pack, p), actions: shownActions(pack, p) }),
    unlocked: [...unlockedOf(pack, p)].sort(),
    marks: marksView(b, st.actionsDone.map((d) => d.id)),
    actionsDone: st.actionsDone.map((d) => ({ id: d.id, atMs: d.atMs })),
    actionsRunning: st.actionsRunning.map((r) => ({ id: r.id, startedAtMs: r.startedAtMs, completesAtMs: r.completesAtMs })),
    insights,
    map: mapView(st.map),
    ready: { ok: reasons.length === 0, reasons: [...reasons], details: readyDetails(st.map, b).map(detailView) },
    lineAdvice: ruledLines(st.map, b).filter((x) => !x.rule.refuse).map((x) => ({ from: x.line.from, to: x.line.to, text: x.rule.text })),
    tileMinutes: show ? { ...tileMinutes(st.map, b) } : {},
    rushed: overPools(st.map, b).filter((o) => o.rush).map((o) => ({ pool: o.pool, used: o.used, max: o.max, tiles: [...o.tiles] })),
    flags: { stray: run.stray, incomplete: incompleteTiles(b, st.map), privateData: run.privateData },
    running: show ? runningView(run.running, st.map, b) : null,
    validationsLeft: Math.max(0, b.validate.runs - runsUsed(b, st)),
    validating: st.validating ? { id: st.validating.id, startedAtMs: st.validating.startedAtMs, completesAtMs: st.validating.completesAtMs } : null,
    validations: st.validations.map((v, i) => ({
      id: v.id, atMs: v.atMs, map: mapView(v.map), accuracy: v.accuracy, unhurried: v.unhurried ?? null, rank: v.rank, of: v.of,
      free: i < (b.validate.free ?? 0),
      missed: missedView(b, v.missed, v.map, { unlocked: unlockedOf(pack, p), actions: shownActions(pack, p) }),
      note: v.note ? b.notes.find((n) => n.id === v.note)?.text ?? null : null,
      running: show ? runningView(v.running, v.map, b) : null,
    })),
    submitId: closed ? st.result?.validation ?? null : sub?.id ?? null,
    reveal,
  }
}

/** A moment for one player, built from what the engine announced. */
export function moment(s: SessionState, pack: Pack, playerId: PlayerId, ref: MomentRef): Moment | null {
  const p = s.players[playerId]
  if (!p) return null
  const sp = pack.systems[p.system]!
  switch (ref.type) {
    case 'interview_line': {
      const inv = sp.insights?.find((x) => x.id === ref.investigation)
      if (!inv || inv.tile.type !== 'quote') return null
      const text = inv.tile.data.text.split('\n')[ref.index]
      if (text === undefined) return null
      return { kind: 'interview_line', investigation: inv.id, speaker: inv.tile.data.speaker, index: ref.index, text }
    }
    case 'tile':
      return { kind: 'tile', investigation: ref.investigation }
    case 'dialogue': {
      const d = sp.story?.dialogue?.find((x) => x.id === ref.id)
      return d ? { kind: 'dialogue', id: d.id, speaker: d.speaker, text: d.text } : null
    }
    case 'letter':
      return { kind: 'letter', phase: ref.phase }
    case 'insight':
      return { kind: 'insight', action: ref.action }
    case 'validated':
      return { kind: 'validated', id: ref.id }
    case 'report':
      return { kind: 'report', period: ref.period }
    case 'news':
      return { kind: 'news', id: ref.id }
    case 'announcement':
      return { kind: 'announcement', from: ref.from, text: ref.text }
  }
}

// ------------------------------------------------------------------------------------------
// The player view
// ------------------------------------------------------------------------------------------
export function playerView(s: SessionState, pack: Pack, playerId: PlayerId, rejoinCode: string, playedAtMs: number | null = null, site: SlideSite = NO_SITE): PlayerView {
  const p = s.players[playerId]!
  const pts = (ph: PhaseId) => {
    const r = p.results[ph]
    return r ? { points: r.points, band: pack.game.scoring.score_bands.find((b) => b.id === r.band)?.label ?? null } : null
  }
  return {
    rev: p.rev,
    me: { id: p.id, name: p.name, avatar: p.avatar, system: p.system, rejoinCode },
    stage: s.stage,
    run: s.run ?? 0,
    points: {
      planning: pts('planning'), development: pts('development'), maintaining: pts('maintaining'),
      total: overallPoints(s, p),
    },
    planning: planningView(s, pack, p),
    development: developmentView(s, pack, p),
    maintaining: maintainingView(s, pack, p),
    inbox: p.inbox.map((m) => {
      const item: PlayerView['inbox'][number] = { id: m.id, kind: m.kind, from: m.from, text: m.text, atMs: m.atMs }
      if (m.title !== undefined) item.title = m.title
      return item
    }),
    reportCard: reportCardShown(s) ? reportCard(s, pack, playerId, rejoinCode, playedAtMs) : null,
    slide: slidesMirrored(s, pack) ? slideView(s, pack, s.screen.slide, site) : null,
    waiting: waitingView(s, pack, p, site),
    solo: soloView(s, pack),
  }
}

/** The phase on stage that this player has no part in: the one they wait out, or one they missed. */
function sittingOut(s: SessionState, p: PlayerState): PhaseId | null {
  const phase = resetPhaseOf(s.stage)   // the phase of a play stage, of its reveal and of the break after it
  if (!phase) return null
  return p.waitingFor === phase || !!p.missed?.includes(phase) ? phase : null
}

/** What a player who sits a phase out looks at: the slides that were shown so far (section 6.4). */
function waitingView(s: SessionState, pack: Pack, p: PlayerState, site: SlideSite): PlayerView['waiting'] {
  const phase = sittingOut(s, p)
  if (!phase) return null
  const slides = (s.shown ?? []).map((i) => slideView(s, pack, i, site)).filter((x): x is SlideView => x !== null)
  return { phase, slides }
}

/** What the player of a single-player game may do to move it on (section 6.14). */
function soloView(s: SessionState, pack: Pack): PlayerView['solo'] {
  if (kindOf(s) !== 'solo') return null
  const timed = s.stageEndsAtMs !== null
  const sec = slidesMirrored(s, pack) ? sectionOf(pack, s.stage) : null
  return {
    next: timed || s.closed ? null : nextStageOf(s.stage),
    timed,
    slide: sec ? { first: s.screen.slide <= sec.start, last: s.screen.slide >= sec.start + sec.count - 1 } : null,
  }
}

/**
 * A game to look at again (section 7.5): the part of one practice. It is the view the player
 * holds, without what belongs to the live session (a mirrored slide, the waiting room, the
 * controls of a single-player game), so the page that shows it later reads it as a game that ended.
 */
export function reviewMine(s: SessionState, pack: Pack, playerId: PlayerId, rejoinCode: string, playedAtMs: number | null): ReviewMine {
  return {
    view: { ...playerView(s, pack, playerId, rejoinCode, playedAtMs), slide: null, waiting: null, solo: null },
    standing: standing(s, pack, playerId),
  }
}

/** The part of a game to look at again that the practices of one health system share. */
export function reviewBase(s: SessionState, pack: Pack, playerId: PlayerId, publicUrl: string): ReviewBase {
  const p = s.players[playerId]!
  const content: ReviewBase['content'] = []
  if (p.planning) content.push(planningContent(s, pack, playerId))
  if (p.development) content.push(developmentContent(s, pack, playerId))
  if (p.maintaining) content.push(maintainingContent(s, pack, playerId))
  return { session: sessionInfo(s, pack, publicUrl), system: systemPublic(s, pack, p.system), ladder: ladder(pack), art: packArt(pack), content }
}

// ------------------------------------------------------------------------------------------
// Slides
// ------------------------------------------------------------------------------------------
/** The players whose Phase 1 is scored. */
function planningDone(s: SessionState): PlayerState[] {
  if (!s.closedPhases.includes('planning')) return []
  return s.order.map((id) => s.players[id]!).filter((p) => !p.removed && p.acted.planning && p.planning?.result)
}

/**
 * A room statistic that a slide shows live (`live_stat`, section 6.10). Two are drawn so far:
 * the share of the room that found the agent project, as one number, and how well the room
 * placed the problems of each class, as bars. The others show nothing until Step 11.
 */
function liveStat(s: SessionState, name: string): SlideView['stat'] {
  if (name !== 'flagship_hit_rate') return null
  const label = 'of the room found the agent project'
  const done = planningDone(s)
  if (!done.length) return { label, value: '–' }
  const hits = done.filter((p) => (p.planning!.result!.flagship ?? 0) > 0).length
  return { label, value: `${Math.round((100 * hits) / done.length)}%` }
}

const CLASS_TONES = ['lav', 'sky', 'sun', 'go'] as const
const SYSTEM_TONES = ['sky', 'sun', 'rose', 'go'] as const
type Chart = SlideView['charts'][number]

/**
 * A room statistic that is a set of bars. `sorting_by_class`: per class, from the top of the
 * ladder down, the share of its problems the room placed right. `flagship_by_system`: per
 * health system, the share of its practices that found the agent project. Before Phase 1 is
 * scored the bars have no value, so a host who looks through the deck sees that a chart
 * belongs on the slide. A chart without a single value says why in one line: the phase is not
 * scored yet, or it is and nobody played it. In a single-player game the room is one player.
 */
function liveChart(s: SessionState, pack: Pack, name: string): Chart | null {
  const done = planningDone(s)
  const rules = pack.game.phases.planning
  const solo = kindOf(s) === 'solo'
  const chart = (title: string, bars: Chart['bars']): Chart => ({
    title, bars,
    note: bars.some((b) => b.value !== null) ? null
      : !s.closedPhases.includes('planning') ? 'It fills in when Phase 1 is scored.'
        : solo ? 'You did not play Phase 1 in this game, so there is nothing to draw.'
          : 'Nobody in this session played Phase 1, so there is nothing to draw.',
  })
  if (name === 'sorting_by_class') {
    const bars = rules.class_order.map((cid, i) => {
      const c = rules.classes.find((x) => x.id === cid)!
      let right = 0
      let all = 0
      for (const p of done) {
        const keys = pack.systems[p.system]!.problems ?? []
        for (const g of p.planning!.result!.graded) {
          if (keys.find((k) => k.id === g.problem)?.key.class !== cid) continue
          all++
          if (g.picked === cid) right++
        }
      }
      return { label: c.short, value: all ? Math.round((100 * right) / all) : null, note: all ? `${right} of ${all}` : null, tone: CLASS_TONES[i % CLASS_TONES.length]!, system: null }
    }).reverse()
    return chart(solo ? 'Placed in the right class, in your own game' : 'Placed in the right class, by the room', bars)
  }
  if (name === 'sorting_by_problem') {
    // One bar for every problem of the session's health systems: the share of the room that put
    // it in its class. Until the phase is scored the bars stand in the order of the pack and in
    // one color, so that the chart gives no class away.
    const scored = s.closedPhases.includes('planning')
    const rows = s.systems.flatMap((id) => (pack.systems[id]!.problems ?? []).map((k) => ({ system: id, problem: k })))
    const bars = rows.map(({ system, problem }) => {
      const at = rules.class_order.indexOf(problem.key.class)
      let right = 0
      let all = 0
      for (const p of done) {
        if (p.system !== system) continue
        const g = p.planning!.result!.graded.find((x) => x.problem === problem.id)
        if (!g) continue
        all++
        if (g.picked === problem.key.class) right++
      }
      return {
        order: at, label: problem.public.title, value: all ? Math.round((100 * right) / all) : null, note: all ? `${right} of ${all}` : null,
        tone: scored ? CLASS_TONES[Math.max(0, at) % CLASS_TONES.length]! : CLASS_TONES[0], system: null,
      }
    })
    if (scored) bars.sort((x, y) => y.order - x.order)
    return chart('Placed in the right class, problem by problem', bars.map(({ order: _order, ...bar }) => bar))
  }
  if (name === 'flagship_by_system') {
    const bars = s.systems.map((id, i) => {
      const ps = done.filter((p) => p.system === id)
      const hits = ps.filter((p) => (p.planning!.result!.flagship ?? 0) > 0).length
      return {
        label: pack.systems[id]!.system.public.name, value: ps.length ? Math.round((100 * hits) / ps.length) : null,
        note: ps.length ? `${hits} of ${ps.length}` : null, tone: SYSTEM_TONES[i % SYSTEM_TONES.length]!, system: i,
      }
    })
    return chart(s.systems.length > 1 ? 'Found the agent project, by health system' : 'Found the agent project', bars)
  }
  return null
}

const SLIDE_TONES = ['sky', 'sun', 'go', 'lav', 'rose'] as const

/**
 * What a slide may show of the server around the session, which no session state and no pack
 * holds. `soloPasscode` is the passcode that a single-player game asks for right now, or null
 * when it asks for none. Only a slide that carries `solo_passcode` shows it, and a slide reaches
 * a browser only when it is shown.
 */
export type SlideSite = { soloPasscode: string | null }
const NO_SITE: SlideSite = { soloPasscode: null }

export function slideView(s: SessionState, pack: Pack, index: number, site: SlideSite = NO_SITE): SlideView | null {
  const all = deckSlides(pack)
  const x = all[Math.max(0, Math.min(all.length - 1, index))]
  if (!x) return null
  const sl = x.slide
  const art = packArt(pack).base
  // A single-player game shows what the slide says to a player on their own, where it says so,
  // and never the code that shows a room where to join.
  const solo = kindOf(s) === 'solo'
  const alone = solo ? sl.alone : undefined
  const qr = !sl.qr || alone?.qr === false || (solo && sl.qr.show === 'join') ? null : sl.qr
  const stats = sl.live_stat === undefined ? [] : Array.isArray(sl.live_stat) ? sl.live_stat : [sl.live_stat]
  return {
    id: sl.id, index: x.index, count: all.length,
    section: x.section.title,
    layout: sl.layout ?? 'bullets',
    title: alone?.title ?? sl.title,
    kicker: sl.kicker ?? null,
    subtitle: alone?.subtitle ?? sl.subtitle ?? null,
    bullets: [...(alone?.bullets ?? sl.bullets)],
    cards: (sl.cards ?? []).map((c, i) => {
      // A box of a health system that plays in this session carries its index. One that does not play keeps its tone.
      const at = c.system === undefined ? -1 : s.systems.indexOf(c.system)
      return { title: c.title, text: c.text ?? null, points: [...(c.points ?? [])], tag: c.tag ?? null, tone: c.tone ?? SLIDE_TONES[i % SLIDE_TONES.length]!, system: at >= 0 ? at : null }
    }),
    people: (sl.people ?? []).map((p) => ({ name: p.name, role: p.role ?? null, photo: p.photo ? `${art}${p.photo}` : null })),
    figures: (sl.figures ?? []).map((f, i) => ({ image: f.image ? `${art}${f.image}` : null, title: f.title, caption: f.caption ?? null, mark: f.mark ?? null, tone: f.tone ?? SLIDE_TONES[i % SLIDE_TONES.length]! })),
    qr: qr ? { show: qr.show, url: qr.show === 'link' ? qr.url ?? null : null, label: qr.label ?? null } : null,
    passcode: sl.solo_passcode !== undefined && site.soloPasscode ? sl.solo_passcode.replace('{passcode}', `**${site.soloPasscode}**`) : null,
    references: [...(sl.references ?? [])],
    image: sl.image ? `${art}${sl.image}` : null,
    images: (sl.images ?? []).map((x) => `${art}${x}`),
    stat: stats.map((n) => liveStat(s, n)).find((x) => x !== null) ?? null,
    charts: stats.map((n) => liveChart(s, pack, n)).filter((x): x is Chart => x !== null),
    standings: sl.standings === undefined ? null : {
      final: s.closedPhases.includes('maintaining'),
      highlight: sl.standings.highlight,
      // Nobody is named before a phase is scored: a live column may still turn.
      rows: s.closedPhases.length === 0 ? [] : boardView(s, pack, { system: null, rows: sl.standings.rows }).columns.overall.rows
        .map((r) => ({ rank: r.rank, name: r.name, avatar: r.avatar, value: r.value })),
    },
  }
}

/** Every slide with its notes, for a host who looks through the deck alone. Never for a player. */
export function hostDeck(s: SessionState, pack: Pack, site: SlideSite = NO_SITE): HostDeck {
  return {
    slides: deckSlides(pack).map((x) => ({
      slide: slideView(s, pack, x.index, site)!, notes: x.slide.notes ?? null, placeholder: !!x.slide.placeholder, section: x.section.id,
    })),
  }
}

function hostSlide(s: SessionState, pack: Pack, index: number, site: SlideSite): HostView['deck']['current'] {
  const all = deckSlides(pack)
  const x = all[index]
  const view = x ? slideView(s, pack, index, site) : null
  if (!x || !view) return null
  return { slide: view, notes: x.slide.notes ?? null, placeholder: !!x.slide.placeholder }
}

// ------------------------------------------------------------------------------------------
// Leaderboards
// ------------------------------------------------------------------------------------------
function columnLabel(pack: Pack, col: ColumnId, state: BoardColumn['state']): string {
  if (col === 'overall') return 'Total points'
  if (state === 'live') return pack.game.phases[col].live_leaderboard.label
  return 'Points'
}

export function boardView(s: SessionState, pack: Pack, opts: { system: string | null; rows: number; me?: PlayerId }): Board {
  const b = s.board
  const columns = {} as Board['columns']
  for (const col of COLUMNS) {
    const state: BoardColumn['state'] =
      b.order[col].length === 0 ? 'empty'
        : col === 'overall' ? 'sum'
          : b.live === col ? 'live' : 'final'
    const rows: BoardRow[] = []
    let rank = 0
    for (const id of b.order[col]) {
      const p = s.players[id]
      if (!p || p.removed) continue
      if (opts.system && p.system !== opts.system) continue
      rank++
      if (rows.length < opts.rows) {
        const row: BoardRow = { rank, name: p.name, avatar: p.avatar, system: p.system, value: b.values[col][id] ?? 0 }
        if (opts.me === id) row.me = true
        rows.push(row)
      }
    }
    const column: BoardColumn = { state, label: columnLabel(pack, col, state), rows }
    if (state === 'live' && col !== 'overall') {
      const max = PHASE_MODULES[col].liveMax?.(pack) ?? null
      if (max !== null) column.of = max
    }
    columns[col] = column
  }
  return { atMs: b.atMs, live: b.live, system: opts.system, columns, systems: b.systems.map((x) => ({ id: x.id, rank: x.rank, score: x.score })) }
}

export function standing(s: SessionState, pack: Pack, playerId: PlayerId): Standing {
  const p = s.players[playerId]!
  const live = s.board.live ?? ([...s.closedPhases].pop() ?? null)
  const active = s.order.filter((id) => !s.players[id]!.removed)
  return {
    ranks: {
      overall: s.closedPhases.length ? rankOf(s, 'overall', playerId, false) : null,
      system: s.closedPhases.length ? rankOf(s, 'overall', playerId, true) : null,
      phase: live ? rankOf(s, live, playerId, false) : null,
      of: active.length,
      ofSystem: active.filter((id) => s.players[id]!.system === p.system).length,
    },
    // Someone who sits a phase out has the leaderboard as their screen, so it shows more rows.
    board: boardView(s, pack, { system: null, rows: sittingOut(s, p) ? 10 : 3, me: playerId }),
  }
}

// ------------------------------------------------------------------------------------------
// Big screen
// ------------------------------------------------------------------------------------------
export function screenView(s: SessionState, pack: Pack, publicUrl: string, site: SlideSite = NO_SITE): ScreenView {
  const active = s.order.map((id) => s.players[id]!).filter((p) => !p.removed)
  const scene = shownScene(s, pack)
  const rowsN = pack.game.leaderboards.big_screen_rows
  const sp = s.screen.spotlight ? s.players[s.screen.spotlight] : undefined
  const w = pack.game.leaderboards.winners
  const showWinners = scene === 'winners' || s.stage === 'winners' || s.stage === 'closed'
  let winners: ScreenView['winners'] = null
  if (showWinners && s.closedPhases.length > 0) {
    const all = boardView(s, pack, { system: null, rows: w.overall_top })
    const final = s.closedPhases.includes('maintaining')
    winners = {
      final,
      overall: all.columns.overall.rows,
      perSystem: s.systems.map((id) => ({
        system: id,
        row: boardView(s, pack, { system: id, rows: w.per_system_top }).columns.overall.rows[0] ?? null,
      })),
      // Standings so far name every health system, also one with no points yet (section 6.13).
      topSystems: final ? all.systems.slice(0, w.top_system) : all.systems,
    }
  }
  return {
    session: sessionInfo(s, pack, publicUrl),
    stage: s.stage,
    scene,
    theme: s.screen.theme,
    reveal: screenReveal(s, pack),
    counts: { total: active.length, bySystem: s.systems.map((id) => ({ id, players: active.filter((p) => p.system === id).length })) },
    arrivals: active.slice(-12).reverse().map((p) => ({ name: p.name, avatar: p.avatar, system: p.system })),
    board: boardView(s, pack, { system: s.screen.filter, rows: rowsN }),
    spotlight: sp && !sp.removed ? {
      name: sp.name, avatar: sp.avatar, system: sp.system, stage: s.stage,
      points: {
        planning: sp.results.planning?.points ?? null, development: sp.results.development?.points ?? null,
        maintaining: sp.results.maintaining?.points ?? null, total: overallPoints(s, sp),
      },
      tiles: sp.planning?.done.length ?? 0,
    } : null,
    slide: scene === 'slides' ? slideView(s, pack, s.screen.slide, site) : null,
    activity: s.stage === 'planning.play' ? {
      players: active.length,
      acted: active.filter((p) => p.acted.planning).length,
      insights: active.reduce((n, p) => n + (p.planning?.done.length ?? 0), 0),
      sent: active.filter((p) => p.planning?.submittedAtMs !== null && p.planning?.submittedAtMs !== undefined).length,
    } : s.stage === 'development.play' ? {
      // Phase 2: practices at work, insights from actions, practices that validated a map.
      players: active.length,
      acted: active.filter((p) => p.acted.development).length,
      insights: active.reduce((n, p) => n + (p.development?.actionsDone.length ?? 0), 0),
      sent: active.filter((p) => (p.development?.validations.length ?? 0) > 0).length,
    } : s.stage === 'maintaining.year' ? {
      // Phase 3: practices at work, actions of the year that finished, practices that changed what runs.
      players: active.length,
      acted: active.filter((p) => p.acted.maintaining).length,
      insights: active.reduce((n, p) => n + (p.maintaining?.actionsDone.filter((d) => d.started > 0).length ?? 0), 0),
      sent: active.filter((p) => p.maintaining?.deployedAtMs !== null && p.maintaining?.deployedAtMs !== undefined).length,
    } : null,
    winners,
    ...followViews(s, pack, active, scene),
  }
}

/** A stable order that does not follow the join order, so the rotation does not favour early joiners. */
function mix(id: string): number {
  let h = 5381
  for (let i = 0; i < id.length; i++) h = ((h << 5) + h + id.charCodeAt(i)) >>> 0
  return h
}

/** "Follow the game" rotates through its programme in a play stage, unless the host pinned a scene. */
export function projectorRotates(s: SessionState, pack: Pack): boolean {
  return s.screen.scene === 'auto' && PLAY_STAGES.includes(s.stage) && !!pack.game.leaderboards.projector && shownScene(s, pack) === 'play'
}

/** The activity of the room, the leaderboard of one phase and the practice cards (section 6.13). */
function followViews(s: SessionState, pack: Pack, active: PlayerState[], scene: ScreenView['scene']): Pick<ScreenView, 'programme' | 'feed' | 'phaseBoard' | 'cards' | 'newsCards' | 'legends'> {
  const cfg = pack.game.leaderboards.projector
  const rotates = projectorRotates(s, pack)
  const playing = PLAY_STAGES.includes(s.stage) ? phaseOfStage(s.stage) : null
  const mod = playing ? PHASE_MODULES[playing] : null

  let feed: ScreenView['feed'] = []
  if (mod?.feed && (rotates || scene === 'feed')) {
    const all: ScreenView['feed'] = []
    for (const p of active) for (const e of mod.feed(s, pack, p)) all.push({ name: p.name, avatar: p.avatar, system: p.system, ...e })
    all.sort((a, b) => b.atMs - a.atMs)
    feed = all.slice(0, cfg?.feed_rows ?? 12)
  }

  const boardPhase = rotates ? playing : scene === 'play' ? s.screen.phase ?? null : null
  let phaseBoard: ScreenView['phaseBoard'] = null
  if (boardPhase) {
    const rows = pack.game.leaderboards.big_screen_rows
    const per = s.systems.map((id) => ({ id, col: boardView(s, pack, { system: id, rows }).columns[boardPhase] }))
    // A column of one health system is empty when nobody there has a value yet. The state of the
    // phase is the same for every system, so take it from the whole room.
    const whole = boardView(s, pack, { system: null, rows: 1 }).columns[boardPhase]
    phaseBoard = { phase: boardPhase, state: whole.state as 'empty' | 'live' | 'final', label: whole.label, systems: per.map((x) => ({ id: x.id, rows: x.col.rows })) }
    if (whole.of !== undefined) phaseBoard.of = whole.of
  }

  let cards: ScreenView['cards'] = []
  let newsCards: ScreenView['newsCards'] = []
  if (rotates && mod?.card && playing && cfg) {
    const at = s.stageStartedMs
    const cardOf = (p: PlayerState, letter: PlayerLetter | null): ScreenView['cards'][number] => {
      const c = mod.card!(s, pack, p)
      const who = letter ? pack.characters.find((x) => x.id === letter.from) : undefined
      return {
        name: p.name, avatar: p.avatar, system: p.system, now: c.now, facts: c.facts.map((f) => ({ label: f.label, value: f.value })), map: c.map ? mapView(c.map) : null,
        news: letter ? { from: who ? `${who.public.name}, ${who.public.role}` : '', title: letter.title } : null,
      }
    }
    cards = active.filter((p) => p.acted[playing])
      .sort((a, b) => mix(a.id + at) - mix(b.id + at))
      .slice(0, cfg.cards)
      .map((p) => cardOf(p, null))
    // The `news` turn: practices that got a letter of their own, the newest first. A practice
    // that has done nothing in the phase counts too, since a letter may be about just that.
    if (mod.letter && cfg.programme.some((x) => x.show === 'news')) {
      newsCards = active.map((p) => ({ p, letter: mod.letter!(s, pack, p) }))
        .filter((x): x is { p: PlayerState; letter: PlayerLetter } => x.letter !== null)
        .sort((a, b) => b.letter.atMs - a.letter.atMs || mix(a.p.id + at) - mix(b.p.id + at))
        .slice(0, cfg.cards)
        .map((x) => cardOf(x.p, x.letter))
    }
  }
  // The maps of the cards are drawn with the public names of their health system.
  const legends = [...cards, ...newsCards].some((c) => c.map) ? s.systems.filter((id) => pack.systems[id]?.build).map((id) => ({ system: id, legend: canvasLegend(playing === 'maintaining' ? phase3Build(pack.systems[id]!.build!, pack.systems[id]!.maintain) : pack.systems[id]!.build!) })) : []
  return { programme: rotates && cfg ? cfg.programme.map((x) => ({ show: x.show, seconds: x.seconds })) : null, feed, phaseBoard, cards, newsCards, legends }
}

/** The results of the phase that closed last, for the room (big screen reveal). */
function screenReveal(s: SessionState, pack: Pack): ScreenView['reveal'] {
  const phase = [...s.closedPhases].pop()
  if (!phase) return null
  const max = pack.game.scoring.normalization.max_points
  const active = s.order.map((id) => s.players[id]!).filter((p) => !p.removed && p.acted[phase])
  const histogram = new Array<number>(10).fill(0)
  for (const p of active) {
    const pts = p.results[phase]?.points ?? 0
    histogram[Math.min(9, Math.floor((10 * pts) / max))]!++
  }
  return {
    phase,
    histogram,
    systems: s.systems.map((id) => {
      const ps = active.filter((p) => p.system === id)
      const mean = ps.length ? ps.reduce((sum, p) => sum + (p.results[phase]?.points ?? 0), 0) / ps.length : 0
      const hits = phase === 'planning' ? ps.filter((p) => (p.planning?.result?.flagship ?? 0) > 0).length : 0
      return { id, players: ps.length, meanPoints: Math.round(mean * 10) / 10, flagshipHits: hits }
    }),
  }
}

// ------------------------------------------------------------------------------------------
// Host console
// ------------------------------------------------------------------------------------------
const SEGMENT_LABELS: Record<string, string> = {
  join: 'Join', intro_slides: 'Intro slides', planning: 'Phase 1', help_slides_1: 'Slides',
  development: 'Phase 2', help_slides_2: 'Slides', maintaining: 'Phase 3', help_slides_3: 'Slides',
  reflection: 'Reflection', winners: 'Winners',
}

export type HostExtras = {
  clock: { gameMs: GameMs; running: boolean; scale: number }
  connected: (playerId: PlayerId) => boolean
  publicUrl: string
  /** The passcode a single-player game asks for right now, for the slide that shows it. */
  soloPasscode?: string | null
  wallNowMs: number
  /** Wall time at which each stage was first entered. */
  stageWall: Partial<Record<StageId, number>>
  answerKey: boolean
  guide: boolean
  screens: number
}

function playerStatus(s: SessionState, pack: Pack, p: PlayerState): string {
  if (p.removed) return 'Removed'
  const ph = phaseOfStage(s.stage)
  if (!ph) return s.stage === 'lobby' ? 'In the lobby' : 'Watching the big screen'
  // One short line for the players table (section 10.8).
  if (s.closedPhases.includes(ph)) return `Scored · ${p.results[ph]?.points ?? 0} points`
  if (ph === 'planning') {
    const st = p.planning
    if (!st) return 'Planning'
    const sent = st.submittedAtMs !== null ? ' · sent' : ''
    return `${st.done.length} insights · ${st.running.length} running · ${Object.keys(st.picks).length} sorted${sent}`
  }
  if (ph === 'development') {
    const st = p.development
    if (!st) return 'Development'
    const top = st.validations.reduce((m, v) => Math.max(m, v.accuracy), -1)
    const parts = [`${st.map.tiles.length} tiles`, `${st.actionsDone.length} actions done`]
    if (st.actionsRunning.length) parts.push(`${st.actionsRunning.length} running`)
    parts.push(st.validations.length ? `${st.validations.length} validated · best ${Math.round(100 * top)}%` : 'not validated')
    if (st.validating) parts.push('validating')
    return parts.join(' · ')
  }
  return maintainingStatus(pack, p)
}

/** After this long in Phase 2 with no validation, a player is marked for a visit. */
const HELP_AFTER_MS = 180_000

/**
 * Why a facilitator might visit this player first, or null. Only what is cheap to know and
 * hard to get wrong: no validation three minutes into Phase 2, and in Phase 3 no system in
 * service or an account below zero.
 */
function playerHelp(s: SessionState, p: PlayerState, nowGame: number): HostPlayerRow['help'] {
  if (p.removed) return null
  const ph = phaseOfStage(s.stage)
  if (!ph || s.closedPhases.includes(ph) || s.stageEndsAtMs === null) return null
  if (ph === 'development') {
    const st = p.development
    if (!st || st.validations.length > 0 || st.validating) return null
    return nowGame - s.stageStartedMs >= HELP_AFTER_MS ? 'no_validation' : null
  }
  if (ph === 'maintaining') {
    const st = p.maintaining
    if (!st) return null
    if (st.money < 0) return 'below_zero'
    return st.deployed === null ? 'no_system' : null
  }
  return null
}

/**
 * One player beside the key, for a host (section 10.8). The classes of the player are those held
 * now, or those sent. The key is on it in every stage, so it never goes to a player or a screen.
 */
export function hostInspect(s: SessionState, pack: Pack, playerId: PlayerId, connected: boolean): HostInspect | null {
  const p = s.players[playerId]
  if (!p) return null
  const sp = pack.systems[p.system]!
  const rules = pack.game.phases.planning
  const st = p.planning
  let planning: HostInspect['planning'] = null
  if (st) {
    const title = (id: string) => sp.insights?.find((x) => x.id === id)?.public.title ?? id
    const graded = new Map((st.result?.graded ?? []).map((g) => [g.problem, g]))
    planning = {
      status: s.closedPhases.includes('planning') ? 'closed' : st.submittedAtMs !== null ? 'submitted' : 'playing',
      insights: st.done.length,
      investigations: sp.insights?.length ?? 0,
      running: st.running.map((r) => title(r.id)),
      done: st.done.map((d) => title(d.id)),
      classes: rules.class_order.map((id) => {
        const c = rules.classes.find((x) => x.id === id)!
        return { id: c.id, label: c.label, short: c.short, capacity: c.capacity }
      }),
      problems: (sp.problems ?? []).map((x) => {
        const g = graded.get(x.id)
        const picked = g ? g.picked : st.picks[x.id] ?? null
        return {
          id: x.id, title: x.public.title,
          picked, mark: markOf(picked, x.key.class, rules),
          truth: x.key.class, tier: x.key.tier, flagship: x.key.flagship, rationale: x.key.rationale,
          points: g ? g.points : null,
        }
      }),
      classify: st.result?.classify ?? null,
      flagship: st.result?.flagship ?? null,
      economy: st.result ? st.result.economy ?? 0 : null,
    }
  }
  return {
    id: p.id, name: p.name, avatar: p.avatar, system: p.system, connected,
    points: {
      planning: p.results.planning?.points ?? null, development: p.results.development?.points ?? null,
      maintaining: p.results.maintaining?.points ?? null, total: overallPoints(s, p),
    },
    planning,
    development: developmentInspect(s, pack, p),
    maintaining: maintainingInspect(s, pack, p),
  }
}

/** Phase 2 of one player beside the key, for a host only (section 10.8). */
function developmentInspect(s: SessionState, pack: Pack, p: PlayerState): HostInspect['development'] {
  const st = p.development
  const b = pack.systems[p.system]?.build
  if (!st || !b) return null
  const reasons = readyReasons(st.map, b)
  const ready = reasons.length === 0
  const ev = ready ? evaluate(st.map, b) : null
  const run = runningOf(st.map, b)
  const ref = fromPackMap(b.key.reference.map)
  const done = new Set(st.actionsDone.map((d) => d.id))
  const going = new Set(st.actionsRunning.map((r) => r.id))
  return {
    status: s.closedPhases.includes('development') ? 'closed' : 'playing',
    moneyUnit: pack.game.phases.development.money_unit ?? null,
    money: st.money,
    developers: { total: b.budget.developers, free: developersFree(pack, p) },
    legend: canvasLegend(b),
    pools: b.pools.map((x) => ({ id: x.id, label: x.public.label, max: x.max })),
    actions: b.actions.map((a) => ({ id: a.id, title: a.public.title, group: a.group, state: done.has(a.id) ? 'done' : going.has(a.id) ? 'running' : 'open' })),
    map: mapView(st.map),
    ready: { ok: ready, reasons: [...reasons] },
    validations: st.validations.map((v) => ({ id: v.id, atMs: v.atMs, accuracy: v.accuracy, map: mapView(v.map) })),
    submitId: s.closedPhases.includes('development') ? st.result?.validation ?? null : submitted(st)?.id ?? null,
    key: {
      accuracy: ev ? ev.accuracy : null,
      cases: b.cases.map((k) => ({ id: k.id, title: k.public.title, weight: k.weight, solved: ev ? ev.perCase[k.id] ?? 0 : null })),
      flags: {
        privateData: run.privateData, stray: run.stray, rushed: [...run.rushed],
        overloaded: ev ? [...ev.flags.overloaded] : [], distracting: ev ? [...ev.flags.distracting] : [], prompt: ev ? [...ev.flags.prompt] : [],
      },
      running: runningView(run.running, st.map, b),
      reference: { map: mapView(ref), summary: b.key.reference.public_summary, accuracy: evaluate(ref, b).accuracy },
    },
    coach: coachView(b, st, ev, ref, unlockedOf(pack, p)),
  }
}

/**
 * The few lines a host needs to help a player with their map: why the map loses cases, who
 * would read each of those sources best, and how its tiles compare with the reference map. It
 * judges the draft when the draft is ready, and the chosen map otherwise.
 */
function coachView(b: BuildFile, st: DevelopmentState, draft: Evaluation | null, ref: PackCanvasMap, unlocked: ReadonlySet<string>): NonNullable<HostInspect['development']>['coach'] {
  const chosenV = submitted(st)
  const chosenEv = !draft && chosenV ? evaluate(chosenV.map, b) : null
  const ev = draft ?? chosenEv
  const map = draft ? st.map : chosenV?.map ?? st.map
  const readers = bestReaders(b)
  const total = b.cases.reduce((sum, k) => sum + k.weight, 0)
  const sourceOf = (fact: string | null) => (fact === null ? null : b.sources.find((x) => (x.gives[fact] ?? 0) >= 1)?.id ?? b.sources.find((x) => x.gives[fact] !== undefined)?.id ?? null)
  const losses = (ev?.losses ?? []).slice(0, 4).map((l) => {
    const source = sourceOf(l.fact)
    return { reason: l.reason, source, lost: l.lost, kinds: l.kinds, best: source ? readers[source] ?? null : null }
  })
  const live = mapShape(map, b).live
  const mine = new Set(map.tiles.filter((x) => live.has(x.id)).map((x) => x.kind))
  const placed = new Set(map.tiles.map((x) => x.kind))
  const theirs = new Set(ref.tiles.map((x) => x.kind))
  const order = b.workers.map((w) => w.id)
  const shared = order.filter((id) => mine.has(id) && theirs.has(id))
  const missing = order.filter((id) => theirs.has(id) && !mine.has(id))
  const extra = order.filter((id) => placed.has(id) && !theirs.has(id))
  const named = new Set([...shared, ...missing, ...extra])
  const guide = Object.entries(b.key.guide ?? {}).filter(([id]) => named.has(id)).map(([id, g]) => ({ id, best: g.best, wrong: g.wrong }))
  return {
    of: draft ? 'draft' : chosenEv ? 'chosen' : null,
    accuracy: ev ? ev.accuracy : null,
    chosen: chosenV ? { id: chosenV.id, accuracy: chosenV.accuracy } : null,
    total, losses, shared, missing, extra, guide,
    ...mapHints(map, b, unlocked, ref),
  }
}

export function hostView(s: SessionState, pack: Pack, x: HostExtras): HostView {
  const active = s.order.map((id) => s.players[id]!)
  const live = livePhase(s)
  const nowGame = x.clock.gameMs

  // The schedule: the run of show against the wall clock, from the moment the intro began.
  const seg = SEGMENT_OF_STAGE[s.stage] ?? null
  const ros = pack.game.run_of_show
  const curIdx = ros.findIndex((r) => r.segment === seg)
  let behind: number | null = null
  const introWall = x.stageWall.intro
  const introRow = ros.find((r) => r.segment === 'intro_slides')
  if (introWall !== undefined && introRow && curIdx >= 0) {
    const origin = introWall - introRow.start * 60_000
    const row = ros[curIdx]!
    const firstEntry = Math.min(...Object.entries(x.stageWall).filter(([st]) => SEGMENT_OF_STAGE[st as StageId] === row.segment).map(([, w]) => w!))
    const lateStart = firstEntry - (origin + row.start * 60_000)
    const overrun = x.wallNowMs - (origin + row.end * 60_000)
    behind = Math.round(Math.max(lateStart, overrun) / 1000)
  }

  const counts = {
    total: active.filter((p) => !p.removed).length,
    connected: active.filter((p) => !p.removed && x.connected(p.id)).length,
    bySystem: s.systems.map((id) => ({
      id,
      players: active.filter((p) => !p.removed && p.system === id).length,
      connected: active.filter((p) => !p.removed && p.system === id && x.connected(p.id)).length,
    })),
  }
  const players: HostPlayerRow[] = active.map((p) => ({
    id: p.id, name: p.name, avatar: p.avatar, system: p.system,
    connected: x.connected(p.id), removed: p.removed,
    status: playerStatus(s, pack, p),
    help: playerHelp(s, p, nowGame),
    points: {
      planning: p.results.planning?.points ?? null, development: p.results.development?.points ?? null,
      maintaining: p.results.maintaining?.points ?? null, total: overallPoints(s, p),
    },
    idleSeconds: p.lastCmdMs === null ? null : Math.max(0, Math.round((nowGame - p.lastCmdMs) / 1000)),
    joinedAtMs: p.joinedAtMs,
  }))
  return {
    session: sessionInfo(s, pack, x.publicUrl),
    closed: s.closed,
    contentHash: s.contentHash.slice(0, 12),
    phasesAvailable: { ...pack.phasesAvailable },
    provisional: pack.provisional,
    clock: clockView(s, pack, x.clock),
    stage: s.stage,
    timed: s.stageEndsAtMs !== null,
    next: nextStageOf(s.stage),
    schedule: {
      segments: ros.map((r, i) => ({
        segment: r.segment, label: SEGMENT_LABELS[r.segment] ?? r.segment, start: r.start, end: r.end,
        state: curIdx < 0 ? 'later' : i < curIdx ? 'done' : i === curIdx ? 'now' : 'later',
      })),
      behindSeconds: behind,
    },
    players,
    counts,
    board: boardView(s, pack, { system: null, rows: pack.game.leaderboards.big_screen_rows }),
    screen: {
      scene: s.screen.scene, theme: s.screen.theme, slide: s.screen.slide, spotlight: s.screen.spotlight, filter: s.screen.filter, screens: x.screens,
      shown: shownScene(s, pack),
      phase: s.screen.phase ?? null,
      rotates: projectorRotates(s, pack),
      mirror: slidesMirrored(s, pack),
      available: { play: s.opened.length > 0, winners: s.closedPhases.length > 0, slides: deckSlides(pack).length > 0 },
    },
    preview: screenView(s, pack, x.publicUrl, { soloPasscode: x.soloPasscode ?? null }),
    deck: {
      count: deckSlides(pack).length,
      sections: (pack.deck?.sections ?? []).map((sec) => {
        const first = deckSlides(pack).find((d) => d.section.id === sec.id)!
        return { id: sec.id, title: sec.title, stage: sec.stage as StageId, start: first.index, count: sec.slides.length }
      }),
      current: hostSlide(s, pack, s.screen.slide, { soloPasscode: x.soloPasscode ?? null }),
      next: hostSlide(s, pack, s.screen.slide + 1, { soloPasscode: x.soloPasscode ?? null }),
    },
    control: { you: false, state: 'free', holder: null, watchers: [] },
    answerKey: x.answerKey,
    guide: x.guide,
    phaseLive: live,
    pickModes: [...(pack.game.join.choose_system_in_modes ?? [])],
  }
}

export { PHASES }
export { canvasLegend, mapView, tileView } from './canvas.ts'
export { maintainingContent } from './maintaining.ts'
