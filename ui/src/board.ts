// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// Read model returned by GET /api/board (example: backend/tests/fixtures/board.example.json). The backend derives every status; this file
// only types it and turns it into view decisions. Every visible word comes from copy.ts.
import type { AttachedFile } from './attachments'
import type { Text } from './copy'

export type StatusCode = 'handing_off' | 'queued' | 'running' | 'retrying' | 'stalled' | 'needs_confirm' | 'resumed' | 'failed' | 'cancelled' | 'abandoned' | 'unreachable'
export type Stage = 'handing_off' | 'running' | 'needs_confirm' | 'resumed' | 'ended' | 'unknown'
export type Tone = 'run' | 'ok' | 'fail' | 'warn' | 'idle' | 'off'

/** Board columns in flow order. `unknown` (Multica unreachable) only shows when a task is in it. */
export const STAGES: readonly Stage[] = ['handing_off', 'running', 'needs_confirm', 'resumed', 'ended', 'unknown']

export interface Connection {
  /** "Continue with feedback", a local setting: 0 = off, any other number = on (feedbackOn). It once was a number of
   *  rounds; a backend from then still limits by it, so on is saved as FEEDBACK_ON, the most it takes. */
  feedback_rounds?: number
  status: 'connected' | 'not_connected' | 'not_available'
  reason: string | null
  truth: 'live' | 'local_record' | 'unavailable'
  workspace_id: string | null
  /** The workspace's URL slug, from the backend's cache (0.4.4); the UUID stays in the drawer. */
  workspace_slug?: string | null
  me_name: string | null
  /** Whether the app has recorded your Multica user id (0.4.1). False: agents[].mine is "unknown"; the next sync fills it in. */
  me_known?: boolean
  multica_url: string | null
  /** 0.4.7: the Multica web address the user saved; null = not set, links then open multica_url. web_url_hint: it looks
   *  wrong, no separate web address and a loopback API (a port-forward), where the web page usually sits on another port. */
  web_url?: string | null
  web_url_hint?: boolean
  last_sync_at: string | null
  storage?: string | null
  /** How often the backend pulls from Multica (local setting, design section 6 "sync"), the choices it allows, and when it pulls next. */
  sync_interval_s?: number | null
  allowed_sync_intervals_s?: number[] | null
  next_sync_at?: string | null
}
/** What the page saves as feedback_rounds for "on". */
export const FEEDBACK_ON = 10
/** Whether "continue with feedback" is on; null when the backend doesn't say (before 0.5.0): the setting is not shown. */
export const feedbackOn = (connection: Pick<Connection, 'feedback_rounds'>): boolean | null =>
  typeof connection.feedback_rounds === 'number' ? connection.feedback_rounds !== 0 : null
export interface AgentRef { id: string; name: string | null; owner?: string | null; shared?: boolean; mine?: boolean }
export interface Artifact { kind: string; value: string; checked?: boolean; label?: string }
/** A file the agent handed back (0.4.1, CHANGES_0.4.1.md §7). `name` is the agent's own and is shown as text only. */
export interface ResultFile {
  name: string; size: number | null; sha256: string | null; local_path: string | null; attachment_id: string | null
  status: 'downloaded' | 'rejected' | 'pending' | string; reason_code: string | null; href: string | null
}
export interface Result {
  summary: string | null; summary_source: string | null; truncated: boolean
  artifacts: Artifact[]
  files?: ResultFile[]
  failure: { reason_code: string | null; raw: string | null } | null
  reason: string | null
  raw_ref: { issue_id: string | null; issue_identifier: string | null; task_id: string | null; comment_id: string | null; channel: string | null }
}
export interface TimelineNode { node: string; state: string; at: string | null; note: string | null }
/** A button as the backend orders it (0.4.3): the page renders it, it never decides which one leads. */
export interface Button { action: string; primary: boolean }
export interface NeedsYou {
  task_ref: string | null; task_id: string | null; title: string | null; kind: string; reason_code: string | null; primary_action: string; secondary_actions: string[]
  buttons: Button[]
  /** confirm_result only: the result a confirm acks (never one a rerun superseded). */
  final_task_id?: string | null
}
export interface Resumption { final_task_id: string; outcome: string; confirmed: boolean; local_ref: string | null; superseded?: boolean }
/** 0.4.4 (K-6): only what the task's top level does not already carry. */
export interface StatusDetail { reason_code: string | null; task_status: string | null; failure_reason: string | null; runtime_status: string | null
  /** 0.4.7, only while reason_code is collaborating: the other agent the step waits on */
  collaborator?: { agent_id: string | null; name: string | null; task_id: string | null } }
/** 0.4.4 (U-3): a Bot's task you confirmed on this page. `pending` until that Bot, woken by the app, claims it and continues its step once. */
export interface BotPickup { state: 'pending' | 'done'; final_task_id: string; bot_slug: string; bot_ref: string | null }
/** There is no limit on the rounds: the backend's rounds_max is for older pages and is not read here; `available` decides. */
export interface FeedbackView {
  rounds_used: number; available: boolean; final_task_id: string | null; reason: string | null
  task_count: number; many_tasks: boolean
  /** The rounds your feedback continued from: their results are retired. Missing from older backends. */
  retired_task_ids?: string[]
  /** 0.5.1: the round the card is about when feedback started it (2, 3, …); null for round 1. Missing from older backends. */
  current_round?: number | null
}
/** The number of the round the next feedback starts, as its card will show it: round 1 is the hand-off itself. */
export const nextRound = (feedback: Pick<FeedbackView, 'rounds_used'>): number => feedback.rounds_used + 2
/** Whether this round's result was replaced by the user's feedback (0.4.10). */
export const retiredByFeedback = (task: BoardTask, taskId: string | null | undefined): boolean =>
  Boolean(taskId && task.feedback?.retired_task_ids?.includes(taskId))
/** 0.5.4: the run of the round the card is about when your feedback started it (the newest of the assigned agent's runs
 *  with that round, a rerun included), whose words GET /api/tasks/<id>/feedback reads; null for a task no feedback of
 *  yours continued, or while that round's run has not started (or Multica is not readable), so nothing is requested. */
export function feedbackRoundTaskId(task: BoardTask): string | null {
  const round = task.feedback?.current_round
  if (!round) return null
  return task.attempts?.filter((attempt) => attempt.feedback_round === round && attempt.role !== 'collaborator' && attempt.task_id).at(-1)?.task_id ?? null
}
/** The longest feedback the backend takes (multica_client.FEEDBACK_MAX_CHARS). */
export const FEEDBACK_MAX_CHARS = 4000
/** Why the user's words cannot be sent, the same rules as the backend (multica_client.feedback_text_problem), so the page
 *  says it before anything is posted; the backend still checks. */
export function feedbackTextProblem(text: string): string | null {
  if (!text.trim()) return 'feedback_empty'
  if (text.length > FEEDBACK_MAX_CHARS) return 'feedback_too_long'
  if (/mention:\/\/|(?:^|[\s([])@[A-Za-z0-9_][\w.-]*/m.test(text)) return 'mention_not_allowed'
  if (text.trimStart().toLowerCase().startsWith('/note')) return 'feedback_note_prefix'
  return null
}

export interface BoardTask {
  ref: string; correlation_id: string; title: string; local_step_id: string; link?: string; description?: string
  agent: AgentRef; status_code: StatusCode; stage: Stage; terminal: boolean
  attempt: number | null; max_attempts: number | null; started_at: string | null; updated_at: string | null; elapsed_s: number | null
  status_detail: StatusDetail; result: Result; needs_user: NeedsYou[]; timeline: TimelineNode[]; actions: string[]
  /** 0.4.3 (PX-2): derived by the backend for every surface: the details' buttons, the card's one button, "your call", the one failure code. */
  buttons: Button[]; card_action: Button; decision_pending: boolean; failure_code: string | null
  multica: { issue_id: string | null; identifier: string | null; available: boolean; issue_url?: string | null }
  resumptions: Resumption[]
  /** 0.4.2: rerun_after_delivery when an attempt already completed: new work should be a new task, not a rerun. */
  rerun_warnings?: string[]
  /** 0.5.1: why a rerun is refused right now (rerun_while_collaborating: another agent on the issue still runs); the
   *  button shows greyed with the reason. null / absent: rerun is allowed. */
  rerun_blocked?: string | null
  /** The user chose 「不再处理」 for this failed task: it left needs_you and stays in the ended column. */
  dismissed?: boolean
  /** Every attempt, oldest first, with the cached message summaries (section 7.3 "messages per attempt"). */
  attempts?: Attempt[]
  /** live: built from Multica's current runs; local_record: Multica is not readable now, so only this app's own record
   *  (no runs, no attempts). Missing from older backends. */
  truth?: 'live' | 'local_record'
  /** Who handed it off (design section 16): the App page, a Bot (via MCP), or not known. Missing = unknown. */
  launched_by?: { via: string; bot_slug?: string | null; bot_name?: string | null } | null
  bot_pickup?: BotPickup | null
  /** 0.4.10 「提意见继续」: rounds used and allowed, whether feedback can be sent now (reason when not), the round it continues
   *  from, and the warning past 20 runs on the issue. Missing from older backends. */
  feedback?: FeedbackView | null
  /** 0.4.6: the flow this task is one step of (a Bot handed it off with parent_ref, or named it with flow_title); null or
   *  missing for a standalone task and from older backends. */
  flow?: Flow | null
  /** Attachments phase 1: the files you sent with the hand-off and with your feedback. Missing from older backends. */
  attached_files?: AttachedFile[]
}
/** One step of a flow as the backend lists it, in hand-off order. status_code is null for a step the desk no longer keeps. */
export interface FlowStep { ref: string; step: number; title: string; parent_ref: string | null; status_code: StatusCode | null; stage: Stage | null; needs_user: boolean }
/** A flow: the app's own local record of hand-off order, never a Multica link. total_known = steps handed off so far. */
export interface Flow { id: string; title: string | null; step: number | null; total_known: number; parent_ref: string | null; needs_user: boolean; steps: FlowStep[] }
export interface RuntimeProvider { provider: string; runtime_id?: string; status?: string | null; launch_header?: string | null }
export interface RuntimeModel { provider?: string | null; model_id?: string | null; auth?: string | null; last_invoke_ok?: boolean | null; checked_at?: string | null; last_failure_reason?: string | null }
export interface RuntimeRef {
  id: string; name: string | null; kind: string; status: string | null; last_seen_at?: string | null; new_agent_url?: string | null
  device_name?: string | null; providers?: RuntimeProvider[]; model?: RuntimeModel | null
}
export interface AttemptMessage { seq: number; type: string; summary: string; created_at: string | null }
export interface Attempt {
  task_id: string; attempt: number; status: string; failure_reason: string | null; started_at: string | null; completed_at: string | null
  superseded_by: string | null; runtime_status: string | null; messages: AttemptMessage[]
  /** 0.4.2: the runtime this attempt ran on (a rerun may use another one). Missing from older backends. */
  runtime_id?: string | null
  /** 0.4.7: whose run it is and how it started; attempt then counts within that agent. Missing from older backends
   *  (every attempt is then the assigned agent's). A collaborator's words and files never become the result. */
  agent_id?: string | null; agent_name?: string | null; role?: 'assignee' | 'collaborator'; trigger?: Trigger | null
  /** 0.5.1: the round number the backend gives a run the user's feedback started (a rerun keeps it); null otherwise. */
  feedback_round?: number | null
}
/** How a run was started (backend bridge.trigger_of): mention = by a comment (by_name its author), reassign, wakeup
 *  (the platform, e.g. after a sub-issue closed), rerun, assign (the hand-off itself), other (an agent the app cannot place). */
export interface Trigger { kind: string; by_agent_id: string | null; by_name: string | null }
export interface BoardAgent extends AgentRef { runtime: RuntimeRef; recent_task_ref?: string | null; chat_url?: string | null; settings_url?: string | null; model?: string | null }
/** A Bot in this Kiro Crew (GET /api/members, only the ones the user ticked); its chat opens in Crew, not in Multica. */
export interface CrewAgent { id: string; name: string; status?: string | null; open_chat_ref?: { kind: string; slot_key: string } | null }
export interface IntegrationItem { status: string; at: string | null; permission: string }
/** last_error (0.4.4, F-3): the newest internal error of the bell / wake-up / Dashboard path; null once a pass ran cleanly. */
export interface Integrations { approve_at?: string | null; items?: Record<string, IntegrationItem> | null; last_error?: { at: string | null; step: string | null; error: string } | null }
export interface AwsLayer {
  available: boolean; reason: string | null; region?: string | null; bedrock_access?: string | boolean | null
  stacks?: unknown[] | null; alternatives?: Array<{ kind: string; command?: string }>
}
export interface Board {
  connection: Connection
  counts: { by_status: Partial<Record<StatusCode, number>>; by_stage: Partial<Record<Stage, number>>; needs_you: number; open: number; agents_total: number | null; agents_online: number | null }
  needs_you: NeedsYou[]
  tasks: BoardTask[]
  agents: BoardAgent[]
  runtimes: RuntimeRef[]
  links: { app?: string; multica_agents?: string | null; new_agent?: string | null; new_agent_reason?: string | null }
  capacity?: Record<string, { online: number; total: number }> | null
  aws_layer?: AwsLayer | null
  integrations?: Integrations | null
  crew_agents?: CrewAgent[] | null
  /** Device-name prefix per runtime kind (0.4.4: from the backend, the same table it reads kinds with). */
  device_prefixes?: Record<string, string> | null
  observed_at: string
}

/** Shape check at the trust boundary: anything else is shown as "backend sent data the page can't read". */
export function isBoard(value: unknown): value is Board {
  const root = value as Board | null
  return Boolean(root && typeof root === 'object' && root.connection && typeof root.connection.status === 'string'
    && Array.isArray(root.tasks) && Array.isArray(root.needs_you) && root.counts && typeof root.counts === 'object')
}

export const TONE: Record<StatusCode, Tone> = {
  handing_off: 'run', queued: 'run', running: 'run', retrying: 'warn', stalled: 'warn',
  needs_confirm: 'warn', resumed: 'ok', failed: 'fail', cancelled: 'idle', abandoned: 'idle', unreachable: 'off',
}

/** 0.4.6: how many flow marks the desk tells apart (styles.css has one accent per index). */
export const FLOW_MARKS = 6
/** Each flow on the desk gets a mark index, in the order its first card appears, so its cards share one accent across
 *  columns. Standalone tasks get none. Two flows share a mark only past FLOW_MARKS flows; the flow name still tells them apart. */
export function flowMarks(tasks: readonly BoardTask[]): Map<string, number> {
  const marks = new Map<string, number>()
  for (const task of tasks) if (task.flow && !marks.has(task.flow.id)) marks.set(task.flow.id, marks.size % FLOW_MARKS)
  return marks
}
/** The flow's name: its flow_title, else its first step's task title. */
export const flowName = (flow: Flow): string => flow.title || flow.steps[0]?.title || ''

/** Tasks per column; empty `unknown` is dropped so the board keeps its five stages. */
export function columns(tasks: readonly BoardTask[]): Array<{ stage: Stage; tasks: BoardTask[] }> {
  return STAGES.map((stage) => ({ stage, tasks: tasks.filter((task) => (STAGES.includes(task.stage) ? task.stage : 'unknown') === stage) }))
    .filter((column) => column.stage !== 'unknown' || column.tasks.length > 0)
}

/** The desk's one-line summary, from the backend's per-column counts (counts.by_stage), so it never disagrees with
 *  the columns (when Multica can't be reached, tasks move to "not visible" and the running count drops with them). */
export function deskCounts(counts: Board['counts']): { handing: number; running: number; unknown: number } {
  const count = (stage: Stage) => counts.by_stage?.[stage] ?? 0
  return { handing: count('handing_off'), running: count('running'), unknown: count('unknown') }
}

/** The result a confirm acks: the one the backend's confirm_result item names (0.4.3: never one a rerun superseded). */
export const confirmTarget = (task: BoardTask): string | null => task.needs_user.find((need) => need.kind === 'confirm_result')?.final_task_id ?? null

/** The task id cancel and rerun act on. */
export const taskIdOf = (task: BoardTask | undefined, need?: NeedsYou): string | null => need?.task_id ?? task?.result.raw_ref.task_id ?? null

export const firstCommit = (task: BoardTask | undefined): string | null => task?.result.artifacts.find((item) => item.kind === 'commit')?.value ?? null

/** Actions that change something and so need an explicit yes first. */
export const NEEDS_CONSENT = new Set(['confirm_result', 'cancel', 'rerun', 'dismiss', 'abandon', 'add_feedback'])

/** The "handed off by" mark for the details: the App page, or a Bot by name. Unknown or missing shows nothing. */
export function launchedBy(task: BoardTask): { via: 'app' } | { via: 'bot'; name: string } | null {
  const origin = task.launched_by
  if (origin?.via === 'app') return { via: 'app' }
  if (origin?.via === 'bot') { const name = origin.bot_name || origin.bot_slug; return name ? { via: 'bot', name } : null }
  return null
}

/** A failed task the user chose to let go (POST /api/dismiss). */
export const isDismissed = (task: BoardTask): boolean => task.status_code === 'failed' && task.dismissed === true

/** Buttons for one "waiting for you" row, in the backend's order. Rendering only: confirming is never one click from the
 *  list, so the list's confirm button opens the result first (the details carry the real confirm). */
export const needsButtons = (need: NeedsYou): Button[] =>
  need.buttons.map((button) => (button.action === 'confirm_result' ? { ...button, action: 'view_result' } : button))

/** Files on a result that didn't make it: rejected by the checks, or still downloading. */
export function fileProblems(task: BoardTask): { rejected: number; pending: number } {
  const files = Array.isArray(task.result.files) ? task.result.files : []
  return { rejected: files.filter((file) => file.status !== 'downloaded' && file.status !== 'pending').length, pending: files.filter((file) => file.status === 'pending').length }
}

/** The local step's own name, or null for the ids the app writes itself: `bot:<slug>` for a Bot, `page` for the app page. */
export function localStepName(task: BoardTask): string | null {
  const step = task.local_step_id
  if (!step || step.startsWith('bot:')) return null
  return step === 'page' && task.launched_by?.via === 'app' ? null : step
}

/** Only http(s) URLs become links; anything else from the backend stays text. */
/** 0.5.1: what the "your feedback" node shows from GET /api/tasks/<id>/feedback: the words (React renders them as text,
 *  never as markup), or null when Multica is unreachable, the request failed or the comment is gone: then the page says
 *  "see it in the Multica issue comments" with the issue link. */
export function feedbackWordsOf(response: unknown): { text: string; truncated: boolean } | null {
  if (!response || typeof response !== 'object') return null
  const { text, truncated } = response as { text?: unknown; truncated?: unknown }
  return typeof text === 'string' && text.trim() ? { text, truncated: truncated === true } : null
}

/** 0.5.1: the reason code a button is greyed for, or null: only rerun, while the backend says it is refused (rerun_blocked). */
export function actionBlocked(task: BoardTask, action: string): string | null {
  return action === 'rerun' ? task.rerun_blocked ?? null : null
}

export function safeUrl(value: string | null | undefined): string | null {
  if (!value) return null
  try { const url = new URL(value); return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null } catch { return null }
}

/** 0.4.7: an API address on this computer (a port-forward to a self-hosted Multica). The connect form then opens the
 *  "Multica web address" field, because the web page is usually on another port. */
export function isLoopbackUrl(value: string | null | undefined): boolean {
  try {
    const host = new URL((value ?? '').trim()).hostname.replace(/^\[|\]$/g, '')
    return host === 'localhost' || host === '::1' || /^127(\.\d{1,3}){3}$/.test(host)
  } catch { return false }
}

/** 0.5.4 (LIVE-52): "can't reach Multica" whose address is on this computer is almost always a port forward that stopped,
 *  so the page says to check it instead of "check that the address is reachable". */
export const portForwardHint = (reasonCode: string | null | undefined, connection: Pick<Connection, 'multica_url'>): boolean =>
  reasonCode === 'multica_rest_unreachable' && isLoopbackUrl(connection.multica_url)

/** 0.5.4: the lane chart says why its runs are missing when the card is the local record only (Multica unreachable, not
 *  connected yet, or a stale sync: the backend then leaves Multica's runs out, fail closed), so nodes do not just vanish. */
export const runsHidden = (task: Pick<BoardTask, 'truth'>): boolean => task.truth === 'local_record'

/** 0.4.7 (PR26 recheck S-1): the reconnect form's web address when the saved one changes (say, changed on the current
 *  connection card while the drawer stays mounted). The field follows the saved value unless the user typed something
 *  else into it, so a later reconnect never sends a stale web address over the one just saved. */
export function formWebUrl(field: string, wasSaved: string | null | undefined, nowSaved: string | null | undefined): string {
  return field === (wasSaved ?? '') ? (nowSaved ?? '') : field
}

const originOf = (value: string): string => { try { return new URL(value.trim()).origin } catch { return value.trim().replace(/\/+$/, '') } }

/** 0.4.8 (live finding): browser sign-in on a loopback server address (a port-forward) needs the web address, or the
 *  login page would open on the server's port (a 404). Same rule as the backend (web_url_required); a public https
 *  one-origin deployment keeps the fallback on the server address. */
export function loginNeedsWebUrl(serverUrl: string, webUrl: string): boolean {
  return isLoopbackUrl(serverUrl) && (!webUrl.trim() || originOf(webUrl) === originOf(serverUrl))
}

/** 0.4.8: "Opens: <origin>" on the waiting card, so the user can see which port the sign-in page is on. */
export const loginOrigin = (loginUrl: string | null | undefined): string | null => {
  try { return loginUrl ? new URL(loginUrl).origin : null } catch { return null }
}

export interface ConnectFields { url: string; workspace: string; pat: string; storage: 'file' | 'memory'; webUrl: string; locale: string }
/** 0.4.7: the request each way of connecting sends. Both carry the web address (a live finding: the paste form dropped it). */
export function connectRequest(mode: 'browser' | 'paste', fields: ConnectFields): { path: string; body: Record<string, string> } {
  if (mode === 'browser') return { path: '/login/start', body: { multica_url: fields.url, app_url: fields.webUrl, workspace_id: fields.workspace, storage: fields.storage, locale: fields.locale } }
  return { path: '/connection', body: { multica_url: fields.url, workspace_id: fields.workspace, pat: fields.pat, storage: fields.storage, web_url: fields.webUrl } }
}

/** What to call the workspace in the top bar: its slug, as the backend sends it (0.4.4). Never the raw UUID: null when unknown. */
export const workspaceLabel = (board: Pick<Board, 'connection'>): string | null => board.connection.workspace_slug?.trim() || null

// --- files the agent handed back (0.4.1) -----------------------------------------------------------------------

/** Where the backend serves a downloaded file. Anything else in `href` is not followed. */
export const ARTIFACTS_PREFIX = '/apps/agent-space-multica/api/artifacts/'

/** The file's download path, only for a downloaded file whose href is the app's own artifacts route. */
export function artifactHref(file: ResultFile): string | null {
  const href = file.status === 'downloaded' ? file.href : null
  if (!href || !href.startsWith(ARTIFACTS_PREFIX)) return null
  const rest = href.slice(ARTIFACTS_PREFIX.length)
  return rest && !rest.split("/").some((part) => part === "" || part === "." || part === "..") && !/[\\?#]|%2f|%5c|%2e%2e/i.test(rest) ? href : null
}

/** Preview only a short allowlist, by extension, with the MIME the page sets itself (the server always sends
 *  application/octet-stream). HTML and SVG are never shown inline; pptx, pdf and the rest are download-only. */
const PREVIEW: Record<string, { kind: 'image' | 'text'; mime: string }> = {
  png: { kind: 'image', mime: 'image/png' }, jpg: { kind: 'image', mime: 'image/jpeg' }, jpeg: { kind: 'image', mime: 'image/jpeg' },
  gif: { kind: 'image', mime: 'image/gif' },
  txt: { kind: 'text', mime: 'text/plain' }, md: { kind: 'text', mime: 'text/plain' }, csv: { kind: 'text', mime: 'text/plain' },
  json: { kind: 'text', mime: 'text/plain' },
}
export function previewOf(name: string): { kind: 'image' | 'text'; mime: string } | null {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase()
  return ext && Object.prototype.hasOwnProperty.call(PREVIEW, ext) ? PREVIEW[ext] : null
}

/** Bytes in words: 812 B, 7.8 KB, 2.4 MB. */
export function fileSize(bytes: number | null | undefined): string | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return null
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export type AgentGroupKey = 'mine' | 'shared' | 'unsorted'
/** Agents by owner, exactly as the backend says (`mine` true / false); `mine: null` means the backend can't tell
 *  (no owner, or your account wasn't recorded at connect), so those go to their own group, never to "shared".
 *  Within a group: online first, the rest (offline or status unknown) after, each in the backend's order. */
export function agentGroups(agents: readonly BoardAgent[]): Array<{ key: AgentGroupKey; online: BoardAgent[]; offline: BoardAgent[] }> {
  const keyOf = (agent: BoardAgent): AgentGroupKey => (agent.mine === true ? 'mine' : agent.mine === false ? 'shared' : 'unsorted')
  return (['mine', 'shared', 'unsorted'] as const).map((key) => {
    const members = agents.filter((agent) => keyOf(agent) === key)
    return { key, online: members.filter((agent) => agent.runtime?.status === 'online'), offline: members.filter((agent) => agent.runtime?.status !== 'online') }
  }).filter((group) => group.key !== 'unsorted' || group.online.length + group.offline.length > 0)
}

/** Who picked the result up, in words: the app writes `manual:<time>` when you confirm on the page; any other
 *  local_ref was recorded by the Bot that continued (a commit, message id or file). 0.4.4 (U-3): a Bot's task you
 *  confirmed here says whether that Bot has continued yet (bot_pickup), with the Bot's own ref once it has. */
export function resumedBy(note: string | null | undefined, pickup?: BotPickup | null): { via: 'manual' | 'bot' | 'botPending' | 'botDone'; ref: string | null } | null {
  if (!note) return null
  if (!note.startsWith('manual:')) return { via: 'bot', ref: note }
  if (pickup) return pickup.state === 'done' ? { via: 'botDone', ref: pickup.bot_ref } : { via: 'botPending', ref: null }
  return { via: 'manual', ref: null }
}

/** ① What a first hand-off still needs, in dependency order: connected → an online runtime → an agent that can take
 *  work now (its runtime is online). `next` is the first one missing ('launch' once all are there); only that step's
 *  button is the primary one. Agents whose runtimes are all offline don't count: with no runtime online `next` stays
 *  'runtime'; with one online it is 'agent' (create one on it). */
export type SetupStep = 'connect' | 'runtime' | 'agent' | 'launch'
export function setupState(board: Pick<Board, 'connection' | 'runtimes' | 'agents'>): { done: Record<'connect' | 'runtime' | 'agent', boolean>; next: SetupStep; onlineRuntimes: number; onlineAgents: number } {
  const onlineRuntimes = board.runtimes.filter((item) => item.status === 'online').length
  const onlineAgents = board.agents.filter((agent) => agent.runtime?.status === 'online').length
  const done = { connect: board.connection.status === 'connected', runtime: onlineRuntimes > 0, agent: onlineAgents > 0 }
  const next: SetupStep = !done.connect ? 'connect' : !done.runtime ? 'runtime' : !done.agent ? 'agent' : 'launch'
  return { done, next, onlineRuntimes, onlineAgents }
}

/** The line under each checklist step, from the same counts as setupState, so a step never says "N you can hand work
 *  to" while those agents' runtimes are offline (PR12_REVIEW 应修-2). */
export function setupDetails(t: Pick<Text, 'setup' | 'pill'>, board: Pick<Board, 'connection' | 'runtimes' | 'agents'>): Record<'connect' | 'runtime' | 'agent', string> {
  const { done, onlineRuntimes, onlineAgents } = setupState(board)
  const agents = board.agents.length
  return {
    connect: done.connect ? workspaceLabel(board) || t.setup.connectDone : board.connection.status === 'not_available' ? t.pill.unreachable : t.setup.connectTodo,
    runtime: done.runtime ? t.setup.runtimeDone(onlineRuntimes) : board.runtimes.length ? t.setup.runtimeOffline(board.runtimes.length) : t.setup.runtimeTodo,
    agent: done.agent ? t.setup.agentDone(onlineAgents) : agents ? t.setup.agentsOffline(agents) : t.setup.agentTodo,
  }
}

export type WizardPath = 'runner' | 'device' | 'agentcore'
/** Which runtime kind each "where it runs" choice needs (design section 14.1: the app owns capacity). */
export const PATH_KIND: Record<WizardPath, string> = { runner: 'ec2_runner', device: 'personal_device', agentcore: 'agentcore' }

/** Flow A, "prepare a runtime" (design section 15.2). A computer runs one command itself.
 *  ⑧ The design's AWS steps (check, settings, model, preview / confirm / progress) aren't built, and their forms
 *  kept nothing, so a cloud runner or AgentCore goes straight to "how to set it up now" (who does it, the repo's
 *  script, the device-name prefix), then waits for discovery. shortcut: put the AWS steps back when the app can
 *  create a stack. */
export type CapacityStep = 'a1' | 'a3b' | 'now' | 'device' | 'a7' | 'a8'
export const capacitySteps = (path: WizardPath | null): CapacityStep[] =>
  path === 'device' ? ['a1', 'a3b', 'device', 'a7', 'a8'] : ['a1', 'now', 'a7', 'a8']

/* Design section 17.2: which model a runtime's agents call, how, and whether the last call worked. From runtimes[].model;
 * 0.4.0 never calls AWS, so anything not reported reads as "not checked". */
export type InvokeState = 'ok' | 'fail' | 'unchecked'
export function modelSummary(runtime: RuntimeRef): { model: string | null; isDefault: boolean; auth: string; invoke: InvokeState; failure: string | null; at: string | null } {
  const model = runtime.model
  const id = model?.model_id ?? null
  const invoke: InvokeState = model?.last_invoke_ok === true ? 'ok' : model?.last_invoke_ok === false ? 'fail' : 'unchecked'
  return { model: id === 'default' ? null : id, isDefault: id === 'default', auth: model?.auth || 'unknown', invoke, failure: invoke === 'fail' ? model?.last_failure_reason ?? null : null, at: invoke === 'unchecked' ? null : model?.checked_at ?? null }
}
/** The recommended way to call the model, per kind of runtime (section 17.2). Only these are offered in A3b. */
export const AUTH_CHOICES: Record<string, string[]> = { ec2_runner: ['iam', 'key'], agentcore: ['agentcore'], personal_device: ['local'] }

/** Whether this host can open a Bot's existing chat from an app (feature-detected, never assumed): no openChat, no button.
 *  A launcher that only creates chats under the app's own key prefix doesn't count: it can never open a Bot's member thread. */
export function canLaunchChat<T extends { openChat?: unknown }>(launcher: T | null | undefined): launcher is T {
  return Boolean(launcher && typeof launcher.openChat === 'function')
}

/** A Crew Bot's chat: opened with the host's chat launcher when it has one, else the user is told where to find it. */
export function crewChatSlot(agent: CrewAgent): string | null {
  const ref = agent.open_chat_ref
  return ref && ref.kind === 'member_thread' && /^member-[a-z0-9][a-z0-9-]*$/.test(ref.slot_key) ? ref.slot_key : null
}
/** Flow B, "new agent" (design section 15.3). */
export const AGENT_STEPS = ['b1', 'b2', 'b3', 'b4', 'b5'] as const
export type AgentStep = (typeof AGENT_STEPS)[number]
/** Steps where something only happens after you act: submitting in Multica (B3, B5). */
export const NEEDS_YOU_STEPS: ReadonlySet<string> = new Set(['b3', 'b5'])

/** An API key is never typed into the app: only the ARN of the secret the user stored in Secrets Manager. */
export const secretArnOk = (value: string) => /^arn:aws[a-z-]*:secretsmanager:[a-z0-9-]+:\d{12}:secret:\S+$/.test(value.trim())

/** Device-name prefix per kind (design section 15.5), so Multica's runtime name shows where it runs. From the backend (0.4.4). */
export const devicePrefix = (board: Pick<Board, 'device_prefixes'>, kind: string): string => board.device_prefixes?.[kind] ?? ''
const slug = (value: string | null | undefined) => (value || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24)

/** A device name to start from: the person's name for a computer, the next free number in the cloud. */
export function defaultDeviceName(board: Board, kind: string): string {
  const prefix = devicePrefix(board, kind)
  if (kind === 'personal_device') return `${prefix}${slug(board.connection.me_name) || 'me'}`
  const taken = new Set(board.runtimes.map((item) => item.device_name).filter(Boolean))
  let index = (board.capacity?.[kind]?.total ?? 0) + 1
  while (taken.has(`${prefix}${index}`)) index += 1
  return `${prefix}${index}`
}

/** Why a device name can't be used: Multica splits runtime names on ")" and " · " (section 15.5). */
export function deviceNameProblem(name: string, prefix: string): 'empty' | 'reserved' | 'prefix' | null {
  const value = name.trim()
  if (!value) return 'empty'
  if (value.includes(')') || value.includes('(') || value.includes(' · ') || /\s/.test(value)) return 'reserved'
  return prefix && !value.startsWith(prefix) ? 'prefix' : null
}

/** B1: online runtimes grouped by kind, and the offline ones (greyed, with when they were last seen). */
export function runtimeChoices(board: Board): { groups: Array<{ kind: string; runtimes: RuntimeRef[] }>; offline: RuntimeRef[] } {
  const order = ['ec2_runner', 'personal_device', 'agentcore', 'unknown']
  const online = board.runtimes.filter((item) => item.status === 'online')
  const kinds = [...new Set([...order, ...online.map((item) => item.kind)])]
  return {
    groups: kinds.map((kind) => ({ kind, runtimes: online.filter((item) => item.kind === kind) })).filter((group) => group.runtimes.length > 0),
    offline: board.runtimes.filter((item) => item.status !== 'online'),
  }
}

/** B2: what to fill in on Multica's page. Private and not shared by default; the user can change all of it there. */
export function agentSuggestion(runtime: RuntimeRef): { name: string; executor: string; model: string | null; description: string } {
  const executor = runtime.model?.provider || runtime.providers?.find((item) => item.runtime_id === runtime.id)?.provider || runtime.providers?.[0]?.provider || ''
  const model = runtime.model?.model_id && runtime.model.model_id !== 'default' ? runtime.model.model_id : null
  return { name: suggestedName(runtime.kind, runtime.device_name || runtime.name), executor, model, description: runtime.device_name || runtime.name || runtime.id }
}

/** Online capacity of one kind: the backend's count when it gives one, else counted from runtimes[]. */
export function onlineCapacity(board: Board, kind: string): number {
  const counted = board.capacity?.[kind]?.online
  return typeof counted === 'number' ? counted : board.runtimes.filter((item) => item.kind === kind && item.status === 'online').length
}

/** Runtimes of one kind that Multica has discovered, newest-since-the-wizard-opened and online first, each with
 *  Multica's own "new agent" link (runtime preselected when Multica honours it). The app never creates agents. */
export function discovered(board: Board, kind: string, before: ReadonlySet<string>): Array<{ runtime: RuntimeRef; online: boolean; isNew: boolean; href: string | null }> {
  const fallback = safeUrl(board.links.new_agent)
  return board.runtimes.filter((item) => item.kind === kind)
    .map((runtime) => ({ runtime, online: runtime.status === 'online', isNew: !before.has(runtime.id), href: safeUrl(runtime.new_agent_url) ?? fallback }))
    .sort((a, b) => Number(b.online) - Number(a.online) || Number(b.isNew) - Number(a.isNew))
}

/** Agents that appeared after the wizard opened: the ones just created in Multica. */
export const newAgents = (board: Board, before: ReadonlySet<string>): BoardAgent[] => board.agents.filter((agent) => !before.has(agent.id))

/** Suggested agent name that says where it runs (design section 15.5 naming convention). */
export function suggestedName(_kind: string, deviceOrRuntimeName: string | null | undefined): string {
  // The agent's own name, kept apart from the device-name format: the device name without its kind prefix
  // ("device-demo-macbook" -> "demo-macbook"); the UI adds where it runs in words, e.g. "demo-macbook（个人电脑）".
  // From a runtime name like "Claude (ec2-cloud-runner-1)" the device name is the part in brackets.
  const raw = deviceOrRuntimeName || ''
  const device = /\(([^()]+)\)\s*$/.exec(raw)?.[1] ?? raw
  return slug(device.replace(/^\s*(ec2|device|agentcore)\s*[-_ :/.·]\s*/i, '')) || 'agent'
}

/** The task a deep link (?task=<id>) points at: its ref (what notifications use), its Multica task id, or its issue number. */
export function findTask(board: Board, key: string): BoardTask | undefined {
  const value = key.trim()
  if (!value) return undefined
  return board.tasks.find((task) => task.ref === value || task.correlation_id === value)
    ?? board.tasks.find((task) => task.result.raw_ref.task_id === value || task.multica.identifier === value)
}

/* First-run guide, step 1 (design section 16): the permissions the user approves once on the app's detail page. */
/** The permissions the guide explains, in the order it lists them; others the backend adds are listed after. */
export const GUIDE_ITEMS = ['bot_dashboard', 'notifications', 'bot_wake', 'crew_bots'] as const
/** Statuses that mean the user still has something to do on the detail page. */
export const GUIDE_TODO: ReadonlySet<string> = new Set(['not_approved', 'bot_not_selected'])

export function guideItems(integrations: Integrations | null | undefined): Array<{ key: string } & IntegrationItem> {
  const items = integrations?.items ?? {}
  const keys = [...GUIDE_ITEMS.filter((key) => key in items), ...Object.keys(items).filter((key) => !(GUIDE_ITEMS as readonly string[]).includes(key))]
  return keys.map((key) => ({ key, ...items[key] }))
}

/** What the guide on the desk shows, if anything:
 *  - `missing`: only the items still waiting on the user (not approved, or a Bot not ticked), unless already dismissed in that state;
 *  - `intro`: the very first time, before anything has been tried, what each approval is for (once; "Got it" hides it);
 *  - null: everything ok, or nothing new to ask. Rate limits, errors and "unavailable" never interrupt: see the status section. */
export type GuideMode = 'missing' | 'intro' | null
export function guideMode(integrations: Integrations | null | undefined, dismissed: readonly string[] | null): GuideMode {
  const items = guideItems(integrations)
  if (items.some((item) => GUIDE_TODO.has(item.status) && !dismissed?.includes(`${item.key}:${item.status}`))) return 'missing'
  if (!dismissed && items.length > 0 && items.every((item) => item.status === 'unknown')) return 'intro'
  return null
}
/** The items the guide lists in each mode: in `missing`, only what the user still has to do. */
export const guideList = (integrations: Integrations | null | undefined, mode: GuideMode) =>
  guideItems(integrations).filter((item) => (mode === 'missing' ? GUIDE_TODO.has(item.status) : mode === 'intro'))
/** What dismissing remembers: the items that were waiting on the user at that moment. */
export const guideDismissKey = (integrations: Integrations | null | undefined): string[] =>
  guideItems(integrations).filter((item) => GUIDE_TODO.has(item.status)).map((item) => `${item.key}:${item.status}`)

/** 0.4.5 (PX-6): the desk tab's badge counts what the user can act on in the list; "reconnect" is already the first
 *  screen's own heading while not connected, so it is not counted (it still shows in "Waiting for you"). */
export const badgeCount = (needs: readonly NeedsYou[]): number => needs.filter((need) => need.kind !== 'reconnect').length
/** 0.4.5 (PX-12): "Waiting for you" shows this many rows, the rest folded under "N more", so a long list never pushes the
 *  board below the first screen. */
export const NEEDS_SHOWN = 4
export const splitNeeds = <T,>(needs: readonly T[]): { shown: T[]; more: T[] } => ({ shown: needs.slice(0, NEEDS_SHOWN), more: needs.slice(NEEDS_SHOWN) })

/** The detail page link: a same-origin path from the backend, never another site. */
export function sameOriginPath(path: string | null | undefined, origin: string): string | null {
  if (!path) return null
  try { const url = new URL(path, origin); return url.origin === origin ? url.pathname + url.search : null } catch { return null }
}

/** A task's agent name: the card's own, else the same agent in board.agents (what GET /api/agents returns), else a short id. */
export const agentName = (board: Board, agent: AgentRef): string =>
  agent.name || board.agents.find((item) => item.id === agent.id)?.name || agent.id.slice(0, 8)

/* Sync cadence (design section 6): what the backend allows (0.4.4: it sends the choices), and how often the page re-reads the board. */
export const DEFAULT_SYNC_S = 30 // only until the first board arrives
export const syncInterval = (connection: Connection | null | undefined): number => connection?.sync_interval_s ?? DEFAULT_SYNC_S
/** The interval picker's choices: the backend's, plus the current value if it is somehow not one of them. */
export function syncChoices(connection: Connection | null | undefined): number[] {
  const allowed = connection?.allowed_sync_intervals_s ?? []
  const current = syncInterval(connection)
  return allowed.includes(current) ? [...allowed] : [...allowed, current]
}
/** Why "hand off a new task" can't be used right now (0.4.4, U-6): the form needs a live connection. */
export const launchBlocked = (connection: Connection | null | undefined): boolean => connection?.status !== 'connected'

/** The page reads the board at least as often as the backend pulls, and at least every 10 s: min(sync interval, 10 s). */
export const pollMs = (connection: Connection | null | undefined): number => Math.max(2, Math.min(syncInterval(connection), 10)) * 1000
/** Whole seconds since a time (never negative), or null when there is no time. */
export function secondsSince(at: string | null | undefined, now = Date.now()): number | null {
  if (!at) return null
  const then = Date.parse(at)
  return Number.isNaN(then) ? null : Math.max(0, Math.round((now - then) / 1000))
}

export const initialOf =(name: string | null | undefined) => (name?.trim().charAt(0) || '?').toUpperCase()

/** The hand-off form: what still keeps "Hand it off" grey, and whether to point out an empty description. That one never
 *  blocks, and is said only once nothing else is missing. */
export function launchGaps(form: { title: string; description: string; agentId: string }): { missing: Array<'title' | 'agent'>; emptyDescription: boolean } {
  const missing: Array<'title' | 'agent'> = []
  if (!form.title.trim()) missing.push('title')
  if (!form.agentId) missing.push('agent')
  return { missing, emptyDescription: missing.length === 0 && !form.description.trim() }
}
