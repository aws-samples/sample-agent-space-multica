// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import { useEffect, useState } from 'react'
import { useAppApi, type AppApi } from '@kirocrew/app-sdk'
import { actionBlocked, artifactHref, feedbackRoundTaskId, fileProblems, fileSize, firstCommit, isDismissed, launchedBy, localStepName, previewOf, retiredByFeedback, safeUrl, TONE, type BoardTask, type ResultFile, type RuntimeRef } from './board'
import { attachedGroups, formatBytes } from './attachments'
import { feedbackExcerpt } from './feedbackWords'
import { FlowSteps } from './Flow'
import { useText } from './i18n'
import { FeedbackWords, IssueLink, LaneFlow, useFeedbackWords } from './LaneFlow'
import { WebUrlNote } from './Shared'

export function CopyButton({ value, label }: { value: string; label?: string }) {
  const t = useText()
  const [copied, setCopied] = useState(false)
  useEffect(() => { if (!copied) return; const timer = window.setTimeout(() => setCopied(false), 1600); return () => window.clearTimeout(timer) }, [copied])
  return <button type="button" className="ms-chip-button" data-done={copied} onClick={() => { void navigator.clipboard?.writeText(value).then(() => setCopied(true)) }} aria-label={`${label ?? t.result.copy}: ${value}`}>
    <span aria-hidden="true">{copied ? '✓' : '⧉'}</span>{copied ? t.result.copied : label ?? t.result.copy}<span className="ms-sr" aria-live="polite">{copied ? `${t.result.copied} ${value}` : ''}</span>
  </button>
}

/** Status in plain words: what it is, what it means, what comes next. */
export function StatusBlock({ task }: { task: BoardTask }) {
  const t = useText()
  const words = t.statusWords(task.status_code)
  const queuedLong = task.status_code === 'queued' && (task.elapsed_s ?? 0) > 600
  // needs_confirm says why it waits (0.4.1): files checked, still downloading, rejected, text only, no structured result.
  const confirm = task.status_code === 'needs_confirm' ? confirmMeaning(t, task.status_detail?.reason_code) : null
  // Failed or stalled: "what this means" is the backend's reason code in words, the same sentence the flow and the result use.
  const code = task.status_code === 'failed' || task.status_code === 'stalled' ? task.failure_code : null
  const why = code ? t.failureText(code).why : null
  const assigning = assignRetrying(task)
  return <section className="ms-state" data-tone={TONE[task.status_code] ?? 'idle'} aria-label={words.label}>
    <span className="ms-status" data-tone={TONE[task.status_code] ?? 'idle'}><span className="ms-dot" aria-hidden="true" />{statusLabel(t, task)}</span>{isDismissed(task) && <span className="ms-badge">{t.dismissedTag}</span>}
    <dl>
      <div><dt>{t.meaningLabel}</dt><dd>{task.status_code === 'retrying' && task.max_attempts ? t.retryingMeaning(task.max_attempts)
        : assigning ? t.assignRetrying(t.launchErrors.assignRetrying(t.friendly(assigning)))
        : confirm ?? why ?? resumedMeaning(t, task) ?? collabMeaning(t, task) ?? words.meaning}</dd></div>
      <div><dt>{t.nextLabel}</dt><dd>{queuedLong ? t.queuedLong(t.duration((task.elapsed_s ?? 0) * 1000)) : nextWords(t, task)}</dd></div>
    </dl>
    {/* 0.5.4: a round your feedback started says what you asked for, right under "round N" */}
    <FeedbackLine task={task} taskId={feedbackRoundTaskId(task)} />
  </section>
}

/** 「按你的意见：“…”」 on the status card: the opening ~40 characters, opening to the whole text; plain text. The same read
 *  and page-memory cache as the lane chart (feedbackWords.ts). No round of yours: nothing rendered, nothing requested. */
function FeedbackLine({ task, taskId }: { task: BoardTask; taskId: string | null }) {
  const t = useText()
  const words = useFeedbackWords(taskId)
  if (!taskId) return null
  if (!words) return <p className="ms-state__feedback" data-state={words === undefined ? 'loading' : 'unavailable'} role={words === undefined ? 'status' : undefined}>
    {t.feedback.lineLabel}{words === undefined ? t.feedback.lineLoading : <>{t.feedback.lineUnavailable}<IssueLink task={task} /></>}</p>
  return <details className="ms-state__feedback" data-state="ready">
    <summary>{t.feedback.lineLabel}“{feedbackExcerpt(words.text)}”</summary>
    <FeedbackWords task={task} taskId={taskId} />
  </details>
}

/** handing_off while assigning the agent keeps failing (0.4.4, U-4): the client code after assign_, else null. */
const assignRetrying = (task: BoardTask): string | null =>
  task.status_code === 'handing_off' && task.status_detail?.reason_code?.startsWith('assign_') ? task.status_detail.reason_code.slice('assign_'.length) : null

/** The card's and the details' "what comes next", one sentence for both. */
export function nextWords(t: ReturnType<typeof useText>, task: BoardTask): string {
  if (isDismissed(task)) return t.dismissedNext
  if (assignRetrying(task)) return t.assignRetryingNext
  if (task.status_detail?.reason_code === 'collaborating') return t.collab.next(task.agent.name || t.collab.someone, task.status_detail.collaborator?.name || t.collab.someone)
  return t.statusWords(task.status_code).next
}

/** 0.4.7 (collaborating): "A delivered one round, B is working on it now", the backend's names, the Bot's and Dashboard's words. */
function collabMeaning(t: ReturnType<typeof useText>, task: BoardTask): string | null {
  if (task.status_detail?.reason_code !== 'collaborating') return null
  return t.collab.meaning(task.agent.name || t.collab.someone, task.status_detail.collaborator?.name || t.collab.someone)
}

/** What "picked up" means for this task (0.4.4, U-3 / F-1): only recorded, continued by its Bot, or waiting for that Bot. */
function resumedMeaning(t: ReturnType<typeof useText>, task: BoardTask): string | null {
  if (task.status_code !== 'resumed') return null
  const pickup = task.bot_pickup
  const origin = launchedBy(task)
  const bot = origin?.via === 'bot' ? origin.name : pickup?.bot_slug ?? ''
  if (pickup) return pickup.state === 'done' ? t.resumedMeaning.botDone(bot) : t.resumedMeaning.botPending(bot)
  const ref = task.resumptions.filter((item) => item.confirmed && !item.superseded).at(-1)?.local_ref ?? ''
  return ref.startsWith('manual:') ? t.resumedMeaning.page : t.resumedMeaning.bot
}

/** The needs_confirm sentence for its reason code; null keeps the status table's own (result_unverified, unknown codes). */
export function confirmMeaning(t: ReturnType<typeof useText>, code: string | null | undefined): string | null {
  return code && Object.prototype.hasOwnProperty.call(t.confirmMeaning, code) ? t.confirmMeaning[code] : null
}

export function statusLabel(t: ReturnType<typeof useText>, task: BoardTask): string {
  // 0.5.1: a round the user's feedback started says which round it is: "Round 2 · continuing from your feedback" / "· needs your OK"
  const round = task.feedback?.current_round
  if (round && (task.status_code === 'running' || task.status_code === 'queued')) return t.feedback.roundRunning(round)
  if (round && task.status_code === 'needs_confirm') return t.feedback.roundConfirm(round)
  const label = t.statusWords(task.status_code).label
  return task.attempt && (task.status_code === 'running' || task.status_code === 'retrying' || task.status_code === 'stalled') ? `${label} · ${t.attempt(task.attempt, task.max_attempts)}` : label
}

const CLAMP = 320
const PREVIEW_TEXT_BYTES = 64 * 1024

/** The file's bytes through the app's own session: the host's raw() where it exists, else a same-origin fetch. */
async function fileBytes(api: AppApi, href: string): Promise<ArrayBuffer> {
  const response = api.raw ? await api.raw(href) : await fetch(href, { credentials: 'same-origin' })
  if (!response.ok) throw new Error(`http_${response.status}`)
  return response.arrayBuffer()
}

/** One handed-back file: name (as text), size, sha256 (12 chars, copy for all), state, and for a downloaded file a
 *  download button plus a preview for the allowlisted types only. The server always answers octet-stream; the page
 *  sets the type itself from the extension, and never renders HTML or SVG. */
function FileRow({ file }: { file: ResultFile }) {
  const t = useText()
  const api = useAppApi()
  const href = artifactHref(file)
  const kind = href ? previewOf(file.name) : null
  const [preview, setPreview] = useState<{ url?: string; text?: string; cut?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(false)
  useEffect(() => () => { if (preview?.url) URL.revokeObjectURL(preview.url) }, [preview])
  const size = fileSize(file.size)
  const state = file.status === 'downloaded' || file.status === 'rejected' || file.status === 'pending' ? file.status : 'rejected'
  const tone = state === 'downloaded' ? 'ok' : state === 'pending' ? 'run' : 'fail'

  const download = async () => {
    if (!href) return
    setBusy(true); setProblem(false)
    try {
      const url = URL.createObjectURL(new Blob([await fileBytes(api, href)], { type: 'application/octet-stream' }))
      const link = document.createElement('a')
      link.href = url; link.download = file.name.replace(/[\u0000-\u001f\u007f/\\]/g, '_') || 'file'
      document.body.appendChild(link); link.click(); link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
    } catch { setProblem(true) } finally { setBusy(false) }
  }
  const togglePreview = async () => {
    if (preview) { setPreview(null); return }
    if (!href || !kind) return
    setBusy(true); setProblem(false)
    try {
      const bytes = await fileBytes(api, href)
      if (kind.kind === 'image') setPreview({ url: URL.createObjectURL(new Blob([bytes], { type: kind.mime })) })
      else setPreview({ text: new TextDecoder().decode(bytes.slice(0, PREVIEW_TEXT_BYTES)), cut: bytes.byteLength > PREVIEW_TEXT_BYTES })
    } catch { setProblem(true) } finally { setBusy(false) }
  }

  return <li className="ms-file" data-state={state}>
    <div className="ms-file__head">
      <strong className="ms-file__name">{file.name}</strong>
      <span className="ms-status" data-tone={tone}><span className="ms-dot" aria-hidden="true" />{t.result.fileStates[state]}</span>
    </div>
    <div className="ms-file__meta">
      {size && <span>{size}</span>}
      {file.sha256 && <span className="ms-id">{t.result.sha} <code title={file.sha256}>{file.sha256.slice(0, 12)}</code><CopyButton value={file.sha256} /></span>}
    </div>
    {state === 'rejected' && <p className="ms-file__why">{t.fileReason(file.reason_code)}</p>}
    {state === 'pending' && <p className="ms-file__why ms-muted">{t.result.pendingHint}</p>}
    {href && <div className="ms-actions">
      <button type="button" className="ms-button ms-button--small" disabled={busy} aria-label={t.result.downloadName(file.name)} onClick={() => void download()}>{t.result.download}</button>
      {kind && <button type="button" className="ms-button ms-button--small" disabled={busy} aria-expanded={Boolean(preview)} onClick={() => void togglePreview()}>{preview ? t.result.hidePreview : t.result.preview}</button>}
    </div>}
    {problem && <p className="ms-file__why" role="alert">{t.result.fileFailed}</p>}
    {preview?.url && <img className="ms-file__image" src={preview.url} alt={file.name} />}
    {preview?.text !== undefined && <><pre className="ms-file__text">{preview.text}</pre>{preview.cut && <p className="ms-muted">{t.result.previewCut}</p>}</>}
  </li>
}

function ResultFiles({ files }: { files: ResultFile[] }) {
  const t = useText()
  return <>
    <p className="ms-result__label">{t.result.filesTitle}</p>
    <ul className="ms-files">{files.map((file, index) => <FileRow key={`${file.attachment_id ?? ''}:${file.name}:${index}`} file={file} />)}</ul>
  </>
}

/** Next step when the agent left no text: the full record (messages, comments) is on the Multica issue. */
function SeeInMultica({ task }: { task: BoardTask }) {
  const t = useText()
  const issue = task.multica.identifier || t.flow.nodes.issue
  const href = safeUrl(task.multica.issue_url)
  return <p className="ms-muted">{t.result.seeInMultica(issue)}{href && <> <a className="ms-link" href={href} target="_blank" rel="noopener noreferrer">{t.result.openInMultica(issue)} ↗</a></>}</p>
}

export function ResultSection({ task }: { task: BoardTask }) {
  const t = useText()
  const [open, setOpen] = useState(false)
  const result = task.result
  const summary = (result.summary || '').trim()
  const long = summary.length > CLAMP || summary.split('\n').length > 5
  const failure = result.failure && (task.status_code === 'failed' || task.status_code === 'stalled' || task.status_code === 'retrying') ? result.failure : null
  // The task's own reason code first, so this box says what the status block says.
  const why = failure ? t.failureText(task.failure_code ?? failure.reason_code) : null
  const raw = result.raw_ref
  const detail = task.status_detail
  return <section className="ms-result" aria-labelledby={`ms-result-${task.ref}`}>
    <h3 id={`ms-result-${task.ref}`} className="ms-result__title">{t.result.title}</h3>
    {summary ? <>
      {result.summary_source && <p className="ms-result__label">{t.result.source[result.summary_source] ?? result.summary_source}</p>}
      <div className="ms-result__text" data-open={open || !long}>{summary}</div>
      {long && <button type="button" className="ms-link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t.result.collapse : t.result.expand}</button>}
      {result.truncated && <p className="ms-muted">{t.result.truncated}</p>}
    </> : <p className="ms-muted">{t.result.empty[result.reason ?? ''] ?? t.result.empty.not_finished}</p>}
    {!summary && result.reason === 'no_text' && <SeeInMultica task={task} />}

    {result.artifacts.length > 0 && <>
      <p className="ms-result__label">{t.result.artifacts}</p>
      <ul className="ms-artifacts">{result.artifacts.map((item, index) => {
        const href = item.kind === 'pr' || item.kind === 'link' ? safeUrl(item.value) : null
        const shown = item.label || (item.kind === 'commit' ? item.value.slice(0, 12) : item.value)
        return <li key={`${item.kind}-${index}`}>
          <span className="ms-artifacts__kind">{t.result.kinds[item.kind] ?? item.kind}</span>
          <code title={item.value}>{shown}</code>
          {item.checked === false && item.kind === 'commit' && task.status_code === 'needs_confirm' && <span className="ms-badge" data-tone="warn">{t.result.unchecked}</span>}
          <CopyButton value={item.value} />
          {href && <a className="ms-link" href={href} target="_blank" rel="noopener noreferrer">{t.result.openLink}</a>}
        </li>
      })}</ul>
    </>}
    {Array.isArray(result.files) && result.files.length > 0 && <ResultFiles files={result.files} />}

    {why && <div className={`ms-callout ${task.status_code === 'failed' ? 'ms-callout--fail' : 'ms-callout--warn'} ms-result__failure`}>
      <p><strong>{task.status_code === 'retrying' ? t.result.lastAttempt : task.status_code === 'stalled' ? t.result.stalledTitle : t.result.failureTitle}</strong>{why.why}</p>
      {task.status_code !== 'retrying' && <p><strong>{t.result.suggestion}</strong>{why.action}</p>}
      {failure?.raw && <p className="ms-result__raw"><code>{failure.raw}</code></p>}
    </div>}

    <details className="ms-raw">
      <summary>{t.result.raw}</summary>
      <dl className="ms-facts">
        {raw.issue_identifier && <div className="ms-fact"><dt>{t.result.rawFields.issue}</dt><dd><code>{raw.issue_identifier}</code><CopyButton value={raw.issue_identifier} /></dd></div>}
        {raw.task_id && <div className="ms-fact"><dt>{t.result.rawFields.task}</dt><dd><code>{raw.task_id}</code><CopyButton value={raw.task_id} /></dd></div>}
        {raw.comment_id && <div className="ms-fact"><dt>{t.result.rawFields.comment}</dt><dd><code>{raw.comment_id}</code></dd></div>}
        {raw.channel && <div className="ms-fact"><dt>{t.result.rawFields.channel}</dt><dd>{t.result.source[raw.channel === 'output_last_line' ? 'output' : raw.channel] ?? raw.channel}</dd></div>}
        {(['task_status', 'failure_reason', 'runtime_status'] as const).map((key) => detail[key] ? <div key={key} className="ms-fact"><dt>{t.result.rawFields[key]}</dt><dd><code>{String(detail[key])}</code></dd></div> : null)}
      </dl>
      {Boolean(task.attempts?.length) && <section className="ms-attempts" aria-label={t.result.attemptsTitle}>
        <p className="ms-result__label">{t.result.attemptsTitle}</p>
        <ol>{task.attempts!.map((attempt) => <li key={attempt.task_id}>
          <p><strong>{t.result.attemptLine(attempt.attempt, attempt.status)}</strong>
            {attempt.superseded_by && <span className="ms-badge">{t.result.superseded}</span>}
            {retiredByFeedback(task, attempt.task_id) && <span className="ms-badge">{t.feedback.retired}</span>}
            <small> {t.dateTime(attempt.started_at)}{attempt.completed_at ? ` → ${t.dateTime(attempt.completed_at)}` : ''}{attempt.runtime_status ? ` · ${t.result.rawFields.runtime_status} ${attempt.runtime_status}` : ''}</small></p>
          {attempt.failure_reason && <p className="ms-attempts__why">{t.failureText(attempt.failure_reason).why} <code>{attempt.failure_reason}</code></p>}
          {attempt.messages.length ? <ul className="ms-attempts__messages">{attempt.messages.map((message) => <li key={message.seq}><code>#{message.seq} {message.type}</code> {message.summary}</li>)}</ul>
            : <p className="ms-muted">{t.result.noMessages}</p>}
        </li>)}</ol>
        <p className="ms-muted">{t.result.messagesNote}</p>
      </section>}
      <p className="ms-muted">{t.result.rawHint}</p>
    </details>
  </section>
}

/** Attachments phase 1: what you sent with the hand-off and with your feedback (name and size; the names are the files'
 *  own and shown as text only), and that the app cannot delete them. Nothing when the task carried no files. */
function SentFiles({ task }: { task: BoardTask }) {
  const t = useText()
  const groups = attachedGroups(task.attached_files)
  if (!groups.length) return null
  return <section className="ms-result ms-sent" aria-labelledby={`ms-sent-${task.ref}`}>
    <h3 id={`ms-sent-${task.ref}`} className="ms-result__title">{t.attachments.sentTitle}</h3>
    {groups.map(({ via, files }) => <div key={via}>
      <p className="ms-result__label">{t.attachments.sentVia[via]}</p>
      <ul className="ms-files">{files.map((file, index) => <li key={`${file.attachment_id ?? ''}:${file.name}:${index}`} className="ms-file" data-state="sent">
        <div className="ms-file__head"><strong className="ms-file__name">{file.name}</strong></div>
        {typeof file.size === 'number' && <div className="ms-file__meta"><span>{formatBytes(file.size)}</span></div>}
      </li>)}</ul>
    </div>)}
    <p className="ms-muted">{t.attachments.noDelete}</p>
  </section>
}

/** Everything about one task, in reading order: where it is, what it means, the flow, what came back, what you can do. */
export function TaskDetail({ task, agentLine, chatUrl, runtime, runtimes, busy, launchBlocked, onAction, flowMark, onOpenStep, flowTasks, runtimeFor, webUrlHint, onFixWebUrl }: { task: BoardTask; agentLine: string; chatUrl?: string | null; runtime?: (RuntimeRef & { device_name?: string | null }) | null; runtimes?: readonly RuntimeRef[]; busy: boolean; launchBlocked: boolean; onAction: (action: string) => void; flowMark?: number; onOpenStep?: (ref: string, origin: HTMLElement) => void
  /** The desk's cards and where another step's agent runs: the lane chart of a step draws its whole flow. */
  flowTasks?: readonly BoardTask[]; runtimeFor?: (task: BoardTask) => (RuntimeRef & { device_name?: string | null }) | null
  /** 0.4.7: connection.web_url_hint, and the way to the connection's web address */
  webUrlHint?: boolean; onFixWebUrl?: () => void }) {
  const t = useText()
  const buttons = task.buttons // the backend's order and lead (0.4.3); the page only renders it
  const files = task.status_code === 'needs_confirm' ? fileProblems(task) : { rejected: 0, pending: 0 }
  const step = localStepName(task)
  const multicaUrl = safeUrl(task.multica.issue_url)
  const origin = launchedBy(task)
  const sha = firstCommit(task)
  return <>
    <p className="ms-detail__meta"><span className="ms-avatar" aria-hidden="true">{(agentLine || '?').charAt(0).toUpperCase()}</span><span>{agentLine}</span>{step && <><span aria-hidden="true">·</span><span>{step}</span></>}{task.elapsed_s != null && <><span aria-hidden="true">·</span><span>{t.duration(task.elapsed_s * 1000)}</span></>}
      {origin && <><span aria-hidden="true">·</span><span className="ms-detail__origin" data-via={origin.via}>{origin.via === 'bot' ? t.launchedBot(origin.name) : t.launchedApp}</span></>}
      {/* Section 17.1: a Multica agent's chat is Multica's own page; the app only links there. */}
      {safeUrl(chatUrl) && <a className="ms-link" href={safeUrl(chatUrl)!} target="_blank" rel="noopener noreferrer">{t.chat.inMultica}</a>}</p>
    {/* 0.4.6: one step of a flow says so first, with the way to its other steps */}
    {task.flow && onOpenStep && <FlowSteps task={task} mark={flowMark} onOpen={onOpenStep} flowTasks={flowTasks} />}
    {/* What came back sits right under the status, so the first screen answers "what did I get, is it done";
        the flow (how it got here) follows. */}
    <StatusBlock task={task} />
    <ResultSection task={task} />
    <SentFiles task={task} />
    <LaneFlow task={task} runtime={runtime ?? null} runtimes={runtimes} flowTasks={flowTasks} runtimeFor={runtimeFor} />
    <div className="ms-detail__actions" role="group" aria-label={t.nextLabel}>
      {/* 0.4.4 (U-6): "hand off a new task" needs a live connection; disabled with the reason instead of doing nothing */}
      {/* 0.5.1: rerun while another agent still works on the issue: greyed, with why (actionBlocked) */}
      {buttons.map(({ action, primary }) => <button key={action} type="button" className={`ms-button${primary ? ' ms-button--primary' : ''}`} disabled={busy || (launchBlocked && action === 'launch_again') || Boolean(actionBlocked(task, action))} aria-describedby={launchBlocked && action === 'launch_again' ? `ms-launch-blocked-${task.ref}` : actionBlocked(task, action) ? `ms-rerun-blocked-${task.ref}` : undefined} onClick={() => onAction(action)}>{t.actionLabel(action)}</button>)}
      {launchBlocked && buttons.some((button) => button.action === 'launch_again') && <span id={`ms-launch-blocked-${task.ref}`} className="ms-muted ms-detail__hint">{t.launchBlocked}</span>}
      {buttons.some((button) => actionBlocked(task, button.action)) && <span id={`ms-rerun-blocked-${task.ref}`} className="ms-muted ms-detail__hint">{t.rerunBlocked}</span>}
      {multicaUrl ? <a className="ms-button" href={multicaUrl} target="_blank" rel="noopener noreferrer">{t.actions.open_multica}</a>
        : task.multica.identifier && <CopyButton value={task.multica.identifier} label={t.result.copyId(task.multica.identifier)} />}
      {multicaUrl && <WebUrlNote show={webUrlHint} onFix={onFixWebUrl} />}
      {files.rejected > 0 && <span className="ms-detail__hint" data-tone="warn">{t.result.rejectedHint(files.rejected)}</span>}
      {files.pending > 0 && <span className="ms-detail__hint" data-tone="warn">{t.result.pendingConfirmHint(files.pending)}</span>}
      {sha && task.status_code === 'needs_confirm' && <span className="ms-muted ms-detail__hint">{t.needs.commitToCheck(sha.slice(0, 7))}</span>}
    </div>
  </>
}
