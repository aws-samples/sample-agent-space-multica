// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppApi, useAppInfo } from '@kirocrew/app-sdk'
import styles from './styles.css?inline'
import {
  actionBlocked, agentName, badgeCount, columns, confirmTarget, deskCounts, splitNeeds, findTask, firstCommit, flowMarks, initialOf, isBoard, isDismissed, launchBlocked, launchedBy,
  needsButtons, NEEDS_CONSENT, pollMs, portForwardHint, setupState, taskIdOf, TONE, type Board, type BoardTask, type NeedsYou, type Stage,
  FEEDBACK_ON,
} from './board'
import { AgentsView } from './Agents'
import { ConnectionPill, ConnectPanel, OffState, PermissionGuide, SyncBar, type Prefill } from './Connect'
import { DeployWizard } from './DeployWizard'
import { confirmMeaning, nextWords, statusLabel, TaskDetail } from './Detail'
import { noteSync } from './feedbackWords'
import { FlowChip } from './Flow'
import { runtimeOf } from './lanes'
import { LaunchForm } from './Launch'
import { API, backendDiagnosis, ConfirmDialog, Drawer, FeedbackDialog, friendlyError, isOnline, RuntimeChip, SetupChecklist, syncAgo } from './Shared'
import { AgentWizard, CapacityWizard } from './Wizards'
import { FLOWS, type FlowId } from './wizardPlan'
import type { Text } from './copy'
import { currentLanguage, useText } from './i18n'

// 0.4.5 (K-7): this file is the task desk and the root component. The connection drawer, the approvals guide and the
// sync bar are in Connect.tsx, the hand-off form in Launch.tsx, the two wizards in Wizards.tsx, the Agents tab in
// Agents.tsx, and what they share in Shared.tsx.

interface Toast { id: number; text: string; tone: 'ok' | 'warn' | 'fail' }

function needsHeading(t: Text, need: NeedsYou, task: BoardTask | undefined): string {
  if (need.kind === 'decide_stalled' && task?.elapsed_s) return t.needs.stalledFor(need.title ?? '', t.duration(task.elapsed_s * 1000))
  if (need.kind === 'reconnect') return need.reason_code === 'not_configured' || need.reason_code === 'not_connected' ? t.needs.kinds.reconnect('') : need.primary_action === 'sign_in' ? t.needs.signIn : t.pill.unreachable
  return (t.needs.kinds[need.kind] ?? t.needs.other)(need.title ?? '')
}
function needsReason(t: Text, need: NeedsYou, task: BoardTask | undefined, connection: Board['connection']): string {
  if (need.kind === 'reconnect' && portForwardHint(need.reason_code, connection)) return t.needs.portForward  // 0.5.4
  if (need.kind === 'confirm_result') {
    const why = confirmMeaning(t, need.reason_code)
    if (why) return why
    const sha = firstCommit(task); return sha ? t.needs.commitToCheck(sha.slice(0, 7)) : t.needs.resultToCheck
  }
  return t.reasonText(need.reason_code)
}

/** Everything only you can move, each with the button that moves it. */
function NeedsYouSection({ board, busy, onAction }: { board: Board; busy: boolean; onAction: (action: string, task: BoardTask | undefined, need: NeedsYou, origin: HTMLElement) => void }) {
  const t = useText()
  const items = board.needs_you
  const synced = syncAgo(t, board.connection.last_sync_at)
  const { shown, more } = splitNeeds(items) // 0.4.5 (PX-12): a long list folds, so the board stays on the first screen
  const row = (need: NeedsYou, index: number) => {
    const task = board.tasks.find((item) => item.ref === need.task_ref)
    return <li key={`${need.kind}-${need.task_ref ?? index}`} data-tone={need.kind === 'decide_failed' ? 'fail' : 'warn'}>
      <span className="ms-dot" aria-hidden="true" />
      <div className="ms-needs__text"><strong>{needsHeading(t, need, task)}</strong><span>{needsReason(t, need, task, board.connection)}</span></div>
      <div className="ms-needs__actions">{needsButtons(need).map((button) => {
        const blocked = button.action === 'launch_again' && launchBlocked(board.connection) // 0.4.4 (U-6)
        const refused = task ? actionBlocked(task, button.action) : null // 0.5.1: the backend leaves it out; greyed if it ever came
        return <button key={button.action} type="button" className={`ms-button${button.primary && !refused ? ' ms-button--primary' : ''}`} disabled={(busy && button.action !== 'view_result') || blocked || Boolean(refused)} title={blocked ? t.launchBlocked : refused ? t.rerunBlocked : undefined} onClick={(event) => onAction(button.action, task, need, event.currentTarget)}>{t.actionLabel(button.action)}</button>
      })}</div>
    </li>
  }
  return <section className="ms-needs" data-empty={items.length === 0} aria-labelledby="ms-needs-title">
    <header className="ms-needs__head">
      <h2 id="ms-needs-title">{t.needs.title}{items.length > 0 && <span className="ms-count">{items.length}</span>}</h2>
      <p className="ms-muted">{t.desk.summary(deskCounts(board.counts), items.length)}</p>
    </header>
    {items.length === 0 ? <p className="ms-needs__empty"><span className="ms-dot ms-dot--ok" aria-hidden="true" />{t.needs.empty}<span className="ms-muted">{t.needs.lastSync(synced)}</span></p>
      : <><ul className="ms-needs__list">{shown.map(row)}</ul>
        {more.length > 0 && <details className="ms-needs__more"><summary>{t.needs.more(more.length)}</summary>
          <ul className="ms-needs__list">{more.map((need, index) => row(need, shown.length + index))}</ul></details>}</>}
  </section>
}

function TaskCard({ board, task, selected, moved, busy, mark, related, onOpen, onAction, onFlowHover }: { board: Board; task: BoardTask; selected: boolean; moved: boolean; busy: boolean; mark?: number; related: boolean; onOpen: (origin: HTMLElement) => void; onAction: (action: string, origin: HTMLElement) => void; onFlowHover: (flowId: string | null) => void }) {
  const t = useText()
  const tone = TONE[task.status_code] ?? 'idle'
  const { action, primary } = task.card_action
  // 0.4.6: a step of a flow carries its flow's accent and chip; pointing at it lights the flow's other cards (data-related)
  const flowId = task.flow?.id ?? null
  const hover = flowId ? { onMouseEnter: () => onFlowHover(flowId), onMouseLeave: () => onFlowHover(null), onFocus: () => onFlowHover(flowId), onBlur: () => onFlowHover(null) } : {}
  // nosemgrep: react-props-spreading -- the spread is this component's own hover/focus handlers
  return <article className="ms-tcard" data-tone={tone} data-selected={selected} data-moved={moved} data-flow={flowId ? mark ?? 0 : undefined} data-related={related || undefined} {...hover}>
    <button type="button" className="ms-tcard__main" aria-pressed={selected} onClick={(event) => onOpen(event.currentTarget)}>
      <span className="ms-tcard__top"><span className="ms-status" data-tone={tone}><span className="ms-dot" aria-hidden="true" />{statusLabel(t, task)}</span>{isDismissed(task) && <span className="ms-badge">{t.dismissedTag}</span>}{task.decision_pending && <span className="ms-badge" data-tone="warn">{t.yourCall}</span>}{task.feedback?.many_tasks && <span className="ms-badge" data-tone="warn" title={t.feedback.many(task.feedback.task_count)}>{t.feedback.manyShort(task.feedback.task_count)}</span>}<FlowChip task={task} mark={mark} />{related && <span className="ms-sr">{t.flowGroup.related}</span>}</span>
      {/* The issue number sits at the right of the title line, so a wide status never pushes it onto a line of its own. */}
      <span className="ms-tcard__head"><strong className="ms-tcard__title">{task.title}</strong>{task.multica.identifier && <code className="ms-tcard__id">{task.multica.identifier}</code>}</span>
      <span className="ms-tcard__meta"><span className="ms-avatar ms-avatar--sm" aria-hidden="true">{initialOf(agentName(board, task.agent))}</span><span className="ms-tcard__agent">{agentName(board, task.agent)}</span>{task.elapsed_s != null && <><span aria-hidden="true">·</span><span>{t.duration(task.elapsed_s * 1000)}</span></>}</span>
    </button>
    <div className="ms-tcard__foot">
      <span className="ms-tcard__next">{nextWords(t, task)}</span>
      <button type="button" className={`ms-button ms-button--small${primary ? ' ms-button--primary' : ''}`} disabled={(busy && NEEDS_CONSENT.has(action)) || (action === 'launch_again' && launchBlocked(board.connection)) || Boolean(actionBlocked(task, action))} title={action === 'launch_again' && launchBlocked(board.connection) ? t.launchBlocked : actionBlocked(task, action) ? t.rerunBlocked : undefined} onClick={(event) => (['view', 'view_result', 'decide'].includes(action) ? onOpen(event.currentTarget) : onAction(action, event.currentTarget))}>{t.actionLabel(action)}</button>
    </div>
  </article>
}

function Columns({ board, openRef, moved, busy, onOpen, onAction }: { board: Board; openRef: string | null; moved: ReadonlySet<string>; busy: boolean; onOpen: (task: BoardTask, origin: HTMLElement) => void; onAction: (action: string, task: BoardTask, origin: HTMLElement) => void }) {
  const t = useText()
  const marks = flowMarks(board.tasks)
  const [hovered, setHovered] = useState<string | null>(null)
  // the flow lit on the desk: the one pointed at, else the open task's
  const lit = hovered ?? board.tasks.find((task) => task.ref === openRef)?.flow?.id ?? null
  return <div className="ms-columns" role="region" aria-label={t.desk.label}>
    {columns(board.tasks).map(({ stage, tasks }, index) => {
      const flowing = tasks.some((task) => ['handing_off', 'queued', 'running', 'retrying'].includes(task.status_code)) || (stage === 'needs_confirm' && tasks.length > 0)
      return <section key={stage} className="ms-column" data-stage={stage} data-flowing={flowing} data-empty={tasks.length === 0} aria-label={t.desk.columnCount(t.stage[stage as Stage], tasks.length)}>
        <header className="ms-column__head">
          <span className="ms-column__n" aria-hidden="true">{index + 1}</span>
          <strong className="ms-column__name">{t.stage[stage as Stage]}</strong>
          <span className="ms-column__count" aria-hidden="true">{tasks.length}</span>
        </header>
        <div className="ms-column__body">
          {tasks.length ? tasks.map((task) => <TaskCard key={task.ref} board={board} task={task} selected={openRef === task.ref} moved={moved.has(task.ref)} busy={busy}
            mark={task.flow ? marks.get(task.flow.id) : undefined} related={Boolean(lit && task.flow?.id === lit && openRef !== task.ref)} onFlowHover={setHovered}
            onOpen={(origin) => onOpen(task, origin)} onAction={(action, origin) => onAction(action, task, origin)} />)
            : <p className="ms-column__empty">{t.desk.columnEmpty}</p>}
        </div>
      </section>
    })}
  </div>
}

type Act = (origin: HTMLElement) => void
function EmptyDesk({ board, onLaunch, onAgents, onConnect, onPrepare, onNew }: { board: Board; onLaunch: () => void; onAgents: () => void; onConnect: Act; onPrepare: Act; onNew: Act }) {
  const t = useText()
  const online = board.agents.filter(isOnline)
  return <div className="ms-start">
    {/* ① Something is still missing before a first hand-off: the four-step checklist leads, not "hand off your first step". */}
    {setupState(board).next !== 'launch' ? <SetupChecklist board={board} onConnect={onConnect} onPrepare={onPrepare} onNew={onNew} onLaunch={() => onLaunch()} />
      : <section className="ms-card ms-start__main" aria-labelledby="ms-start-title">
      <h2 id="ms-start-title">{t.empty.title}</h2>
      <p className="ms-start__body">{t.empty.body}</p>
      <p className="ms-example">{online[0] ? t.empty.example(online[0].name || online[0].id.slice(0, 8)) : t.empty.exampleNoAgent}</p>
      <div className="ms-actions"><button type="button" className="ms-button ms-button--primary ms-button--large" onClick={onLaunch}>{t.empty.cta} →</button></div>
    </section>}
    <section className="ms-card" aria-labelledby="ms-online-title">
      <h3 id="ms-online-title" className="ms-card__title">{t.empty.agentsTitle}</h3>
      {online.length ? <ul className="ms-agent-list">{online.map((agent) => <li key={agent.id}><span className="ms-avatar" aria-hidden="true">{initialOf(agent.name)}</span><span><strong>{agent.name}</strong><small><RuntimeChip runtime={agent.runtime} /></small></span><span className="ms-status" data-tone="ok"><span className="ms-dot" aria-hidden="true" />{t.agents.online}</span></li>)}</ul>
        : <p className="ms-muted">{t.empty.noAgents}</p>}
      <button type="button" className="ms-link" onClick={onAgents}>{t.nav.agents} →</button>
    </section>
  </div>
}

type DeepLink = { key: string; reads: number; quiet: boolean }
const linkInAddress = (): DeepLink | null => {
  const key = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('task')
  return key ? { key, reads: 0, quiet: false } : null
}

type Tab = 'desk' | 'agents'
type Consent = { action: 'confirm_result' | 'cancel' | 'rerun' | 'dismiss' | 'abandon'; task: BoardTask; taskId: string | null } | { action: 'disconnect' }

/** The confirm dialog's body. 0.4.4 (U-3): confirming a Bot's task says that Bot is woken to continue its step once;
 *  any other task says it is only recorded and nothing continues by itself. */
function consentBody(t: Text, consent: Exclude<Consent, { action: 'disconnect' }>): string {
  const sha = firstCommit(consent.task)?.slice(0, 7) ?? null
  const origin = launchedBy(consent.task)
  if (consent.action === 'confirm_result' && origin?.via === 'bot') return t.confirm.confirmBot(origin.name, sha)
  if (consent.action === 'dismiss' && consent.task.status_detail?.reason_code === 'feedback_waiting') return t.confirm.dismissFeedbackWaiting
  const body = t.confirm[consent.action].body(sha)
  return consent.action === 'rerun' && consent.task.rerun_warnings?.includes('rerun_after_delivery') ? `${body} ${t.confirm.rerunAfterDelivery}` : body
}

export default function AgentSpaceMultica() {
  const api = useAppApi(); const info = useAppInfo(); const active = info.active ?? true
  const t = useText()
  const [board, setBoard] = useState<Board | null>(null)
  const [backendProblem, setBackendProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState<Tab>('desk')
  const [openRef, setOpenRef] = useState<string | null>(null)
  const [drawer, setDrawer] = useState<'task' | 'launch' | 'connect' | 'capacity' | 'newAgent' | null>(null)
  const [connectMounted, setConnectMounted] = useState(false)
  // The two wizards mount on first open and are then only hidden, so closing one keeps its progress; finishing resets it.
  const [wizards, setWizards] = useState({ capacity: 0, newAgent: 0 })
  const [agentPreset, setAgentPreset] = useState<{ runtimeId: string; at: number } | null>(null)
  // The deploy wizard (a full-page dialog over the app): which flow is open, what its finish screen fills into the
  // connect form, and when a runtime flow finished (the "prepare a runtime" drawer then waits for discovery).
  // ?wizard=<flow> opens one directly (review links and screenshots).
  const [deploy, setDeploy] = useState<FlowId | null>(() => {
    const flow = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('wizard')
    return FLOWS.includes(flow as FlowId) ? (flow as FlowId) : null
  })
  const [prefill, setPrefill] = useState<Prefill | null>(null)
  const [deployDone, setDeployDone] = useState(0)
  const deployOpener = useRef<HTMLElement | null>(null)
  const [launchAgent, setLaunchAgent] = useState<string | null>(null)
  // 「交新任务」 from a delivered task: the form opens with its agent, a new title and its description (0.4.3)
  const [launchFrom, setLaunchFrom] = useState<BoardTask | null>(null)
  const [consent, setConsent] = useState<Consent | null>(null)
  // 0.4.10 「提意见继续」: the task whose feedback dialog is open
  const [feedbackFor, setFeedbackFor] = useState<BoardTask | null>(null)
  const [moved, setMoved] = useState<ReadonlySet<string>>(new Set())
  const [toasts, setToasts] = useState<Toast[]>([])
  const stages = useRef<Map<string, string> | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  // A task to open once it is on the board: ?task=<id> from a notification or a Bot, or the task just handed off.
  // `quiet` is for the handoff (no "not found" if it takes a while); a link gives up after a few board reads.
  const deepLink = useRef<DeepLink | null>(linkInAddress())

  const toast = useCallback((text: string, tone: Toast['tone'] = 'ok') => {
    const id = Date.now() + Math.random()
    setToasts((list) => [...list.slice(-2), { id, text, tone }])
    window.setTimeout(() => setToasts((list) => list.filter((item) => item.id !== id)), 6000)
  }, [])

  const refresh = useCallback(async () => {
    try {
      // 0.6.0: the language goes along so the bell speaks the page's language (the backend has no locale of its own)
      const body = await api.get<unknown>(`${API}/board?locale=${encodeURIComponent(currentLanguage())}`, { redirect: 'error' })
      if (!isBoard(body)) throw new Error('malformed')
      // The only motion: a card that moved to another column, and a result that came back.
      const next = new Map(body.tasks.map((task) => [task.ref, task.stage]))
      if (stages.current) {
        const changed = new Set<string>()
        for (const task of body.tasks) {
          const before = stages.current.get(task.ref)
          if (before && before !== task.stage) changed.add(task.ref)
          if (before && before !== 'needs_confirm' && task.stage === 'needs_confirm') toast(t.toasts.resultBack(task.title), 'warn')
        }
        if (changed.size) { setMoved(changed); window.setTimeout(() => setMoved(new Set()), 1800) }
      }
      stages.current = next
      // 0.5.4: a successful sync (or Multica coming back) lets a round whose words could not be read try again
      noteSync(body.connection.status === 'connected', body.connection.last_sync_at)
      setBoard(body); setBackendProblem('')
      const link = deepLink.current
      if (link) {
        const target = findTask(body, link.key)
        link.reads += 1
        if (target) { deepLink.current = null; setOpenRef(target.ref); setTab('desk'); setDrawer('task') }
        else if (link.reads >= 3) { deepLink.current = null; if (!link.quiet) toast(t.toasts.taskNotFound, 'warn') }
      }
    } catch (failure) {
      const { text, hint } = backendDiagnosis(t, failure)
      noteSync(false, null)  // the app's own backend is not answering: its next good board counts as coming back
      setBoard(null); setBackendProblem(t.backend.unavailable(text, hint))
    }
  }, [api, toast, t])

  // Read the board at least as often as the backend pulls from Multica: min(sync interval, 10 s).
  const poll = pollMs(board?.connection)
  useEffect(() => {
    if (!active) return
    void refresh(); const timer = window.setInterval(() => void refresh(), poll)
    return () => window.clearInterval(timer)
  }, [active, refresh, poll])

  // The host may change the address without reloading the page (another notification clicked): pick up the new ?task=.
  useEffect(() => {
    const onNavigate = () => { const link = linkInAddress(); if (link) { deepLink.current = link; void refresh() } }
    window.addEventListener('popstate', onNavigate)
    return () => window.removeEventListener('popstate', onNavigate)
  }, [refresh])

  const run = async (success: string, call: () => Promise<unknown>) => {
    setBusy(true)
    try { await call(); toast(success) } catch (failure) { toast(friendlyError(t, failure), 'fail') } finally { setBusy(false); void refresh() }
  }

  const restoreFocus = () => { const origin = opener.current; opener.current = null; window.setTimeout(() => origin?.focus(), 0) }
  const closeDrawer = useCallback(() => { setDrawer(null); restoreFocus() }, [])
  const openTask = (ref: string, origin: HTMLElement | null) => { opener.current = origin; setOpenRef(ref); setTab('desk'); setDrawer('task') }
  const openConnect = (origin?: HTMLElement | null) => { opener.current = origin ?? (document.activeElement as HTMLElement | null); setConnectMounted(true); setDrawer('connect') }
  const openLaunch = (origin?: HTMLElement | null) => { opener.current = origin ?? (document.activeElement as HTMLElement | null); setTab('desk'); setDrawer('launch') }
  const openWizard = (which: 'capacity' | 'newAgent', origin?: HTMLElement | null) => {
    if (origin) opener.current = origin
    setWizards((count) => (count[which] ? count : { ...count, [which]: 1 })); setDrawer(which)
  }
  const finishWizard = (which: 'capacity' | 'newAgent') => { setWizards((count) => ({ ...count, [which]: count[which] + 1 })); closeDrawer() }
  const openDeploy = (flow: FlowId, origin: HTMLElement | null) => { deployOpener.current = origin; setDeploy(flow) }
  const closeDeploy = () => { const origin = deployOpener.current; deployOpener.current = null; setDeploy(null); window.setTimeout(() => origin?.focus(), 0) }
  /** "Sync now": the backend pulls from Multica right away, then the page re-reads the board. One at a time. */
  const syncing = useRef(false)
  const [syncBusy, setSyncBusy] = useState(false)
  const syncNow = async () => {
    if (syncing.current) return
    syncing.current = true; setSyncBusy(true)
    try { await api.post(`${API}/sync`, {}) } catch (failure) { toast(friendlyError(t, failure), 'fail') }
    finally { await refresh(); syncing.current = false; setSyncBusy(false) }
  }
  const sync = () => void syncNow()
  /** The backend's pull interval (local setting, never written to Multica). Shown at once; put back if the backend refuses. */
  const changeInterval = async (seconds: number) => {
    setBoard((current) => current && { ...current, connection: { ...current.connection, sync_interval_s: seconds } })
    try { await api.post(`${API}/settings`, { sync_interval_s: seconds }); toast(t.sync.saved(t.sync.choices[seconds] ?? `${seconds}`)) }
    catch (failure) { toast(friendlyError(t, failure), 'fail') }
    finally { void refresh() }
  }

  /** "Continue with feedback" on or off (local only). Shown at once; put back by the refresh if the backend refuses. */
  const changeFeedback = async (on: boolean) => {
    const value = on ? FEEDBACK_ON : 0
    setBoard((current) => current && { ...current, connection: { ...current.connection, feedback_rounds: value } })
    try { await api.post(`${API}/settings`, { feedback_rounds: value }); toast(on ? t.feedback.savedOn : t.feedback.savedOff) }
    catch (failure) { toast(friendlyError(t, failure), 'fail') }
    finally { void refresh() }
  }

  /** One place that decides what every button does; anything that changes something asks first. */
  const perform = (action: string, task: BoardTask | undefined, origin: HTMLElement | null, need?: NeedsYou) => {
    if (action === 'view' || action === 'view_result' || action === 'decide') { if (task) openTask(task.ref, origin); return }
    if (action === 'confirm_result' || action === 'cancel' || action === 'rerun' || action === 'dismiss' || action === 'abandon') { if (task) setConsent({ action, task, taskId: taskIdOf(task, need) }); return }
    if (action === 'add_feedback') { if (task) setFeedbackFor(task); return } // the dialog's "Send" is the user's yes
    if (action === 'wait') { toast(t.toasts.waiting); return }
    if (action === 'sync_now') { sync(); return }
    if (action === 'sign_in' || action === 'check_connection') { openConnect(origin); return }
    if (action === 'launch_again') {
      if (launchBlocked(board?.connection)) { toast(t.launchBlocked, 'warn'); return } // the launch form needs a live connection (U-6)
      setLaunchFrom(task ?? null); setLaunchAgent(task?.agent.id ?? null); openLaunch(origin); return
    }
  }

  /** 0.4.10: posted only from the feedback dialog's "Send", so user_confirmed is true exactly when the user sent it. The
   *  round the page showed goes along, so a page that is out of date never continues from an older round. */
  const sendFeedback = async (text: string, stageIds: string[]) => {
    const task = feedbackFor
    setFeedbackFor(null)
    if (!task) return
    await run(t.feedback.sent(task.agent.name || task.agent.id), () => api.post(`${API}/feedback`,
      { ref: task.ref, final_task_id: task.feedback?.final_task_id ?? undefined, text, user_confirmed: true, ...(stageIds.length ? { stage_ids: stageIds } : {}) }))
  }

  const agree = async () => {
    const asked = consent
    setConsent(null)
    if (!asked) return
    if (asked.action === 'disconnect') {
      // Only reached from the confirm dialog's "yes", so user_confirmed is true exactly when the user agreed.
      await run(t.toasts.disconnected, () => api.post(`${API}/connection/disconnect`, { user_confirmed: true }))
      return
    }
    const { task, taskId } = asked
    if (asked.action === 'confirm_result') {
      const finalTaskId = confirmTarget(task)
      if (!finalTaskId) { toast(t.friendly('unknown_resumption'), 'fail'); return }
      const bot = launchedBy(task)
      await run(bot?.via === 'bot' ? t.toasts.confirmedBot(bot.name) : t.toasts.confirmed, () => api.post(`${API}/resumptions/ack`, { correlation_id: task.correlation_id, final_task_id: finalTaskId, local_ref: `manual:${new Date().toISOString()}`, user_confirmed: true }))
      return
    }
    if (asked.action === 'dismiss' || asked.action === 'abandon') { // both are the same local mark (POST /api/dismiss)
      await run(asked.action === 'abandon' ? t.toasts.abandoned : t.toasts.dismissed, () => api.post(`${API}/dismiss`, { ref: task.ref, user_confirmed: true }))
      return
    }
    if (!taskId) { toast(t.genericError, 'fail'); return }
    await run(asked.action === 'cancel' ? t.toasts.cancelRequested : t.toasts.rerunStarted, () => api.post(`${API}/tasks/${encodeURIComponent(taskId)}/${asked.action}`, { user_confirmed: true }))
  }

  const open = board?.tasks.find((task) => task.ref === openRef) ?? null
  const connection = board?.connection
  const connected = connection?.status === 'connected'
  const consentWords = consent && consent.action !== 'disconnect' ? t.confirm[consent.action] : null

  return <div className="ms-app" lang={t.lang}><style>{styles}</style>
    <header className="ms-topbar">
      {/* nosemgrep: jsx-not-internationalized -- "Agent Farm" is the product name */}
      <div className="ms-brand"><span className="ms-brand__mark" aria-hidden="true" /><div><strong>Agent Farm</strong><small>{t.brandTagline}</small></div></div>
      <nav className="ms-tabs" aria-label={t.nav.label}>
        {(['desk', 'agents'] as const).map((item) => <button key={item} type="button" className="ms-tab" aria-current={tab === item ? 'page' : undefined} onClick={() => setTab(item)}>
          {t.nav[item]}{item === 'desk' && board && badgeCount(board.needs_you) > 0 && <span className="ms-count" aria-label={t.needs.title}>{badgeCount(board.needs_you)}</span>}
        </button>)}
      </nav>
      <div className="ms-topbar__end">
        {board && <ConnectionPill board={board} onOpen={() => openConnect()} />}
        {/* ① Hand-off leads only once there is an agent to hand to; until then it is a plain button. */}
        {connected && <button type="button" className={`ms-button ms-topbar__launch${board && setupState(board).next === 'launch' ? ' ms-button--primary' : ''}`} onClick={(event) => openLaunch(event.currentTarget)}>{t.launch.title}</button>}
      </div>
    </header>
    {board && connection?.status !== 'not_connected' && <SyncBar connection={board.connection} syncing={syncBusy} onSyncNow={sync} onInterval={(seconds) => void changeInterval(seconds)} onFeedback={(on) => void changeFeedback(on)} />}

    <div className="ms-body">
      <main className="ms-main">
        {backendProblem && <p className="ms-callout ms-callout--fail" role="alert">{backendProblem}</p>}
        {!board && !backendProblem && <p className="ms-muted ms-loading" role="status">…</p>}
        {/* "Waiting for you" stays first on the desk; the approvals guide comes after it, never above it. */}
        {board && tab === 'desk' && (connection?.status === 'not_connected' && board.tasks.length === 0
          ? <><OffState onConnect={() => openConnect()} /><PermissionGuide board={board} compact /></>
          : <>
            <NeedsYouSection board={board} busy={busy} onAction={(action, task, need, origin) => perform(action, task, origin, need)} />
            <PermissionGuide board={board} compact={connection?.status === 'not_connected'} />
            {board.tasks.length === 0 && connected
              ? <EmptyDesk board={board} onLaunch={() => openLaunch()} onAgents={() => setTab('agents')} onConnect={(origin) => openConnect(origin)} onPrepare={(origin) => openWizard('capacity', origin)} onNew={(origin) => openWizard('newAgent', origin)} />
              : <Columns board={board} openRef={drawer === 'task' ? openRef : null} moved={moved} busy={busy} onOpen={(task, origin) => openTask(task.ref, origin)} onAction={(action, task, origin) => perform(action, task, origin)} />}
          </>)}
        {board && tab === 'agents' && <AgentsView board={board} busy={busy} onNote={(text) => toast(text, 'warn')} onSync={sync} onConnect={() => openConnect()} onOpenTask={(ref, origin) => openTask(ref, origin)} onNew={(origin) => openWizard('newAgent', origin)} onPrepare={(origin) => openWizard('capacity', origin)}
          onLaunch={(agentId, origin) => { opener.current = origin; setLaunchAgent(agentId); setTab('desk'); setDrawer('launch') }} />}
      </main>

      {/* A failed or stalled task may sit in "Ended" or "Running", but the eyebrow says what it is: yours to decide. */}
      {board && drawer === 'task' && open && <Drawer labelId="ms-detail-title" eyebrow={open.decision_pending ? t.decideEyebrow(t.statusWords(open.status_code).label) : t.stage[open.stage] ?? ''} title={open.title} expandable onClose={closeDrawer}>
        <TaskDetail task={open} runtime={runtimeOf(board, open)} runtimes={board.runtimes} agentLine={agentName(board, open.agent)} chatUrl={board.agents.find((item) => item.id === open.agent.id)?.chat_url} busy={busy} launchBlocked={launchBlocked(board.connection)} onAction={(action) => perform(action, open, null)}
          flowMark={open.flow ? flowMarks(board.tasks).get(open.flow.id) : undefined} onOpenStep={(ref) => setOpenRef(ref)}
          flowTasks={board.tasks} runtimeFor={(step) => runtimeOf(board, step)} webUrlHint={board.connection.web_url_hint} onFixWebUrl={() => openConnect()} />
      </Drawer>}
      {board && wizards.capacity > 0 && <Drawer labelId="ms-capacity-title" title={t.flowA.title} hidden={drawer !== 'capacity'} onClose={closeDrawer}>
        <CapacityWizard key={wizards.capacity} board={board} busy={busy} deployDone={deployDone} onSync={sync} onConnect={() => openConnect()} onDone={() => finishWizard('capacity')}
          onDeploy={(flow, origin) => openDeploy(flow, origin)}
          onBuild={(runtimeId) => { setAgentPreset({ runtimeId, at: Date.now() }); openWizard('newAgent') }} />
      </Drawer>}
      {board && wizards.newAgent > 0 && <Drawer labelId="ms-agent-title" title={t.flowB.title} hidden={drawer !== 'newAgent'} onClose={closeDrawer}>
        <AgentWizard key={wizards.newAgent} board={board} busy={busy} preset={agentPreset} onSync={sync} onConnect={() => openConnect()} onDone={() => finishWizard('newAgent')}
          onPrepare={() => openWizard('capacity')}
          onTry={(agentId, origin) => { opener.current = origin; setLaunchAgent(agentId); setTab('desk'); setDrawer('launch') }} />
      </Drawer>}
      {board && drawer === 'launch' && connected && <Drawer labelId="ms-launch-title" title={t.launch.title} onClose={() => { setLaunchAgent(null); setLaunchFrom(null); closeDrawer() }}>
        <LaunchForm board={board} initialAgentId={launchAgent} from={launchFrom} onSetup={() => { setLaunchAgent(null); setLaunchFrom(null); setDrawer(null); setTab('agents'); opener.current = null; window.setTimeout(() => document.getElementById('ms-agents-title')?.focus(), 0) }} onDone={(text, ref) => {
          toast(text); setLaunchAgent(null); setLaunchFrom(null); setDrawer(null)
          // The backend returns the new task's ref: open its card as soon as it is on the board (same path as ?task=).
          if (ref) deepLink.current = { key: ref, reads: 0, quiet: true }; else restoreFocus()
          void refresh()
        }} />
      </Drawer>}
      {board && connectMounted && <Drawer labelId="ms-connect-title" title={connection?.status === 'not_connected' ? t.connect.title : t.connect.editTitle} hidden={drawer !== 'connect'} onClose={closeDrawer}>
        <ConnectPanel board={board} active={drawer === 'connect'} busy={busy} prefill={prefill} onDeploy={(flow, origin) => openDeploy(flow, origin)}
          onDone={(name) => { toast(t.toasts.connected(name)); setDrawer(null); restoreFocus(); void refresh() }}
          onDisconnect={() => setConsent({ action: 'disconnect' })}
          onWebUrlSaved={(url) => { toast(t.toasts.webUrlSaved(url)); void refresh() }} />
      </Drawer>}
    </div>

    {board && deploy && <DeployWizard key={deploy} flow={deploy} seed={{ multicaUrl: board.connection.multica_url, workspaceId: board.connection.workspace_id }}
      onClose={closeDeploy} onSwitch={(flow) => setDeploy(flow)}
      onFinish={(result) => {
        deployOpener.current = null; setDeploy(null)
        if ('device' in result) { setTab('agents'); setDeployDone(Date.now()); openWizard('capacity') }
        else { setPrefill({ ...result, at: Date.now() }); openConnect(null) }
      }} />}
    {consent && (consentWords && consent.action !== 'disconnect'
      ? <ConfirmDialog title={consentWords.title(consent.task.title)} body={consentBody(t, consent)} yes={consentWords.yes} danger={consent.action === 'cancel'} onYes={() => void agree()} onNo={() => setConsent(null)} />
      : <ConfirmDialog title={t.connect.dangerTitle} body={t.connect.disconnectConfirm} yes={t.connect.dangerTitle} danger onYes={() => void agree()} onNo={() => setConsent(null)} />)}
    {feedbackFor && <FeedbackDialog task={feedbackFor} agentcore={board?.agents.find((item) => item.id === feedbackFor.agent.id)?.runtime?.kind === 'agentcore'} onSend={(text, stageIds) => void sendFeedback(text, stageIds)} onNo={() => setFeedbackFor(null)} />}
    <div className="ms-toasts" aria-live="polite" aria-atomic="false">{toasts.map((item) => <div key={item.id} className="ms-toast" data-tone={item.tone} role="status"><span className="ms-dot" aria-hidden="true" />{item.text}</div>)}</div>
  </div>
}
