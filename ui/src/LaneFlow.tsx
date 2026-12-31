// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// Detail drawer flow: the 0.3.0 three-lane design (your Kiro Crew / Multica / where it runs) on 0.4.0 data.
// Nodes sit in their lane, one column per step, joined by drawn links with arrows. A retry is an arc back into
// the run lane; a lost runtime is a broken dashed link. Clicking a node opens its details beside it.
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react'
import { useAppApi } from '@kirocrew/app-sdk'
import { cachedFeedbackWords, feedbackExcerpt, feedbackWordsEpoch, loadFeedbackWords, subscribeFeedbackWords, type FeedbackWordsResult } from './feedbackWords'
import { firstCommit, flowName, launchedBy, localStepName, resumedBy, retiredByFeedback, runsHidden, safeUrl, TONE as STATUS_TONE, type BoardTask, type RuntimeRef } from './board'
import { channelPath, columnOf, columnPath, columnTracks, currentLaneNode, dropPath, EDGE_FADE_PX, flowLanes, flowTracks, lanesOf, loopPath, loopsOnItself, notReached, retryPath, retrySidePath, scrollToShow, snapLeft, splitRuntime, runtimeOfNode, tabStop, taskOfNode, yourTurnNode, LANE_NAMES_PX, type LaneEdge, type LaneNode } from './lanes'
import { CopyButton } from './Detail'
import { API } from './Shared'
import { useText } from './i18n'

type Runtime = (RuntimeRef & { device_name?: string | null }) | null
type Path = { key: string; d: string; state: string; join?: boolean; label?: string; lx?: number; ly?: number; anchor?: 'end' }

const TONE: Record<string, string> = { done: 'ok', completed: 'ok', active: 'run', running: 'run', waiting: 'idle', skipped: 'idle', cancelled: 'idle', failed: 'fail', stalled: 'warn' }

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return <div className="ms-fact"><dt>{name}</dt><dd>{children ?? '—'}</dd></div>
}

/** Where it runs, in words: "Claude (ec2-cloud-runner-1) · Cloud runner". */
type Text = ReturnType<typeof useText>

function envOf(t: Text, runtime: Runtime) {
  // An unlabelled runtime's type says nothing about where it runs, so it is left out (the Agents page explains it).
  const kind = runtime?.kind && runtime.kind !== 'unknown' ? t.agents.kinds[runtime.kind] ?? runtime.kind : null
  if (!runtime || (!runtime.name && !runtime.id)) return { name: t.flow.envUnknown, kind }
  return { name: runtime.name || runtime.id, kind }
}
const useEnv = (runtime: Runtime) => envOf(useText(), runtime)

/** What a node's face says, as plain text: the type ("Dispatch", "Run · attempt 2 · Claude") and what this step
 *  concretely is (step name, issue, agent, runtime, commit, who picked it up). With nothing concrete the title is null
 *  and the type stands alone. The face and the screen-reader names both read this, so they never differ. */
function faceText(t: Text, node: LaneNode, task: BoardTask, runtime: Runtime, yourTurn: boolean) {
  const env = envOf(t, runtime)
  const origin = launchedBy(task)
  const by = origin ? (origin.via === 'bot' ? t.launchedBot(origin.name) : t.launchedApp) : null
  // A run's title is its device ("build-host"); the executor ("Claude") joins the type line: "Run · attempt 2 · Claude".
  const { device, executor } = splitRuntime(runtime)
  // 0.4.7: another agent's run says whose run it is (the title) and how it was started (the sub-line); a run of the agent
  // itself that another agent or the platform started says that too, in place of the runtime kind
  const collab = node.role === 'collaborator'
  const trigger = node.attempt?.trigger
  const started = trigger && (collab || ['mention', 'reassign', 'wakeup', 'other'].includes(trigger.kind)) ? t.flow.trigger(trigger.kind, trigger.by_name) || null : null
  const kind = node.step === 'run' ? (collab ? t.flow.collabKind(node.attemptNo ?? 1) : t.flow.runKind(node.attemptNo ?? 1, executor)) : t.flow.kinds[node.step] ?? node.step
  let title: string | null = null
  let sub: string | null = null
  if (node.step === 'local') {
    // A bot:<slug> step id is internal: then the title is who handed it off; a real step name keeps that as a sub-line.
    const step = localStepName(task)
    title = step ?? by; sub = step ? by : null
  } else if (node.step === 'issue') title = task.multica.identifier || null
  else if (node.step === 'dispatch') title = task.agent.name || null
  else if (node.step === 'run') { title = collab ? node.attempt?.agent_name || device : device; sub = trigger?.kind === 'feedback' ? t.feedback.trigger : started ?? (collab ? null : env.kind) }
  else if (node.step === 'feedback') title = task.agent.name || null  // 0.4.10: whom you sent the result back to
  else if (node.step === 'conclusion') { const sha = firstCommit(task); title = sha ? `${t.flow.fields.commit} ${sha.slice(0, 7)}` : node.state === 'failed' ? t.failureText(task.status_code === 'failed' ? task.failure_code ?? node.note : node.note).why : null }
  else if (node.step === 'resume' && node.state === 'done') { const who = resumedBy(node.note, task.bot_pickup); title = who ? t.flow.resumedBy[who.via] : null }
  else if (yourTurn) title = t.flow.yourTurnTitle
  return { kind, title, sub }
}

/** A node's face: the small line says only the type; the title says what this step concretely is. */
function NodeFace({ node, task, runtime, status, current, yourTurn }: { node: LaneNode; task: BoardTask; runtime: Runtime; status: ReactNode; current: boolean; yourTurn: boolean }) {
  const t = useText()
  const { kind, title, sub } = faceText(t, node, task, runtime, yourTurn)
  // Top row: the type, and inside the top-right corner the "current" badge (current step only). Then the title and a
  // sub-line; the bottom row carries the small status pill and the time.
  return <>
    {/* The badge has a line of its own, so the type line keeps its width; it breaks only after a " · " ("Run · attempt 2 ·" / "Claude"). */}
    {current && <span className="ms-lnode__now">{yourTurn ? t.flow.yourTurn : t.flow.current}</span>}
    <span className="ms-lnode__top"><span className="ms-lnode__kind">{title ? kind.split(' · ').map((part, i, all) => i < all.length - 1 ? <Fragment key={i}><span className="ms-lnode__seg">{part} ·</span> </Fragment> : <span key={i} className="ms-lnode__seg">{part}</span>) : ''}</span></span>
    <strong className="ms-lnode__label">{title ?? kind}</strong>
    {sub && <small>{sub}</small>}
    <span className="ms-lnode__foot">{status}{node.at && !notReached(node) && <small className="ms-lnode__time">{t.ago(node.at)}</small>}</span>
    {/* 0.5.2: a round your feedback started shows what you asked for, under its status line */}
    {node.step === 'run' && node.attempt?.feedback_round && node.attempt.task_id ? <FeedbackExcerpt taskId={node.attempt.task_id} /> : null}
  </>
}

/** 0.5.2: the words of the feedback that started a run (undefined while reading, null when not readable), read once per run
 *  per page through feedbackWords.ts (page memory only) and shared by the round's box and its details. 0.5.4: also the
 *  status card and the flow's step; a failed read keeps showing "not readable" and is read again when feedbackWords.ts
 *  says so (a sync succeeded after the back-off, or Multica came back). No taskId: nothing is requested. */
export function useFeedbackWords(taskId: string | null | undefined): FeedbackWordsResult | undefined {
  const api = useAppApi()
  const epoch = useSyncExternalStore(subscribeFeedbackWords, feedbackWordsEpoch)
  const [words, setWords] = useState<FeedbackWordsResult | undefined>(() => (taskId ? cachedFeedbackWords(taskId) : null)) // nosemgrep: react-props-in-state -- the initial value only; the effect below refreshes it
  useEffect(() => {
    if (!taskId) { setWords(null); return }
    const known = cachedFeedbackWords(taskId)
    setWords(known)  // the words; null (the last read failed: still points to the issue while it is read again); or loading
    if (known) return
    let live = true
    void loadFeedbackWords((url) => api.get<unknown>(url, { redirect: 'error' }), API, taskId).then((result) => { if (live) setWords(result) })
    return () => { live = false }
  }, [api, taskId, epoch])
  return words
}

/** 0.5.4: the way to the issue when the words cannot be read here, shared by every place that shows them. */
export function IssueLink({ task }: { task: BoardTask }) {
  const t = useText()
  const href = safeUrl(task.multica.issue_url)
  const issue = task.multica.identifier
  return href ? <> <a className="ms-link" href={href} target="_blank" rel="noopener noreferrer">{issue ? `${t.feedback.openIssue(issue)} ↗` : t.actions.open_multica}</a></> : null
}

/** The opening words of the feedback on a round's box, one line at a fixed height, so reading or failing never changes
 *  the box's size. Plain text only. */
function FeedbackExcerpt({ taskId }: { taskId: string }) {
  const t = useText()
  const words = useFeedbackWords(taskId)
  const text = words === undefined ? t.feedback.excerptLoading : words === null ? t.feedback.excerptUnavailable : `“${feedbackExcerpt(words.text)}”`
  return <small className="ms-lnode__words" data-state={words === undefined ? 'loading' : words === null ? 'unavailable' : 'ready'}
    title={words ? feedbackExcerpt(words.text, 200) : undefined}>{text}</small>
}

/** 0.5.1: the words of your feedback, read from Multica by the run's trigger comment when the node opens. Shown as plain
 *  text. Unreadable or deleted: a pointer to the issue. 0.5.2: the same page-memory read as the round's box. 0.5.4: also
 *  the whole text under the status card's line. */
export function FeedbackWords({ task, taskId }: { task: BoardTask; taskId?: string | null }) {
  const t = useText()
  const words = useFeedbackWords(taskId)
  if (words === undefined) return <p className="ms-muted" role="status">{t.feedback.textLoading}</p>
  if (words === null) return <p className="ms-muted">{t.feedback.textUnavailable}<IssueLink task={task} /></p>
  return <div><p className="ms-result__label">{t.feedback.textLabel}</p><div className="ms-result__text">{words.text}</div>
    {words.truncated && <p className="ms-muted">{t.feedback.textTruncated}</p>}</div>
}

function NodeDetails({ node, task, runtime }: { node: LaneNode; task: BoardTask; runtime: Runtime }) {
  const t = useText()
  const env = useEnv(runtime)
  const origin = launchedBy(task)
  const f = t.flow.fields
  const when = node.at ? <Fact name={f.at}>{t.dateTime(node.at)}</Fact> : null
  if (node.step === 'resume' && node.state === 'waiting' && task.status_code === 'needs_confirm') return <p className="ms-muted">{t.flow.yourTurnDetail}</p>
  if (['waiting', 'skipped'].includes(node.state) && node.step !== 'run') return <><p className="ms-muted">{node.state === 'skipped' && node.note ? t.reasonText(node.note) : t.flow.notReached}</p></>
  if (node.step === 'feedback') return <><p className="ms-muted">{t.feedback.nodeNote(task.attempts?.find((attempt) => attempt.task_id === node.taskId)?.feedback_round ?? (Number(node.id.split(':')[1]) || 1))}</p><FeedbackWords task={task} taskId={node.taskId} /><dl className="ms-facts">{when}</dl></>
  if (node.step === 'local') return <dl className="ms-facts">
    {localStepName(task) && <Fact name={f.localStep}>{localStepName(task)}</Fact>}
    {origin && <Fact name={f.launchedBy}>{origin.via === 'bot' ? t.launchedBot(origin.name) : t.launchedApp}</Fact>}
    <Fact name={f.ref}><span className="ms-id"><code>{task.ref.slice(0, 8)}</code><CopyButton value={task.ref} /></span></Fact>
    {when}
  </dl>
  if (node.step === 'issue') return <dl className="ms-facts">
    <Fact name={f.issue}>{task.multica.identifier ? <span className="ms-id"><code>{task.multica.identifier}</code><CopyButton value={task.multica.identifier} /></span> : '—'}</Fact>
    {safeUrl(task.multica.issue_url) && <Fact name=""><a className="ms-link" href={safeUrl(task.multica.issue_url)!} target="_blank" rel="noopener noreferrer">{t.actions.open_multica}</a></Fact>}
    {when}
  </dl>
  if (node.step === 'dispatch') return <dl className="ms-facts">
    <Fact name={f.agent}>{task.agent.name || task.agent.id.slice(0, 8)}</Fact>
    <Fact name={f.runtime}>{env.name}{env.kind ? ` · ${env.kind}` : ''}</Fact>
    {when}
  </dl>
  if (node.step === 'run') {
    const attempt = node.attempt
    const trigger = attempt?.trigger && attempt.trigger.kind !== 'assign' ? t.flow.trigger(attempt.trigger.kind, attempt.trigger.by_name) : ''
    return <>
      {/* 0.4.7: another agent's run says so first: shown, never the result, never cancelled or rerun from here */}
      {node.role === 'collaborator' && <p className="ms-muted">{t.flow.collabNote}</p>}
      <dl className="ms-facts">
        {node.role === 'collaborator' && <Fact name={f.agent}>{attempt?.agent_name || attempt?.agent_id?.slice(0, 8) || '—'}</Fact>}
        {trigger && <Fact name={t.flow.triggerLabel}>{trigger}</Fact>}
        <Fact name={f.runtime}>{env.name}</Fact>
        {env.kind && <Fact name={f.kind}>{env.kind}</Fact>}
        {runtime?.device_name && <Fact name={f.device}><code>{runtime.device_name}</code></Fact>}
        <Fact name={f.runtimeStatus}>{attempt?.runtime_status ?? runtime?.status ?? '—'}</Fact>
        <Fact name={f.state}>{t.flow.states[node.state] ?? node.state}</Fact>
        {(attempt?.started_at ?? node.at) && <Fact name={f.started}>{t.dateTime(attempt?.started_at ?? node.at)}</Fact>}
        {attempt?.completed_at && <Fact name={f.ended}>{t.dateTime(attempt.completed_at)}</Fact>}
        {node.note && node.state !== 'running' && node.note !== 'online' && <Fact name={f.failure}>{t.failureText(node.note).why} <code>{node.note}</code></Fact>}
        {attempt?.superseded_by && <Fact name={f.superseded}><code>{attempt.superseded_by.slice(0, 8)}</code></Fact>}
        {retiredByFeedback(task, attempt?.task_id) && <Fact name={f.state}>{t.feedback.retired}</Fact>}
        {/* 0.5.1: the round a feedback comment started, numbered (round 1 is the hand-off itself) */}
        {attempt?.feedback_round ? <Fact name={f.state}>{feedbackRoundWords(t, task, attempt.feedback_round, attempt.task_id, node.state)}</Fact> : null}
        {attempt?.task_id && <Fact name={f.task}><span className="ms-id"><code>{attempt.task_id.slice(0, 8)}</code><CopyButton value={attempt.task_id} /></span></Fact>}
      </dl>
      {/* 0.5.2: the whole feedback this round was started by (the "your feedback" node shows the same words) */}
      {attempt?.feedback_round && attempt.task_id ? <FeedbackWords task={task} taskId={attempt.task_id} /> : null}
      {attempt?.messages.length ? <><p className="ms-result__label">{f.messages}</p><ul className="ms-attempts__messages">{attempt.messages.map((message) => <li key={message.seq}><code>#{message.seq} {message.type}</code> {message.summary}</li>)}</ul></> : null}
    </>
  }
  if (node.step === 'conclusion') {
    const sha = firstCommit(task)
    return <><dl className="ms-facts">
      <Fact name={f.state}>{t.flow.states[node.state] ?? node.state}</Fact>
      {sha && <Fact name={f.commit}><span className="ms-id"><code>{sha.slice(0, 12)}</code><CopyButton value={sha} /></span></Fact>}
      {/* 0.4.10: the result of a round your feedback continued from is not this one; say which rounds were replaced */}
      {Boolean(task.feedback?.retired_task_ids?.length) && <Fact name={t.feedback.retired}>{task.feedback!.retired_task_ids!.map((id) => <code key={id}>{id.slice(0, 8)} </code>)}</Fact>}
      {node.state === 'failed' && (task.status_code === 'failed' ? task.failure_code ?? node.note : node.note) && <Fact name={f.failure}>{t.failureText(task.status_code === 'failed' ? task.failure_code ?? node.note : node.note).why}</Fact>}
      {when}
    </dl><p className="ms-muted">{t.flow.resultAbove}</p></>
  }
  const by = resumedBy(node.note, task.bot_pickup)
  return <dl className="ms-facts">
    <Fact name={f.state}>{t.flow.states[node.state] ?? node.state}</Fact>
    {by && <Fact name={f.resumeRef}>{t.flow.resumedBy[by.via]}</Fact>}
    {by?.ref && <Fact name={t.flow.resumeBotRef}><span className="ms-id"><code>{by.ref.length > 24 ? `${by.ref.slice(0, 24)}…` : by.ref}</code><CopyButton value={by.ref} /></span></Fact>}
    {when}
  </dl>
}

/** "Round N · continuing from your feedback" while that run runs, "Round N · needs your OK" when it is the result waiting
 *  for you, else "Round N" (0.5.1). N is the backend's attempts[].feedback_round, never recounted here. */
export function feedbackRoundWords(t: ReturnType<typeof useText>, task: BoardTask, n: number, taskId: string, state: string): string {
  if (state === 'running') return t.feedback.roundRunning(n)
  if (task.status_code === 'needs_confirm' && task.needs_user?.[0]?.final_task_id === taskId) return t.feedback.roundConfirm(n)
  return t.feedback.round(n)
}

const NO_TASKS: readonly BoardTask[] = []

/** flowTasks: the desk's cards (the steps of task.flow are looked up there); runtimeFor: where another step's agent
 *  runs. Without task.flow both are ignored and the flow is exactly this task's own. */
export function LaneFlow({ task, runtime, runtimes = [], flowTasks = NO_TASKS, runtimeFor }: { task: BoardTask; runtime: Runtime; runtimes?: readonly RuntimeRef[]; flowTasks?: readonly BoardTask[]; runtimeFor?: (task: BoardTask) => Runtime }) {
  const t = useText()
  // Built once per task snapshot: the link measuring below depends on these, and must not re-run every render.
  // A step of a flow draws every step on the desk, joined pick-up -> hand-off (lanes.flowLanes); a lone task is unchanged.
  const lanes = useMemo(() => flowLanes(task, flowTasks), [task, flowTasks])
  const { nodes, edges, segments } = lanes
  const mine = segments?.find((seg) => seg.current) ?? null
  const ownNodes = useMemo(() => (mine ? nodes.slice(mine.first, mine.first + mine.count) : nodes), [mine, nodes])
  const now = useMemo(() => currentLaneNode(ownNodes), [ownNodes])
  // A result waiting for your OK: the pick-up step is yours now, drawn full size with a "your turn" badge.
  const yours = useMemo(() => (mine ? mine.yours : yourTurnNode(task, nodes)), [mine, task, nodes])
  const yoursAll = useMemo(() => new Set((segments ?? []).map((seg) => seg.yours).filter(Boolean) as string[]).add(yours ?? ''), [segments, yours])
  const loop = useMemo(() => loopsOnItself(task, ownNodes), [task, ownNodes])
  const tracks = useMemo(() => (segments ? flowTracks(nodes, segments) : columnTracks(nodes)), [segments, nodes])
  const rowBase = segments ? 2 : 0 // a flow adds two rows on top: the step headers, then the link row
  // 0.4.7: the three lanes, plus "other agents" only when another agent ran on the issue (lanes.lanesOf)
  const shownLanes = useMemo(() => lanesOf(nodes), [nodes])
  const taskOf = (node: LaneNode) => taskOfNode(lanes, node.id, task)
  const runtimeFor_ = (node: LaneNode) => { const owner = taskOf(node); return runtimeOfNode(node, runtimes, owner === task ? runtime : runtimeFor?.(owner) ?? null) }
  const stepOf = (node: LaneNode) => segments?.find((seg) => node.id.startsWith(`s${seg.step}:`)) ?? null
  const canvas = useRef<HTMLDivElement | null>(null)
  const origin = useRef<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [focused, setFocused] = useState<string | null>(now)
  const [paths, setPaths] = useState<Path[]>([])
  const [size, setSize] = useState({ width: 0, height: 0 })
  const ids = nodes.map((node) => `${node.id}:${node.state}`).join('|')
  const selected = nodes.find((node) => node.id === open) ?? null

  // Draw the links from the nodes' real boxes, so they follow any layout (wide lanes or the narrow single column).
  const measure = useCallback(() => {
    const root = canvas.current
    if (!root) return
    const frame = root.getBoundingClientRect()
    const box = (id: string) => { const el = root.querySelector<HTMLElement>(`[data-lane-node="${CSS.escape(id)}"]`); if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left - frame.left, t: r.top - frame.top, r: r.right - frame.left, b: r.bottom - frame.top } }
    // A flow's link row (between the step headers and the lanes): a join that skips steps runs along its middle.
    const row = root.querySelector<HTMLElement>('.ms-lanes__linkrow')?.getBoundingClientRect()
    const rowY = row && row.height > 0 ? (row.top + row.bottom) / 2 - frame.top : null
    const order = new Map(nodes.map((node, index) => [node.id, index]))
    const next: Path[] = []
    for (const edge of edges as LaneEdge[]) {
      const a = box(edge.from); const b = box(edge.to)
      if (!a || !b) continue
      // Wide lanes: the next step sits in the next column. Narrow: it sits below, in one column.
      const across = b.l >= a.r
      // A join over the steps in between (step 2 -> step 4 past a cancelled step 3): up out of the pick-up, along the
      // link row, down into the hand-off, so it crosses no node; stacked, it runs down the right margin, outside the
      // retry line. Its word sits on the line itself, in the row no header or node uses.
      const over = edge.join && edge.skip
      // 0.4.7: a call into a lane below (the agent asking another agent in) leaves from the caller's bottom, so it never
      // shares the caller's right side with the link carrying on along the caller's own chain. Stacked, a link that jumps
      // over nodes (the agent's chain past a collaborator's run) runs down the right margin, between the retry line and
      // the join, never through a node.
      const skips = Math.abs((order.get(edge.to) ?? 0) - (order.get(edge.from) ?? 0)) > 1
      const geo = over ? (across && rowY !== null ? retryPath(a, b, Math.min(a.t, b.t) - rowY) : retrySidePath(a, b, 38))
        : edge.state === 'retry' ? (across ? retryPath(a, b) : retrySidePath(a, b))
        : across ? (edge.call && b.t >= a.b ? dropPath(a, b) : channelPath(a, b)) : skips ? retrySidePath(a, b, 30) : columnPath(a, b)
      // Only the retry arc and the join between steps carry a word. A broken link is the dashed line alone: its run
      // node already says "connection lost". The join's word sits in its own wide channel between the steps (wide
      // layout only: stacked, the next step's header already says it).
      const label = edge.state === 'retry' ? t.flow.retry : edge.join && edge.continues && across ? t.flowGroup.continues(edge.continues) : undefined
      // a long join over skipped steps says its word just above the line, ending short of where it turns down into its
      // step (where that step is read), never on the turn or the arrow
      const onRow = over && rowY !== null && across
      next.push({ key: `${edge.from}>${edge.to}`, d: geo.d, state: edge.state, join: edge.join, label, ...(onRow ? { anchor: 'end' as const } : {}),
        lx: onRow ? (b.l + b.r) / 2 - 14 : geo.lx, ly: onRow ? rowY - 4 : geo.ly })
    }
    if (loop) {
      const run = ownNodes.find((node) => node.step === 'run'); const a = run && box(run.id)
      if (a) { const geo = loopPath(a); next.push({ key: 'loop', d: geo.d, state: 'retry', label: t.flow.retrying, lx: geo.lx, ly: geo.ly }) }
    }
    setPaths(next); setSize({ width: root.scrollWidth, height: root.scrollHeight })
  }, [edges, loop, nodes, ownNodes, t])

  // When the flow is wider than the drawer it scrolls sideways; a fade on each side that still has more to see.
  const scroller = useRef<HTMLDivElement | null>(null)
  const [more, setMore] = useState({ left: false, right: false })
  // Steps scrolled out of view on the left (behind the lane names): "N steps before this", one click back to the start.
  const [before, setBefore] = useState(0)
  const edgesSeen = useCallback(() => {
    const el = scroller.current
    if (!el) return
    const edge = el.getBoundingClientRect().left + LANE_NAMES_PX + 8
    setBefore(el.scrollLeft > 1 ? [...el.querySelectorAll<HTMLElement>('[data-lane-node]')].filter((node) => node.getBoundingClientRect().left < edge).length : 0)
    const left = el.scrollLeft > 1; const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
    // each fade is as wide as what is hidden on that side, up to its full width: a few hidden pixels get a light fade
    el.style.setProperty('--ms-fade-left', `${Math.min(EDGE_FADE_PX, Math.round(el.scrollLeft))}px`)
    el.style.setProperty('--ms-fade-right', `${Math.min(EDGE_FADE_PX, Math.round(el.scrollWidth - el.clientWidth - el.scrollLeft))}px`)
    setMore((was) => (was.left === left && was.right === right ? was : { left, right }))
    // review N-1: a step mostly scrolled away keeps "Step n" readable: its sticky name gets only the width of the step
    // still in view (from where the name sticks, after the lane names, to the step's right end), so it shrinks from the
    // right (title ellipsis) instead of sliding under the lane names from the left. A step fully in view is not capped.
    const stick = el.getBoundingClientRect().left + LANE_NAMES_PX + 8
    for (const head of el.querySelectorAll<HTMLElement>('[data-flow-step]')) {
      const box = head.getBoundingClientRect()
      head.style.setProperty('--ms-step-room', box.left < stick ? `${Math.max(0, Math.round(box.right - stick - 8))}px` : '100%')
    }
  }, [])

  useLayoutEffect(() => { measure(); edgesSeen() }, [ids, measure, edgesSeen])
  // Opening a task (or the work moving on) brings the current step into view when the flow scrolls sideways.
  // When the whole flow fits nothing scrolls; otherwise only as far as the current node needs to clear the sticky
  // lane names and the fades, so as much of the first columns as possible stays in view. Later user scrolling is left alone.
  const shownRef = useRef<string | null>(null)
  // Whether keyboard focus is inside the chart (a node removed by a task switch takes focus with it, without a blur).
  const focusInside = useRef(false)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    if (shownRef.current !== task.ref) {
      const switched = shownRef.current !== null
      shownRef.current = task.ref; el.scrollLeft = 0 // a newly opened task starts at the left
      // Another task in the same drawer (P21-4): Tab goes to its current node, not to a node of the task before; and
      // when focus was in the chart, it moves there too, so the keyboard carries on in the new chart.
      if (switched) {
        setFocused(now)
        const into = now ? canvas.current?.querySelector<HTMLButtonElement>(`[data-lane-node="${CSS.escape(now)}"]`) : null
        if (focusInside.current && into) into.focus({ preventScroll: true })
      }
    }
    const cur = now ? canvas.current?.querySelector<HTMLElement>(`[data-lane-node="${CSS.escape(now)}"]`) : null
    // In a flow: the whole current step when it fits beside the lane names and fades; else from its first node to its
    // current node when that fits; else the current node alone (a lone task: the current node, as before).
    const view = el.getBoundingClientRect()
    const room = view.width - LANE_NAMES_PX - 2 * EDGE_FADE_PX
    const boxOf = (selector: string) => canvas.current?.querySelector<HTMLElement>(selector)?.getBoundingClientRect() ?? null
    const head = mine ? boxOf(`[data-flow-step="${mine.step}"]`) : null
    const start = mine ? boxOf(`[data-lane-node="${CSS.escape(nodes[mine.first]?.id ?? '')}"]`) : null
    const here = cur?.getBoundingClientRect() ?? null
    const target = head && head.width <= room ? head
      : start && here && here.right - start.left <= room ? { left: start.left, right: here.right } : here
    canvas.current?.style.removeProperty('padding-right') // room an earlier snap added (below)
    const max = el.scrollWidth - el.clientWidth
    if (target && max > 0) {
      // then line the left edge up with a node, so the first node in view is whole, never half under the lane names.
      // At the end of the chart the next node may need a few px more than there is to scroll: the canvas gets just that
      // much room on its right (0.4.7, seen with a collaborator's lane), instead of leaving the first node cut.
      const content = (box: { left: number; right: number }) => ({ l: box.left - view.left + el.scrollLeft, r: box.right - view.left + el.scrollLeft })
      const boxes = [...(canvas.current?.querySelectorAll<HTMLElement>('[data-lane-node]') ?? [])].map((node) => content(node.getBoundingClientRect())).sort((a, b) => a.l - b.l)
      const to = snapLeft(scrollToShow(el.scrollLeft, max, view, target), Number.POSITIVE_INFINITY, el.clientWidth, boxes, content(target))
      if (to > max && canvas.current) canvas.current.style.paddingRight = `calc(.25rem + ${Math.ceil(to - max)}px)`
      el.scrollLeft = to
    }
    edgesSeen()
  }, [task.ref, now, mine, edgesSeen])
  useEffect(() => {
    const root = canvas.current
    if (!root || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => { measure(); edgesSeen() }); observer.observe(root)
    if (scroller.current) observer.observe(scroller.current)
    return () => observer.disconnect()
  }, [measure, edgesSeen])

  const close = useCallback((refocus = true) => {
    const back = origin.current
    setOpen(null); origin.current = null
    if (refocus) window.setTimeout(() => back?.focus(), 0)
  }, [])
  useEffect(() => { setOpen(null) }, [task.ref])
  useEffect(() => {
    if (!open) return
    // Esc closes the details first; the drawer only closes on the next Esc (it skips while details are open).
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); close() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, node: LaneNode) => {
    const index = nodes.findIndex((item) => item.id === node.id)
    const target = ['ArrowRight', 'ArrowDown'].includes(event.key) ? nodes[(index + 1) % nodes.length] : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? nodes[(index - 1 + nodes.length) % nodes.length]
      : event.key === 'Home' ? nodes[0] : event.key === 'End' ? nodes.at(-1) : null
    if (!target) return
    event.preventDefault(); setFocused(target.id)
    canvas.current?.querySelector<HTMLButtonElement>(`[data-lane-node="${CSS.escape(target.id)}"]`)?.focus()
  }

  const label = (node: LaneNode) => (node.step === 'run' ? t.flow.attemptNo(node.attemptNo ?? 1) : t.flow.nodes[node.step] ?? node.step)
  // What a screen reader says for a node (P21-3): the words on its face, never an internal id: "Step 2 · Multica ·
  // Dispatch · coder" (step only in a flow; the lane only when the type does not already say it).
  const nodeName = (node: LaneNode) => {
    const seg = stepOf(node)
    const { kind, title, sub } = faceText(t, node, taskOf(node), runtimeFor_(node), yoursAll.has(node.id))
    const lane = t.flow.lanes[node.lane].label
    // 0.4.7: how a run another agent (or the platform) started was started: "Other agents · Other agent · run 1 · reviewer ·
    // Asked in by coder's comment"
    const started = node.step === 'run' && (node.role === 'collaborator' || ['mention', 'reassign', 'wakeup', 'other'].includes(node.attempt?.trigger?.kind ?? '')) ? sub : null
    return [seg ? t.flowGroup.step(seg.step) : null, lane !== kind ? lane : null, kind, title, started].filter(Boolean).join(' · ')
  }
  const tab = tabStop(nodes, focused, now)
  const renderNode = (node: LaneNode, index: number) => {
    const owner = taskOf(node)
    const mark = yoursAll.has(node.id)
    return <button key={node.id} type="button" className="ms-lnode" data-lane-node={node.id} data-tone={mark ? 'warn' : TONE[node.state] ?? 'idle'} data-state={node.state} data-reached={!notReached(node) || mark} data-yours={mark || undefined}
      aria-current={node.id === now ? 'step' : undefined} aria-pressed={open === node.id} aria-controls="ms-lanes-detail" tabIndex={tab === node.id ? 0 : -1}
      aria-label={`${nodeName(node)} · ${t.flow.states[node.state] ?? node.state}${node.id === now ? ` · ${node.id === yours ? t.flow.yourTurn : t.flow.current}` : ''}`}
      style={{ ['--row' as string]: String(shownLanes.indexOf(node.lane) + 1 + rowBase), ['--col' as string]: String(columnOf(index, segments)) }}
      onFocus={() => setFocused(node.id)} onKeyDown={(event) => onKeyDown(event, node)}
      onClick={(event) => { origin.current = event.currentTarget; setFocused(node.id); setOpen(open === node.id ? null : node.id) }}>
      {/* lane name, shown in the narrow single column only; skipped when the type line already says it ("Multica") */}
      {t.flow.lanes[node.lane].label !== t.flow.kinds[node.step] && <span className="ms-lnode__lane">{t.flow.lanes[node.lane].label}</span>}
      {/* The current step is marked by its glowing frame only (and aria-current); no extra chip. */}
      <NodeFace node={node} task={owner} runtime={runtimeFor_(node)} current={node.id === now} yourTurn={mark}
        status={mark ? null : <span className="ms-status ms-lnode__pill" data-tone={TONE[node.state] ?? 'idle'}><span className="ms-dot" aria-hidden="true" />{node.state === 'stalled' ? t.flow.broken : t.flow.states[node.state] ?? node.state}</span>} />
    </button>
  }
  const name = task.flow ? flowName(task.flow) : ''
  const selectedStep = selected ? stepOf(selected) : null
  return <section className="ms-lanes" aria-label={segments ? t.flowGroup.laneLabel(name) : t.flow.label(task.title)} data-flow={segments ? 'true' : undefined}>
    <p className="ms-lanes__hint">{segments ? t.flowGroup.laneHint : t.flow.hint}</p>
    {/* 0.5.4: Multica not readable: its runs are left out (fail closed); say so instead of letting them vanish */}
    {runsHidden(task) && <p className="ms-lanes__offline" role="status">{t.flow.runsHidden}</p>}
    {lanes.missing.length > 0 && <p className="ms-lanes__hint">{t.flowGroup.laneMissing(lanes.missing.join(', '))}</p>}
    {/* When the flow is wider than the drawer, the current step sits at the right; what scrolled off on the left is
        counted here, so the start ("handed off by …") is never silently gone. */}
    {before > 0 && <button type="button" className="ms-lanes__before" onClick={() => scroller.current?.scrollTo({ left: 0, behavior: 'smooth' })}>← {segments && !segments[0].current ? t.flowGroup.laneBack(segments[0].step) : t.flow.before(before)}</button>}
    <div className="ms-lanes__scroll" ref={scroller} onScroll={edgesSeen} data-more-left={more.left} data-more-right={more.right}>
      {/* One fixed-width column per step in time order, so links only run rightward, each in its own fixed channel. */}
      <div className="ms-lanes__canvas" ref={canvas} data-flow={segments ? 'true' : undefined} style={{ ['--ms-tracks' as string]: tracks, ['--ms-lane-count' as string]: String(shownLanes.length) }}
        onFocus={() => { focusInside.current = true }} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) focusInside.current = false }}>
        {shownLanes.map((lane, row) => <div key={lane} className="ms-lanes__band" data-lane={lane} style={{ ['--row' as string]: String(row + 1 + rowBase) }} aria-hidden="true">
          <strong title={t.flow.lanes[lane].hint}>{t.flow.lanes[lane].label}</strong><i className="ms-lanes__edge" /></div>)}
        <svg className="ms-lanes__links" width={size.width} height={size.height} aria-hidden="true">
          {/* Arrowheads in px (userSpaceOnUse), not scaled by the stroke: a clear 10px head on every link. */}
          <defs>{['done', 'active', 'fail', 'pending', 'broken', 'retry', 'join'].map((state) => <marker key={state} id={`ms-arrow-${state}`} className="ms-lanes__arrow" data-state={state} viewBox="0 0 10 10" refX="10" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto"><path d="M 0 1 L 10 5 L 0 9 z" /></marker>)}</defs>
          {paths.map((path) => <g key={path.key} data-state={path.state} data-join={path.join || undefined}>
            <path className="ms-lanes__link" d={path.d} markerEnd={`url(#ms-arrow-${path.join && path.state !== 'done' ? 'join' : path.state})`} />
            {path.label && <text className="ms-lanes__tag" x={path.lx} y={path.ly} textAnchor={path.anchor ?? 'middle'}>{path.label}</text>}
          </g>)}
        </svg>
        {/* the header row's cell above the lane names: covers step names scrolling past on the left */}
        {segments && <span className="ms-lanes__corner" aria-hidden="true" />}
        {/* the row a join over skipped steps runs along (measured for its height; empty otherwise) */}
        {segments && <span className="ms-lanes__linkrow" aria-hidden="true" />}
        {segments
          // A flow: one group per step (its header row, a tinted band behind its columns, its nodes); the grid places
          // the group's children directly, so the lanes stay one continuous grid across steps.
          ? segments.map((seg) => { const span = { ['--from' as string]: String(columnOf(seg.first, segments)), ['--to' as string]: String(columnOf(seg.first + seg.count - 1, segments) + 1) }
            return <div key={seg.ref} className="ms-lanes__group" role="group" aria-labelledby={`ms-flow-step-${seg.step}`}>
            <span className="ms-lanes__stepband" data-current={seg.current} aria-hidden="true" style={span} />
            <span id={`ms-flow-step-${seg.step}`} className="ms-lanes__step" data-flow-step={seg.step} data-current={seg.current} title={seg.title} style={span}>
              {/* sticky inside its own step's columns: the name stays readable while that step scrolls under the lane names */}
              <span className="ms-lanes__stepname">
                {/* "Step n" and the title apart, so a narrow name ellipsizes the title and never loses which step it is (N-1) */}
                <strong><span>{t.flowGroup.step(seg.step)}</span>&nbsp;·&nbsp;<span>{seg.title}</span></strong>
                <span className="ms-status" data-tone={STATUS_TONE[seg.task.status_code] ?? 'idle'}><span className="ms-dot" aria-hidden="true" />{t.statusWords(seg.task.status_code).label}</span>
                {seg.current && <span className="ms-badge">{t.flowGroup.current}</span>}
              </span>
            </span>
            {nodes.slice(seg.first, seg.first + seg.count).map((node, offset) => renderNode(node, seg.first + offset))}
          </div> })
          : nodes.map((node, index) => renderNode(node, index))}
      </div>
    </div>
    {/* The selected step's details: a fixed bar under the flow (never a layer over it), switching with the selection. */}
    <section id="ms-lanes-detail" className="ms-lanes__detail" data-open={Boolean(selected)} aria-live="polite" aria-labelledby={selected ? 'ms-lanes-detail-title' : undefined}>
      {selected ? <>
        <header><div><span className="ms-lnode__kind">{selectedStep ? `${t.flowGroup.laneStep(selectedStep.step, selectedStep.title)} · ` : ''}{t.flow.lanes[selected.lane].label} · {label(selected)}</span>
          <h4 id="ms-lanes-detail-title">{t.flow.states[selected.state] ?? selected.state}</h4></div>
          <button type="button" className="ms-icon-button" onClick={() => close()} aria-label={t.flow.close}>×</button></header>
        <NodeDetails node={selected} task={taskOf(selected)} runtime={runtimeFor_(selected)} />
      </> : <p className="ms-muted">{t.flow.detailEmpty}</p>}
    </section>
    {/* The links for a screen reader, by the nodes' own words (P21-3); a join between steps says which steps it joins. */}
    <ol className="ms-sr" aria-label={t.flow.edgesLabel}>{edges.map((edge) => {
      const a = nodes.find((node) => node.id === edge.from); const b = nodes.find((node) => node.id === edge.to)
      if (!a || !b) return null
      const state = t.flow.edgeStates[edge.state] ?? edge.state
      const from = stepOf(a); const to = stepOf(b)
      return <li key={`${edge.from}>${edge.to}`}>{edge.join && from && to ? t.flowGroup.laneJoin(from.step, to.step, state) : t.flow.edge(nodeName(a), nodeName(b), state)}</li>
    })}</ol>
  </section>
}
