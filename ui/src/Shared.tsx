// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useAppApi, type AppApiError } from '@kirocrew/app-sdk'
import { ACCEPT, formatBytes, pickProblem, type StagedFile } from './attachments'
import { escapeStep, fullscreenButton, restoreScroll, scrollSnapshot } from './drawerView'
import { feedbackTextProblem, FEEDBACK_MAX_CHARS, modelSummary, nextRound, secondsSince, setupDetails, setupState, type Board, type BoardAgent, type BoardTask, type RuntimeRef, type SetupStep } from './board'
import type { Text } from './copy'
import { useText } from './i18n'
import { runtimeLabel, splitRuntime } from './lanes'

// 0.4.5 (K-7): pieces the desk, the connection drawer, the wizards and the Agents page all use, split out of App.tsx.

// The gateway proxies /apps/<name>/api/{path} to the backend as /api/{path}
// (kiro_crew/apps/routes.py + routes_proxy.py), so UI paths must NOT repeat "/api":
// `${API}/board` reaches the backend route /api/board.
export const API = '/apps/agent-space-multica/api'

/** Diagnosable reason for a failed backend call: HTTP status + short code, never a token. */
export function backendDiagnosis(t: Text, error: unknown): { text: string; hint: string } {
  const failure = error as Partial<AppApiError> & { name?: string; message?: string }
  const status = typeof failure?.status === 'number' ? failure.status : null
  let code = ''
  if (typeof failure?.body === 'string') {
    try { const body = JSON.parse(failure.body) as { code?: string; error?: string }; code = String(body.code || body.error || '') } catch { code = 'non_json_body' }
  } else if (failure?.message === 'malformed') code = 'malformed_board'
  else if (failure?.name) code = failure.name
  code = code.replace(/\b(mul|mat|mdt)_[A-Za-z0-9_-]+/g, '$1_***').replace(/\s+/g, ' ').slice(0, 80)
  const text = status ? `HTTP ${status}${code ? ` · ${code}` : ''}` : code || 'network_error'
  const hint = status === 404 ? t.backend.hint404
    : status === 401 ? t.backend.hint401
    : status === 403 ? t.backend.hint403
    : status === 502 || status === 503 ? t.backend.hint503
    : code === 'malformed_board' ? t.backend.hintMalformed
    : t.backend.hintOther
  return { text, hint }
}

/** The backend answers every failure with a machine `error` code; the text comes from copy.ts. */
function errorCode(error: unknown): string | undefined {
  const failure = error as Partial<AppApiError>
  if (failure && typeof failure.body === 'string') {
    try { return (JSON.parse(failure.body) as { error?: string }).error } catch { return undefined }
  }
  return undefined
}
export const friendlyError = (t: Text, error: unknown) => t.paren(t.friendly(errorCode(error)), backendDiagnosis(t, error).text)

export const CloseIcon = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4 L12 12 M12 4 L4 12" /></svg>
/** 0.5.4: corners pointing out (full screen) and in (back to the half view) */
const ExpandIcon = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6 V3 H6 M10 3 H13 V6 M13 10 V13 H10 M6 13 H3 V10" /></svg>
const ShrinkIcon = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3 V6 H3 M13 6 H10 V3 M10 13 V10 H13 M3 10 H6 V13" /></svg>

/** A side panel over the task desk. Non-modal: the desk stays as it was; Esc or × goes back to it.
 *  `hidden` keeps a panel's state (a draft, a pending sign-in) while you look at the desk. */
/** expandable (0.5.4, the task drawer): a "full screen / exit full screen" button beside Close. Full screen is CSS only
 *  (data-full), kept in this component's state, so closing the drawer brings back the half view; the children render in
 *  the same place either way, so the lane chart's selected node stays, and its scroll is put back (drawerView.ts). */
export function Drawer({ labelId, eyebrow, title, aside, hidden, expandable, onClose, children }: { labelId: string; eyebrow?: string; title: string; aside?: ReactNode; hidden?: boolean; expandable?: boolean; onClose: () => void; children: ReactNode }) {
  const t = useText()
  const ref = useRef<HTMLElement | null>(null)
  const [full, setFull] = useState(false)
  const halfScroll = useRef<Array<[HTMLElement, number, number]>>([])
  const putBack = useRef(false)
  useEffect(() => { if (hidden) setFull(false) }, [hidden])  // a hidden drawer is a closed one: next time it opens half
  useLayoutEffect(() => { if (putBack.current) { putBack.current = false; restoreScroll(halfScroll.current) } }, [full])
  const toggleFull = () => {
    if (!full) halfScroll.current = scrollSnapshot([...(ref.current?.querySelectorAll<HTMLElement>('.ms-drawer__body, .ms-lanes__scroll') ?? [])])
    putBack.current = true
    setFull(!full)
  }
  useEffect(() => { if (!hidden) ref.current?.focus({ preventScroll: true }) }, [labelId, hidden])
  useEffect(() => {
    if (hidden) return
    // A confirmation dialog (or the deploy wizard, or an open lane-chart detail) on top takes Esc first; then full
    // screen is left; only the next Esc closes the drawer.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const step = escapeStep(full, Boolean(document.querySelector('.ms-dialog, .ms-dw, .ms-lanes__detail[data-open="true"]')))
      if (step === 'exit_full') { event.preventDefault(); toggleFull() } else if (step === 'close') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, hidden, full])  // toggleFull reads only full and refs
  const button = fullscreenButton(t.launch, full)
  return <aside ref={ref} tabIndex={-1} className="ms-drawer" data-full={expandable && full ? 'true' : undefined} role="dialog" aria-modal="false" aria-labelledby={labelId} hidden={hidden}>
    <header className="ms-drawer__head">
      <div className="ms-drawer__title">{eyebrow && <p className="ms-eyebrow">{eyebrow}</p>}<h2 id={labelId}>{title}</h2></div>
      {aside}
      {expandable && <button type="button" className="ms-icon-button" onClick={toggleFull} aria-label={button.label} aria-pressed={button.pressed} title={button.label}>{full ? <ShrinkIcon /> : <ExpandIcon />}</button>}
      <button type="button" className="ms-icon-button" onClick={onClose} aria-label={t.launch.close}><CloseIcon /></button>
    </header>
    <div className="ms-drawer__body">{children}</div>
  </aside>
}

/** Every action that changes something asks first; the safe choice has focus. */
export function ConfirmDialog({ title, body, yes, danger, onYes, onNo }: { title: string; body: string; yes: string; danger?: boolean; onYes: () => void; onNo: () => void }) {
  const t = useText()
  const keep = useRef<HTMLButtonElement | null>(null)
  useEffect(() => { keep.current?.focus() }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); onNo() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onNo])
  return <div className="ms-dialog" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onNo() }}>
    <div className="ms-dialog__box" role="alertdialog" aria-modal="true" aria-labelledby="ms-dialog-title" aria-describedby="ms-dialog-body">
      <h2 id="ms-dialog-title">{title}</h2>
      <p id="ms-dialog-body">{body}</p>
      <div className="ms-actions">
        <button type="button" className={`ms-button ${danger ? 'ms-button--danger' : 'ms-button--primary'}`} onClick={onYes}>{yes}</button>
        <button ref={keep} type="button" className="ms-button" onClick={onNo}>{t.confirm.keep}</button>
      </div>
    </div>
  </div>
}

/** Attachments phase 1: one file in the picker. uploading = being staged in the app backend (it stays on this computer);
 *  ready = staged; failed = refused (why says it), never sent. */
export interface PickedFile { key: string; name: string; size: number; state: 'uploading' | 'ready' | 'failed'; staged?: StagedFile; why?: string }
export const readyStageIds = (files: PickedFile[]): string[] => files.flatMap((file) => (file.state === 'ready' && file.staged ? [file.staged.stage_id] : []))
export const filesBusy = (files: PickedFile[]): boolean => files.some((file) => file.state === 'uploading')
const FILE_STATE = { uploading: 'pending', ready: 'downloaded', failed: 'rejected' } as const
let pickSeq = 0

/** Attachments phase 1: pick or drop files for a hand-off or feedback. Each is staged in the app backend at once
 *  (POST /api/files/stage, the bytes only: no token, no Multica address ever reaches the page); it goes to Multica only with
 *  the button the user presses afterwards. The parent keeps the list, so its button sends the ready stage_ids. */
export function AttachmentPicker({ files, onChange, agentcore = false }: { files: PickedFile[]; onChange: (update: (current: PickedFile[]) => PickedFile[]) => void; agentcore?: boolean }) {
  const api = useAppApi()
  const t = useText()
  const a = t.attachments
  const input = useRef<HTMLInputElement | null>(null)
  const [over, setOver] = useState(false)
  const request = api.request
  const add = (list: FileList | null) => {
    if (!list || !request) return
    const taken: { size: number }[] = files.filter((file) => file.state !== 'failed')
    const added: PickedFile[] = []
    for (const file of Array.from(list)) {
      const key = `pick-${++pickSeq}`
      const problem = pickProblem(file, taken)
      if (problem) { added.push({ key, name: file.name, size: file.size, state: 'failed', why: t.friendly(problem) }); continue }
      taken.push(file)
      added.push({ key, name: file.name, size: file.size, state: 'uploading' })
      const settle = (change: Partial<PickedFile>) => onChange((current) => current.map((item) => (item.key === key ? { ...item, ...change } : item)))
      request.call(api, `${API}/files/stage?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file, headers: { 'Content-Type': 'application/octet-stream' } })
        .then((staged) => settle({ state: 'ready', staged: staged as StagedFile, name: (staged as StagedFile).name }))
        .catch((error: unknown) => settle({ state: 'failed', why: friendlyError(t, error) }))
    }
    onChange((current) => [...current, ...added])
  }
  const remove = (key: string) => onChange((current) => current.filter((item) => item.key !== key))
  return <fieldset className="ms-attach" data-over={over || undefined}>
    <legend>{a.label}</legend>
    {!request ? <p className="ms-muted">{a.unsupported}</p> : <>
      <div className="ms-attach__zone" onDragOver={(event) => { event.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(event) => { event.preventDefault(); setOver(false); add(event.dataTransfer.files) }}>
        <button type="button" className="ms-button ms-button--small" onClick={() => input.current?.click()}>{a.add}</button>
        <span className="ms-muted">{a.drop}</span>
        <input ref={input} type="file" multiple accept={ACCEPT} hidden onChange={(event) => { add(event.target.files); event.target.value = '' }} />
      </div>
      <small className="ms-muted">{a.limits} {a.noDelete}</small>
      {files.length > 0 && <ul className="ms-files">{files.map((file) => <li key={file.key} className="ms-file" data-state={FILE_STATE[file.state]}>
        <div className="ms-file__head"><span className="ms-file__name">{file.name}</span>
          <button type="button" className="ms-icon-button" aria-label={a.remove(file.name)} title={a.remove(file.name)} onClick={() => remove(file.key)}><CloseIcon /></button></div>
        <div className="ms-file__meta"><span>{formatBytes(file.size)}</span>{file.state !== 'failed' && <span>{file.state === 'ready' ? a.ready : a.uploading}</span>}</div>
        {file.why && <p className="ms-file__why" role="alert">{file.why}</p>}
      </li>)}</ul>}
      {files.length > 0 && <p className="ms-muted ms-attach__when">{a.when}</p>}
      {agentcore && files.length > 0 && <p className="ms-callout ms-callout--warn">{a.agentcore}</p>}
    </>}
  </fieldset>
}

/** 0.4.10 「提意见继续」: the user writes what to change; the dialog says who gets it and what sending does. "Send" is the
 *  user's agreement (the page then posts user_confirmed=true); Esc or "Not now" sends nothing. */
export function FeedbackDialog({ task, agentcore = false, onSend, onNo }: { task: BoardTask; agentcore?: boolean; onSend: (text: string, stageIds: string[]) => void; onNo: () => void }) {
  const t = useText()
  const f = t.feedback
  const [text, setText] = useState('')
  const [files, setFiles] = useState<PickedFile[]>([])
  const area = useRef<HTMLTextAreaElement | null>(null)
  useEffect(() => { area.current?.focus() }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); onNo() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onNo])
  const fb = task.feedback
  const problem = feedbackTextProblem(text)
  const shown = text && problem ? (problem === 'mention_not_allowed' ? f.noMention : t.friendly(problem)) : null
  const issue = task.multica?.identifier || task.title
  return <div className="ms-dialog" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onNo() }}>
    <div className="ms-dialog__box ms-feedback" role="dialog" aria-modal="true" aria-labelledby="ms-feedback-title" aria-describedby="ms-feedback-to">
      <h2 id="ms-feedback-title">{f.title}</h2>
      <p id="ms-feedback-to">{f.to(task.agent.name || task.agent.id, issue)}{fb ? ` ${f.starts(nextRound(fb))}` : ''}</p>
      <label className="ms-form ms-feedback__field" htmlFor="ms-feedback-text"><span>{f.label}</span>
        <textarea id="ms-feedback-text" ref={area} rows={6} maxLength={FEEDBACK_MAX_CHARS} value={text} onChange={(event) => setText(event.target.value)}
          aria-invalid={Boolean(shown) || undefined} aria-describedby="ms-feedback-help" />
        <small id="ms-feedback-help" data-warn={Boolean(shown) || undefined}>{shown ?? f.help} <span className="ms-muted">{f.count(text.length, FEEDBACK_MAX_CHARS)}</span></small>
      </label>
      <AttachmentPicker files={files} onChange={setFiles} agentcore={agentcore} />
      {fb?.many_tasks && <p className="ms-callout ms-callout--warn">{f.many(fb.task_count)}</p>}
      {agentcore && <p className="ms-callout ms-callout--warn">{f.agentcore}</p>}
      <p className="ms-result__label">{f.happens}</p>
      <ul className="ms-feedback__list">{f.consequences.map((line) => <li key={line}>{line}</li>)}</ul>
      <div className="ms-actions">
        <button type="button" className="ms-button ms-button--primary" disabled={Boolean(problem) || filesBusy(files)} title={filesBusy(files) ? t.attachments.busy : undefined}
          onClick={() => onSend(text, readyStageIds(files))}>{f.send}</button>
        <button type="button" className="ms-button" onClick={onNo}>{f.cancel}</button>
      </div>
    </div>
  </div>
}

export const isOnline = (agent: BoardAgent) => agent.runtime?.status === 'online'
/** Where a runtime runs, in words; null when Multica's name doesn't say (shown only on the Agents page, with how to fix it). */
export const kindWord = (t: Text, kind: string | null | undefined): string | null => (kind && kind !== 'unknown' ? t.agents.kinds[kind] ?? kind : null)

/** The runtime an agent runs on, the same way on every page (④): [type] machine · executor. */
export function RuntimeChip({ runtime }: { runtime: RuntimeRef | null | undefined }) {
  const t = useText()
  if (!runtime) return <span className="ms-rtchip">{t.flow.envUnknown}</span>
  const kind = runtime.kind || 'unknown'
  return <span className="ms-rtchip" data-online={runtime.status === 'online'}>
    <span className="ms-kind" data-kind={kind} aria-hidden="true">{t.agents.kindIcons[kind] ?? '?'}</span>
    <span className="ms-sr">{t.agents.kinds[kind] ?? kind}: </span>{runtimeLabel(runtime)}
  </span>
}

/** Why an agent can't take work right now, said as its runtime's state (④): never "the agent is offline" on its own. */
export function agentOfflineWhy(t: Text, agent: BoardAgent): string | null {
  if (isOnline(agent)) return null
  const machine = agent.runtime ? splitRuntime(agent.runtime).device || agent.runtime.id.slice(0, 8) : null
  return agent.runtime?.status === 'offline' && machine ? t.agents.offlineWhy(machine) : t.agents.statusUnknownWhy
}

/** "Model · call method · last call" for one runtime (section 17.2); anything not reported reads "not checked", with how to check. */
export function ModelLine({ runtime }: { runtime: RuntimeRef }) {
  const t = useText()
  const info = modelSummary(runtime)
  const failure = info.failure ? t.model.failures[info.failure] ?? info.failure : null
  const invoke = info.invoke === 'ok' ? t.model.invokeOk(t.ago(info.at)) : info.invoke === 'fail' ? t.model.invokeFail(failure) : t.model.invokeUnchecked
  // Nothing reported yet: one line that says how it gets filled in, instead of three "unknown"s.
  if (!info.model && info.auth === 'unknown' && info.invoke === 'unchecked') return <small className="ms-model" data-invoke="unchecked">{t.model.allUnknown}</small>
  return <small className="ms-model" data-invoke={info.invoke}>
    {/* each part stays on one line, so a narrow column wraps between parts, not inside one */}
    <span>{info.model ? t.model.modelIs(info.model) : t.model.modelUnknown}</span> · <span>{t.model.authIs(t.model.auth[info.auth] ?? info.auth)}</span> · <span>{invoke}</span>
  </small>
}

/** How to check, said once under a list of runtimes for each kind of machine that still has something "not checked". */
export function HowToCheck({ runtimes }: { runtimes: RuntimeRef[] }) {
  const t = useText()
  const unchecked = runtimes.filter((runtime) => { const info = modelSummary(runtime); return info.invoke === 'unchecked' || info.auth === 'unknown' })
  const ways = [...new Set(unchecked.map((runtime) => (runtime.kind === 'personal_device' ? 'device' : 'cloud')))]
  return <>{ways.map((way) => <p key={way} className="ms-model__how">{t.model.howToCheck[way]}</p>)}</>
}

/** How to check, folded under the one runtime it is about (Agents page), only while something is still not checked. */
export function RuntimeCheck({ runtime }: { runtime: RuntimeRef }) {
  const t = useText()
  const info = modelSummary(runtime)
  if (info.invoke !== 'unchecked' && info.auth !== 'unknown') return null
  return <details className="ms-model__check"><summary>{t.model.howToCheckTitle}</summary><p>{t.model.howToCheck[runtime.kind === 'personal_device' ? 'device' : 'cloud']}</p></details>
}

type Act = (origin: HTMLElement) => void
/** ① The first-run checklist: each step ticks itself from the board; only the first missing one has a (primary) button.
 *  The Agents page shows the first three; the empty task desk adds the fourth, the first hand-off. */
export function SetupChecklist({ board, onConnect, onPrepare, onNew, onLaunch }: { board: Board; onConnect: Act; onPrepare: Act; onNew: Act; onLaunch?: Act }) {
  const t = useText()
  const { done, next } = setupState(board)
  const details = setupDetails(t, board)
  const steps: Array<{ key: SetupStep; label: string; detail: string; cta: string; act?: Act; isDone: boolean }> = [
    { key: 'connect', label: t.setup.connect, isDone: done.connect, act: onConnect, cta: t.off.existingCta,
      detail: details.connect },
    { key: 'runtime', label: t.setup.runtime, isDone: done.runtime, act: onPrepare, cta: t.flowA.cta,
      detail: details.runtime },
    { key: 'agent', label: t.setup.agent, isDone: done.agent, act: onNew, cta: t.flowB.cta,
      detail: details.agent },
  ]
  if (onLaunch) steps.push({ key: 'launch', label: t.setup.launch, isDone: false, act: onLaunch, cta: t.empty.cta, detail: t.setup.launchTodo })
  return <section className="ms-card ms-setup" aria-labelledby="ms-setup-title">
    <h2 id="ms-setup-title" className="ms-card__title">{t.setup.title}</h2>
    <ol className="ms-setup__list">{steps.map((step, index) => {
      const state = step.isDone ? 'done' : step.key === next ? 'now' : 'later'
      return <li key={step.key} data-state={state} aria-current={state === 'now' ? 'step' : undefined}>
        <span className="ms-setup__n" aria-hidden="true">{state === 'done' ? '✓' : index + 1}</span>
        <span className="ms-setup__text"><strong>{step.label}<span className="ms-sr"> ({t.setup.states[state]})</span></strong><small>{step.detail}</small></span>
        {state === 'now' && step.act && <button type="button" className="ms-button ms-button--primary" onClick={(event) => step.act!(event.currentTarget)}>{step.cta}</button>}
      </li>
    })}</ol>
  </section>
}

/** ⑥ Not connected: the one thing to do is connect, so that is all this says (no link reasons, no "no runtime"). */
export function ConnectFirst({ onConnect }: { onConnect: () => void }) {
  const t = useText()
  return <div className="ms-callout ms-connect-first" role="status">
    <p>{t.wiz.connectFirst}</p>
    <div className="ms-actions"><button type="button" className="ms-button ms-button--primary" onClick={onConnect}>{t.off.existingCta}</button></div>
  </div>
}
export const notConnected = (board: Board) => board.connection.status === 'not_connected'

/** No Multica link to offer: say why (links.new_agent_reason) and give the one thing that fixes it. */
export function NoLinkNote({ board, busy, onSync, onConnect }: { board: Board; busy: boolean; onSync: () => void; onConnect: () => void }) {
  const t = useText()
  if (notConnected(board)) return <ConnectFirst onConnect={onConnect} />
  const reason = board.links.new_agent_reason
  return <div className="ms-callout ms-callout--warn">
    <p>{(reason && t.wiz.linkReasons[reason]) || t.wiz.noLink}</p>
    {reason === 'workspace_slug_unknown' && <div className="ms-actions"><button type="button" className="ms-button ms-button--small" disabled={busy} onClick={onSync}>{t.wiz.syncFirst}</button></div>}
    {reason === 'web_url_unknown' && <div className="ms-actions"><button type="button" className="ms-button ms-button--small" onClick={onConnect}>{t.wiz.openConnection}</button></div>}
  </div>
}

/** 0.4.7: beside a Multica link when it probably opens the server, not the web app (connection.web_url_hint). */
export function WebUrlNote({ show, onFix }: { show?: boolean; onFix?: () => void }) {
  const t = useText()
  if (!show) return null
  return <small className="ms-weburl-note">{t.connect.webUrlLinkHint}{onFix && <> <button type="button" className="ms-link" onClick={onFix}>{t.connect.webUrlFix}</button></>}</small>
}

/** One way to say how long ago the last sync was, everywhere: seconds under a minute, then the usual relative time. */
export const syncAgo = (t: Text, at: string | null | undefined): string => { const seconds = secondsSince(at); return seconds !== null && seconds < 60 ? t.sync.secondsAgo(seconds) : t.ago(at ?? null) }
