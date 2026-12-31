// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// The 0.3.0 three-lane flow (crew / multica / runtime), rebuilt on the 0.4.0 board:
// tasks[].timeline for the steps, attempts[] for one runtime node per attempt, the agent's runtime for
// "where it runs", and launched_by for who handed it off. Pure, so the layout rules can be tested.
import type { Attempt, Board, BoardTask, RuntimeRef, TimelineNode } from './board'

/** 0.4.7: collab = other Multica agents working on the same issue (asked in by a comment, reassigned, woken by the
 *  platform); that lane is drawn only when a chart has such a run, so every other chart keeps its three lanes. */
export type Lane = 'crew' | 'multica' | 'runtime' | 'collab'
export const LANES: readonly Lane[] = ['crew', 'multica', 'runtime']
export const lanesOf = (nodes: readonly LaneNode[]): readonly Lane[] => (nodes.some((node) => node.lane === 'collab') ? [...LANES, 'collab'] : LANES)
export type NodeState = 'done' | 'active' | 'waiting' | 'running' | 'completed' | 'failed' | 'stalled' | 'cancelled' | 'skipped'
export type EdgeState = 'done' | 'active' | 'fail' | 'pending' | 'broken' | 'retry'

export interface LaneNode {
  id: string
  lane: Lane
  /** timeline node name: local | issue | dispatch | run | conclusion | resume */
  step: string
  state: NodeState
  at: string | null
  note: string | null
  attempt?: Attempt
  attemptNo?: number
  /** 0.4.7, run nodes: whose run it is (the assigned agent's, or a collaborator's) */
  role?: 'assignee' | 'collaborator'
  /** 0.5.1, feedback nodes: the run the feedback started, whose words GET /api/tasks/<id>/feedback reads from Multica */
  taskId?: string
}
/** join: the link from one step of a flow to the next (drawn solid and thick); continues: the step number the next
 *  step was handed off from (its parent), shown on the join; skip: that parent is not the step drawn just before, so
 *  the join runs over the steps in between (through the link row above the lanes). call (0.4.7): one agent's run
 *  calling another's in (a comment, a reassignment, a wake-up): drawn from the caller to the one it called. */
export interface LaneEdge { from: string; to: string; state: EdgeState; join?: boolean; continues?: number; skip?: boolean; call?: boolean }

const LANE_OF: Record<string, Lane> = { local: 'crew', resume: 'crew', issue: 'multica', dispatch: 'multica', conclusion: 'multica', run: 'runtime' }
const STATES = new Set<NodeState>(['done', 'active', 'waiting', 'running', 'completed', 'failed', 'stalled', 'cancelled', 'skipped'])
const asState = (value: string | null | undefined): NodeState => (STATES.has(value as NodeState) ? (value as NodeState) : 'waiting')

/** Map a Multica attempt status onto the node states the flow draws. */
function attemptState(attempt: Attempt, latest: boolean, task: BoardTask): NodeState {
  if (latest && task.status_code === 'stalled') return 'stalled'
  if (attempt.status === 'completed') return 'completed'
  if (attempt.status === 'failed') return 'failed'
  if (attempt.status === 'cancelled') return 'cancelled'
  if (['running', 'dispatched'].includes(attempt.status)) return 'running'
  return 'active'
}

/** Nodes in flow order and the edges between them. Each attempt is its own runtime node; when the backend sends
 *  no attempts yet, the timeline's own run nodes stand in for them.
 *  0.4.4 (U-1): the backend's timeline has one run node per attempt, so the attempts go in once, at the first run node,
 *  and the later run nodes are skipped (before 0.4.4 two attempts drew run:1, run:2, run:1, run:2: repeated ids and keys). */
export function laneFlow(task: BoardTask): { nodes: LaneNode[]; edges: LaneEdge[] } {
  const timeline = task.timeline.filter((item: TimelineNode) => item.node in LANE_OF)
  // The backend sends the attempts in time order (created_at, then id), every agent's runs together. 0.4.7: each run's
  // number is the backend's, counted within its own agent, so a collaborator's first run is its round 1, never one more
  // attempt of this task. Ids stay numbered by place (run:1, run:2, ...): attempt numbers repeat across agents and reruns.
  const attempts = task.attempts ?? []
  const collab = (attempt: Attempt) => attempt.role === 'collaborator'
  const lastOwn = attempts.reduce((last, attempt, index) => (collab(attempt) ? last : index), -1)
  const runNode = (attempt: Attempt, index: number): LaneNode => ({ id: `run:${index + 1}`, lane: collab(attempt) ? 'collab' : 'runtime', step: 'run',
    state: attemptState(attempt, index === lastOwn, task), at: attempt.started_at, note: attempt.failure_reason, attempt,
    attemptNo: attempt.role ? attempt.attempt : index + 1, role: collab(attempt) ? 'collaborator' : 'assignee' })
  const nodes: LaneNode[] = []
  // 0.4.10: a round your feedback started is drawn with your feedback before it, in your own lane (crew): you are the
  // one who sent the result back. The link from it into the run is a call, not a retry.
  const withFeedback = (attempt: Attempt, index: number): LaneNode[] => (attempt.trigger?.kind === 'feedback'
    ? [{ id: `feedback:${index + 1}`, lane: 'crew', step: 'feedback', state: 'done', at: attempt.started_at, note: null, taskId: attempt.task_id }, runNode(attempt, index)]
    : [runNode(attempt, index)])
  const runs = timeline.filter((item) => item.node === 'run')
  for (const item of timeline) {
    if (item.node !== 'run') { nodes.push({ id: item.node, lane: LANE_OF[item.node], step: item.node, state: asState(item.state), at: item.at, note: item.note }); continue }
    const place = runs.indexOf(item)
    if (attempts.length) {
      if (place === 0) attempts.forEach((attempt, index) => nodes.push(...withFeedback(attempt, index)))
    } else {
      // numbered by place too: a rerun's run node also says attempt 1
      const latest = place === runs.length - 1
      nodes.push({ id: `run:${place + 1}`, lane: 'runtime', step: 'run', state: latest && task.status_code === 'stalled' ? 'stalled' : asState(item.state), at: item.at, note: item.note, attemptNo: place + 1 })
    }
  }
  // Attempts the timeline doesn't show yet (no run node): place them after dispatch so they are not lost.
  if (attempts.length && !timeline.some((item) => item.node === 'run')) {
    const at = nodes.findIndex((node) => node.step === 'dispatch') + 1 || nodes.length
    nodes.splice(at, 0, ...attempts.flatMap(withFeedback))
  }
  const edges: LaneEdge[] = []
  for (let index = 1; index < nodes.length; index += 1) {
    const to = nodes[index]; const from = sourceOf(nodes, index, task.agent.id)
    if (!from) continue
    const called = from.role === 'collaborator' || to.role === 'collaborator' || CALLED_IN.has(to.attempt?.trigger?.kind ?? '')
    // a retry arc only between two runs of the assigned agent that nothing else started (Multica retrying, or a rerun)
    edges.push({ from: from.id, to: to.id, state: edgeState(from, to, from.step === 'run' && to.step === 'run' && !called), ...(called ? { call: true } : {}) })
  }
  return { nodes, edges }
}

/** How a run was started that makes it a call from another run rather than a retry (bridge.trigger_of). */
const CALLED_IN = new Set(['mention', 'reassign', 'wakeup', 'other', 'feedback'])

/** Where the link into nodes[index] comes from (0.4.7). The assigned agent's own chain (local -> ... -> run -> run ->
 *  conclusion -> resume) skips collaborators: the result is the assigned agent's only. A run started by another agent's
 *  comment comes from that agent's newest run before it; a collaborator started any other way comes from the assigned
 *  agent's newest run before it (whose issue it joined). shortcut: one level of calling; two collaborators calling each
 *  other across columns that another collaborator sits in would cross it. */
function sourceOf(nodes: readonly LaneNode[], index: number, assignee: string): LaneNode | null {
  const to = nodes[index]
  const before = nodes.slice(0, index).reverse()
  const own = before.find((node) => node.role !== 'collaborator') ?? null
  if (to.step !== 'run') return own
  const by = to.attempt?.trigger?.by_agent_id
  if (by && by !== assignee) {
    const caller = before.find((node) => node.step === 'run' && node.attempt?.agent_id === by)
    if (caller) return caller
  }
  if (to.role === 'collaborator') return before.find((node) => node.step === 'run' && node.role !== 'collaborator') ?? own
  return own
}

/** How a link is drawn: a retry is the retry arc; a link into a stalled run is broken. */
function edgeState(from: LaneNode, to: LaneNode, retry: boolean): EdgeState {
  if (retry) return 'retry'
  if (to.state === 'stalled') return 'broken'
  if (from.state === 'failed' || to.state === 'failed') return 'fail'
  if (['active', 'running'].includes(to.state)) return 'active'
  if (['done', 'completed', 'cancelled'].includes(from.state) && !['waiting', 'skipped'].includes(to.state)) return 'done'
  return 'pending'
}

/** The node the work is at now: the first moving or stuck one, else the last that stopped, else the first not reached,
 *  else the last. A run that failed before the assigned agent's newest run is history (your feedback went on from it). */
export function currentLaneNode(nodes: readonly LaneNode[]): string | null {
  const newest = nodes.reduce((last, node, index) => (node.step === 'run' && node.role !== 'collaborator' ? index : last), 0)
  return (nodes.find((node) => ['active', 'running', 'stalled'].includes(node.state))
    ?? nodes.slice(newest).reverse().find((node) => node.state === 'failed' || node.state === 'cancelled')
    ?? nodes.find((node) => node.state === 'waiting')
    ?? nodes.at(-1))?.id ?? null
}

/** Whether to draw the "retrying" loop over a single run node (Multica is retrying but the next attempt isn't listed yet). */
export const loopsOnItself = (task: BoardTask, nodes: readonly LaneNode[]): boolean =>
  task.status_code === 'retrying' && nodes.filter((node) => node.step === 'run').length === 1

/** A Multica runtime name says both halves, "Claude (build-host)": the executor and the device. The device is
 *  what tells two runs apart, so it becomes a run node's title; the executor goes on the type line. */
export function splitRuntime(runtime: { name?: string | null; device_name?: string | null; id?: string } | null): { device: string | null; executor: string | null } {
  if (!runtime) return { device: null, executor: null }
  const match = /^(.+?) \((.+)\)$/.exec(runtime.name ?? '')
  return { device: runtime.device_name || match?.[2] || runtime.name || runtime.id || null, executor: match?.[1] ?? null }
}

/** A runtime's one name everywhere (④): "machine · executor", from Multica's "<executor> (<device>)". */
export function runtimeLabel(runtime: RuntimeRef): string {
  const { device, executor } = splitRuntime(runtime)
  const machine = device || runtime.id.slice(0, 8)
  return executor ? `${machine} · ${executor}` : machine
}

/** Sticky lane-name column and side fade widths in px; they match styles.css (3.25rem and --ms-fade 2.5rem at 16px). */
export const LANE_NAMES_PX = 52
export const EDGE_FADE_PX = 40

/** The scrollLeft that brings the current node fully into view with the least movement: clear of the right fade
 *  (unless scrolled to the end, where there is none) and of the sticky lane names plus the left fade. Moving no
 *  further than that keeps as much of the first columns visible as the width allows. */
export function scrollToShow(left: number, max: number, view: { left: number; right: number }, box: { left: number; right: number }): number {
  let next = left
  const pastRight = box.right - (view.right - EDGE_FADE_PX)
  if (pastRight > 0) next = Math.min(max, left + pastRight)
  const leftEdge = box.left - (next - left) - view.left
  const room = LANE_NAMES_PX + Math.min(EDGE_FADE_PX, next) // the left fade grows with the scroll (LaneFlow edgesSeen)
  if (leftEdge < room) next = Math.max(0, next - (room - leftEdge))
  return Math.round(next)
}

/** Left room kept after the lane names and the fade, so a node at the left edge reads as whole. */
export const SNAP_MARGIN = 8

/** After scrollToShow: never leave a node cut by the left edge (half under the lane names and the fade). Show the cut
 *  node whole when the target still fits on its right; else scroll on so the next node starts at the edge. Boxes are
 *  in canvas content px (left to right), `width` the scroller's visible width. */
export function snapLeft(next: number, max: number, width: number, boxes: readonly { l: number; r: number }[], target: { l: number; r: number }): number {
  if (next <= 0) return next
  const visibleFrom = (left: number) => left + LANE_NAMES_PX + Math.min(EDGE_FADE_PX, left) + SNAP_MARGIN
  // cut: starts before the visible edge but shows past the lane names (a node ending in the fade's first few px,
  // where it is solid, counts as hidden: names + fade + margin is wider than one channel, so both cannot be had)
  const cut = boxes.find((box) => box.l < visibleFrom(next) && box.r > next + LANE_NAMES_PX + SNAP_MARGIN)
  if (!cut) return next
  const at = (box: { l: number }) => Math.max(0, Math.min(max, Math.round(box.l - LANE_NAMES_PX - EDGE_FADE_PX - SNAP_MARGIN)))
  const show = at(cut)
  if (target.r <= show + width - (show >= max ? 0 : EDGE_FADE_PX)) return show
  const after = boxes.find((box) => box.l >= cut.r)
  return after ? Math.max(next, at(after)) : next
}

/** The one node that takes Tab (roving tabindex): the last focused one while it is still drawn, else the current one,
 *  else the first. Switching tasks drops a focused id the new chart does not have, so Tab always reaches the chart. */
export const tabStop = (nodes: readonly LaneNode[], focused: string | null, now: string | null): string | null =>
  (focused && nodes.some((node) => node.id === focused) ? focused : now ?? nodes[0]?.id) ?? null

/** Where one run node ran (0.4.2): its own attempt's runtime_id, since a rerun may land on another runtime than the agent's
 *  current one. Falls back to the agent's runtime when the attempt names none (older backend) or names that same one. */
export function runtimeOfNode(node: LaneNode, runtimes: readonly RuntimeRef[], current: (RuntimeRef & { device_name?: string | null }) | null): (RuntimeRef & { device_name?: string | null }) | null {
  const id = node.attempt?.runtime_id
  if (node.step !== 'run' || !id || id === current?.id) return current
  return runtimes.find((item) => item.id === id) ?? { id, name: null, kind: 'unknown', status: node.attempt?.runtime_status ?? null }
}

/** Where the agent runs: its runtime from agents[] (name, kind, status) plus the device name from runtimes[]. */
export function runtimeOf(board: Board, task: BoardTask): (RuntimeRef & { device_name?: string | null }) | null {
  const agent = board.agents.find((item) => item.id === task.agent.id)
  const id = agent?.runtime?.id
  const full = id ? board.runtimes.find((item) => item.id === id) : undefined
  if (full) return full
  if (agent?.runtime) return agent.runtime
  const kind = (task.agent as { runtime_kind?: string | null }).runtime_kind
  return kind ? { id: '', name: null, kind, status: null } : null
}

// --- link geometry: orthogonal lines that never run along a node's border ------------------------------------

/** A node's box inside the flow canvas, in px. */
export interface Rect { l: number; t: number; r: number; b: number }
export interface LinkPath { d: string; lx: number; ly: number }
/** Arrow tip stops this far short of the node border (clear of the current node's 3px ring), so it never sits on the edge. */
export const ARROW_GAP = 5
/** Corner radius of every bend: small, so a bend reads as a right angle. */
export const CORNER = 4
const mid = (low: number, high: number) => (low + high) / 2

/** Wide layout. Right-middle of `a`, across to the midline of the channel between the two columns, along the
 *  channel to `b`'s row height, then into `b`'s left-middle; the arrow sits on that last horizontal run. Two nodes
 *  in the same lane get one short horizontal line. */
export function channelPath(a: Rect, b: Rect): LinkPath {
  const y1 = mid(a.t, a.b); const y2 = mid(b.t, b.b)
  const x1 = a.r; const x2 = b.l - ARROW_GAP; const cx = mid(a.r, b.l)
  if (Math.abs(y2 - y1) < 1) return { d: `M ${x1} ${y1} H ${x2}`, lx: cx, ly: y1 - 7 }
  const dir = y2 > y1 ? 1 : -1
  const r = Math.max(0, Math.min(CORNER, Math.abs(y2 - y1) / 2, cx - x1, x2 - cx))
  return {
    d: `M ${x1} ${y1} H ${cx - r} Q ${cx} ${y1} ${cx} ${y1 + dir * r} V ${y2 - dir * r} Q ${cx} ${y2} ${cx + r} ${y2} H ${x2}`,
    lx: cx, ly: mid(y1, y2),
  }
}

/** A call into a lane below, wide (0.4.7: an agent asking a collaborator in): straight down out of `a`'s bottom-middle,
 *  then right into `b`'s left-middle. It leaves `a` from below, so it never shares `a`'s right side with the link that
 *  carries on to the next node of `a`'s own chain; the bend sits under `a`, clear of both nodes. */
export function dropPath(a: Rect, b: Rect): LinkPath {
  const x = mid(a.l, a.r); const y = mid(b.t, b.b); const x2 = b.l - ARROW_GAP
  const r = Math.max(0, Math.min(CORNER, y - a.b, x2 - x))
  return { d: `M ${x} ${a.b} V ${y - r} Q ${x} ${y} ${x + r} ${y} H ${x2}`, lx: mid(x, x2), ly: y - 7 }
}

/** Narrow single column: straight down from `a`'s bottom-middle into `b`'s top, arrow on the end. */
export function columnPath(a: Rect, b: Rect): LinkPath {
  const x = mid(a.l, a.r)
  return { d: `M ${x} ${a.b} V ${b.t - ARROW_GAP}`, lx: x, ly: mid(a.b, b.t) }
}

/** Retry, wide: up from the failed attempt's top, across above the lane, down into the next attempt's top. */
export function retryPath(a: Rect, b: Rect, lift = 22): LinkPath {
  const x1 = mid(a.l, a.r); const x2 = mid(b.l, b.r); const top = Math.min(a.t, b.t) - lift; const r = CORNER
  return {
    d: `M ${x1} ${a.t} V ${top + r} Q ${x1} ${top} ${x1 + r} ${top} H ${x2 - r} Q ${x2} ${top} ${x2} ${top + r} V ${b.t - ARROW_GAP}`,
    lx: mid(x1, x2), ly: top - 4,
  }
}

/** Retry, narrow (nodes stacked): out of the failed attempt's right side, down the margin, back into the next one. */
export function retrySidePath(a: Rect, b: Rect, out = 22): LinkPath {
  const y1 = mid(a.t, a.b); const y2 = mid(b.t, b.b); const x = Math.max(a.r, b.r) + out; const r = CORNER
  return {
    d: `M ${a.r} ${y1} H ${x - r} Q ${x} ${y1} ${x} ${y1 + r} V ${y2 - r} Q ${x} ${y2} ${x - r} ${y2} H ${b.r + ARROW_GAP}`,
    lx: x + 4, ly: mid(y1, y2),
  }
}

/** "Retrying" with only one attempt listed: a loop over the run node, back down into its own top. */
export function loopPath(a: Rect, lift = 22): LinkPath {
  const w = a.r - a.l
  return retryPath({ ...a, l: a.l, r: a.l + w * 0.6 }, { ...a, l: a.l + w * 0.4, r: a.r }, lift)
}

/** Steps not reached yet (waiting / skipped): drawn smaller, in a dashed frame. */
export const notReached = (node: LaneNode): boolean => node.state === 'waiting' || node.state === 'skipped'

/** A result waiting for your OK: the pick-up step hasn't happened, but it is the one waiting on you now, so it is
 *  drawn full size and marked current ("your turn") instead of as a small not-yet box. */
export function yourTurnNode(task: BoardTask, nodes: readonly LaneNode[]): string | null {
  if (task.status_code !== 'needs_confirm') return null
  return nodes.find((node) => node.step === 'resume' && notReached(node))?.id ?? null
}

// --- one timeline for a whole flow ------------------------------------------------------------------------

/** One step of a flow inside the joined timeline: its task, where its nodes start in the joined list, how many. */
export interface FlowSegment { ref: string; step: number; title: string; task: BoardTask; first: number; count: number; current: boolean; yours: string | null }
export interface FlowLanes {
  /** Every node of every drawn step, in flow order; ids are prefixed with the step ("s2:run:1") so they stay unique. */
  nodes: LaneNode[]
  /** Each step's own links, plus one link from a step's last node (its pick-up) to the next step's first (its hand-off). */
  edges: LaneEdge[]
  /** null for a task outside any flow: then nodes and edges are exactly laneFlow(task)'s. */
  segments: FlowSegment[] | null
  /** Steps of the flow that are not drawn because the desk no longer has their card. */
  missing: number[]
}

/** The task a node of the joined timeline belongs to. */
export const taskOfNode = (lanes: FlowLanes, id: string, fallback: BoardTask): BoardTask =>
  lanes.segments?.find((seg) => id.startsWith(`s${seg.step}:`))?.task ?? fallback

/** The joined timeline: for a step of a flow, every step on the desk in flow order (flow.steps), each step's whole
 *  lane chain, and each step's hand-off linked from the pick-up of the step it was handed off from (parent_ref; the
 *  step before when that one is not drawn). A join is "done" once that pick-up happened, else "pending"; both are drawn
 *  as a thick solid line labelled "continues step n". Steps not handed off yet are not in flow.steps, so nothing is drawn for
 *  them; a step the desk no longer keeps is listed in `missing`. A task outside a flow gets laneFlow(task) unchanged.
 *  shortcut: steps sit in hand-off order in one row and every skipping join shares the one link row, so two skips over
 *  overlapping ranges overlap; draw a tree (or one row per skip) if branching flows (two steps on one parent) become common. */
export function flowLanes(task: BoardTask, desk: readonly BoardTask[] = []): FlowLanes {
  const single = (): FlowLanes => ({ ...laneFlow(task), segments: null, missing: [] })
  if (!task.flow) return single()
  const nodes: LaneNode[] = []; const edges: LaneEdge[] = []; const segments: FlowSegment[] = []; const missing: number[] = []
  for (const step of task.flow.steps) {
    const card = step.ref === task.ref ? task : desk.find((item) => item.ref === step.ref)
    if (!card) { missing.push(step.step); continue }
    const own = laneFlow(card)
    const id = (raw: string) => `s${step.step}:${raw}`
    const prev = segments.at(-1)
    const ownNodes = own.nodes.map((node) => ({ ...node, id: id(node.id) }))
    if (prev && ownNodes.length) {
      // The join comes from the step this one was actually handed off from (its parent_ref), when that step is drawn:
      // step 4 handed off again after step 2 links from step 2's pick-up, over the cancelled step 3 ("skip"), never
      // from step 3. Without a drawn parent it falls back to the step before.
      const source = segments.find((seg) => seg.ref === step.parent_ref) ?? prev
      const last = nodes[source.first + source.count - 1]
      const picked = step.parent_ref === source.ref && ['done', 'completed'].includes(last.state)
      const parent = task.flow.steps.find((item) => item.ref === step.parent_ref)?.step
      edges.push({ from: last.id, to: ownNodes[0].id, state: picked ? 'done' : 'pending', join: true, ...(parent ? { continues: parent } : {}), ...(source !== prev ? { skip: true } : {}) })
    }
    segments.push({ ref: card.ref, step: step.step, title: card.title, task: card, first: nodes.length, count: ownNodes.length,
      current: card.ref === task.ref, yours: (() => { const mine = yourTurnNode(card, own.nodes); return mine ? id(mine) : null })() })
    nodes.push(...ownNodes)
    edges.push(...own.edges.map((edge) => ({ ...edge, from: id(edge.from), to: id(edge.to) })))
  }
  return { nodes, edges, segments, missing }
}

/** The grid's column tracks after the lane-label column: one per node in time order, so every link runs rightward.
 *  Every column has the same fixed width (--ms-col in styles.css) and every gap the same fixed channel, whatever the
 *  drawer's width: a flow wider than the drawer scrolls sideways instead of squeezing nodes and links together. */
export const columnTracks = (nodes: readonly LaneNode[]): string => nodes.map(() => 'var(--ms-col)').join(' ')
/** A flow's tracks: each step's columns, with a wider channel (--ms-join) between steps for the labelled join. */
export const flowTracks = (nodes: readonly LaneNode[], segments: readonly FlowSegment[]): string =>
  segments.map((seg) => columnTracks(nodes.slice(seg.first, seg.first + seg.count))).join(' var(--ms-join) ')
/** Grid column of the node at `index` (column 1 is the lane names); in a flow, one extra column per step boundary. */
export const columnOf = (index: number, segments: readonly FlowSegment[] | null): number =>
  index + 2 + (segments ? Math.max(0, segments.filter((seg) => seg.first <= index).length - 1) : 0)
