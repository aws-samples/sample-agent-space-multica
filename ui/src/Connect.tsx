// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAppApi } from '@kirocrew/app-sdk'
import { connectRequest, formWebUrl, guideDismissKey, guideItems, guideList, guideMode, isLoopbackUrl, loginNeedsWebUrl, loginOrigin, sameOriginPath, syncChoices, syncInterval, workspaceLabel, GUIDE_TODO, type Board, type Connection, type IntegrationItem } from './board'
import { AiSetup } from './AiSetup'
import { RecipeSetup } from './RecipeSetup'
import { useText } from './i18n'
import { API, friendlyError, syncAgo } from './Shared'

// 0.4.5 (K-7): connecting to Multica, the integration status, the approvals guide and the sync bar, split out of App.tsx.

/** What the deploy wizard's finish screen fills in (the user still checks and submits the form). */
export type Prefill = { multicaUrl: string; webUrl: string; workspaceId?: string; at: number }

function ConnectForm({ board, active, onDone, prefill }: { board: Board; active: boolean; onDone: (name: string) => void; prefill?: Prefill | null }) {
  const api = useAppApi()
  const t = useText()
  const connection = board.connection
  const [url, setUrl] = useState(connection.multica_url || '')
  const [workspace, setWorkspace] = useState(connection.workspace_id || '')
  const [pat, setPat] = useState('')
  const [storage, setStorage] = useState<'file' | 'memory'>((connection.storage as 'file' | 'memory') || 'file')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [webUrl, setWebUrl] = useState(connection.web_url || '') // 0.4.7: the saved one, so a reconnect shows the real value
  // S-1: the drawer stays mounted, so follow a newly saved web address too (unless the user has typed into the field)
  const savedWebUrl = useRef(connection.web_url ?? null)
  useEffect(() => {
    const was = savedWebUrl.current
    savedWebUrl.current = connection.web_url ?? null
    if (was !== savedWebUrl.current) setWebUrl((field) => formWebUrl(field, was, connection.web_url))
  }, [connection.web_url])
  const [mode, setMode] = useState<'browser' | 'paste'>('browser')
  const [login, setLogin] = useState<{ status: string; login_url: string | null; error: string | null } | null>(null)
  const first = useRef<HTMLInputElement | null>(null)
  const webField = useRef<HTMLInputElement | null>(null)
  useEffect(() => { if (active && !url) first.current?.focus() }, [active])
  // "Fill in the connect form" on the deploy wizard's finish screen; the user still checks and submits it
  useEffect(() => {
    if (!prefill) return
    setUrl(prefill.multicaUrl); setWebUrl(prefill.webUrl)
    if (prefill.workspaceId) setWorkspace(prefill.workspaceId)
    first.current?.scrollIntoView({ block: 'center' }); first.current?.focus()
  }, [prefill])
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (mode === 'browser') { void startLogin(); return }
    setBusy(true); setProblem('')
    try {
      const request = connectRequest('paste', { url, workspace, pat, storage, webUrl, locale: t.lang })
      const result = await api.post<{ me_name: string }>(`${API}${request.path}`, request.body)
      onDone(result.me_name)
    } catch (error) { setProblem(t.connect.nothingSaved(friendlyError(t, error))) } finally { setPat(''); setBusy(false) }
  }
  // Web sign-in: the backend owns the loopback listener, state and token exchange; the page only opens the
  // Multica login page and polls a status that never carries the JWT or the PAT.
  const startLogin = async () => {
    // 0.4.8: a port-forward needs the web address, or the sign-in page opens on the server's port (404); the backend
    // refuses it too (web_url_required). The field is already open for a loopback address: point at it.
    if (loginNeedsWebUrl(url, webUrl)) { setProblem(t.friendly('web_url_required')); webField.current?.focus(); return }
    setBusy(true); setProblem('')
    try {
      const request = connectRequest('browser', { url, workspace, pat: '', storage, webUrl, locale: t.lang })
      const view = await api.post<{ status: string; login_url: string | null; error: string | null }>(`${API}${request.path}`, request.body)
      setLogin(view)
      if (view.login_url) window.open(view.login_url, '_blank', 'noopener,noreferrer')
    } catch (error) { setProblem(friendlyError(t, error)) } finally { setBusy(false) }
  }
  useEffect(() => {
    if (login?.status !== 'waiting' && login?.status !== 'exchanging') return
    const timer = window.setInterval(async () => {
      try {
        const view = await api.get<{ status: string; login_url: string | null; error: string | null; me_name: string | null }>(`${API}/login/status`)
        if (view.status === 'succeeded') { setLogin(null); onDone(view.me_name || t.you) }
        else if (view.status === 'failed') { setLogin(null); setProblem(t.loginError(view.error)) }
        else setLogin(view)
      } catch (error) { setLogin(null); setProblem(friendlyError(t, error)) }
    }, 1500)
    return () => window.clearInterval(timer)
  }, [api, login?.status, onDone, t])
  const waiting = login?.status === 'waiting' || login?.status === 'exchanging'
  return <form onSubmit={submit} className="ms-steps">
    <p className="ms-muted">{t.connect.intro}</p>
    <fieldset className="ms-step"><legend><span className="ms-step__n" aria-hidden="true">1</span>{t.connect.step1}</legend>
      <label>{t.connect.urlLabel}<input ref={first} value={url} onChange={(event) => setUrl(event.target.value)} placeholder={t.connect.urlPlaceholder} inputMode="url" autoComplete="url" required /><small>{t.connect.urlHint}</small></label>
      <label>{t.connect.workspaceLabel}<input value={workspace} onChange={(event) => setWorkspace(event.target.value)} placeholder={t.connect.workspacePlaceholder} required /><small>{t.connect.workspaceHint}</small></label>
      {/* 0.4.7: open by itself for a loopback (port-forward) server address: the web app is then usually on another port */}
      <details className="ms-more" open={Boolean(prefill) || isLoopbackUrl(url) || undefined}><summary>{t.login.webUrlToggle}</summary>
        <label>{t.login.webUrlLabel}<input ref={webField} value={webUrl} onChange={(event) => setWebUrl(event.target.value)} placeholder={t.login.webUrlPlaceholder} inputMode="url" /><small>{t.login.webUrlHint}</small></label>
      </details>
    </fieldset>
    <fieldset className="ms-step"><legend><span className="ms-step__n" aria-hidden="true">2</span>{mode === 'browser' ? t.login.stepTitle : t.connect.pasteTitle}</legend>
      {mode === 'browser' ? <>
        <p className="ms-muted">{t.login.stepHint}</p>
        {waiting ? <div className="ms-callout" role="status" aria-live="polite">
          <p className="ms-login-wait"><span className="ms-dot" data-tone="run" aria-hidden="true" />{t.login.waiting}</p>
          {loginOrigin(login?.login_url) && <p className="ms-muted">{t.login.opens(loginOrigin(login?.login_url)!)}</p>}
          <div className="ms-actions">
            {login?.login_url && <button type="button" className="ms-button" onClick={() => window.open(login.login_url!, '_blank', 'noopener,noreferrer')}>{t.login.reopen}</button>}
            <button type="button" className="ms-button" onClick={() => { void api.post(`${API}/login/cancel`, {}).finally(() => setLogin(null)) }}>{t.login.cancel}</button>
          </div>
        </div> : <div className="ms-actions"><button type="submit" className="ms-button ms-button--primary ms-button--large" disabled={busy}>{t.login.primary} ↗</button></div>}
        <button type="button" className="ms-link" onClick={() => { setMode('paste'); setProblem('') }} disabled={waiting}>{t.login.pasteToggle}</button>
      </> : <>
        <label>{t.connect.patLabel}<input type="password" autoComplete="off" spellCheck={false} value={pat} onChange={(event) => setPat(event.target.value)} placeholder={t.connect.patPlaceholder} required /></label>
        <button type="button" className="ms-link" onClick={() => { setMode('browser'); setProblem('') }}>{t.login.pasteBack}</button>
      </>}
      <div className="ms-choice" role="radiogroup" aria-label={t.connect.storageLabel}>
        <label data-checked={storage === 'file'}><input type="radio" name="storage" checked={storage === 'file'} onChange={() => setStorage('file')} /><span><strong>{t.connect.storageFile}</strong><small>{t.connect.storageFileHint}</small></span></label>
        <label data-checked={storage === 'memory'}><input type="radio" name="storage" checked={storage === 'memory'} onChange={() => setStorage('memory')} /><span><strong>{t.connect.storageMemory}</strong><small>{t.connect.storageMemoryHint}</small></span></label>
      </div>
    </fieldset>
    <fieldset className="ms-step"><legend><span className="ms-step__n" aria-hidden="true">3</span>{t.connect.step3}</legend>
      <p className="ms-muted">{mode === 'browser' ? t.connect.checkBrowser : t.connect.checkPaste}</p>
      {mode === 'paste' && <div className="ms-actions"><button type="submit" className="ms-button ms-button--primary" disabled={busy}>{busy ? t.connect.checking : t.connect.save}</button></div>}
      {problem && <p className="ms-callout ms-callout--fail" role="alert">{problem}</p>}
    </fieldset>
  </form>
}

/** 0.4.7: the Multica web address links open, shown and changed on the current connection (no reconnect, no new sign-in). */
function WebUrlFact({ connection, onSaved }: { connection: Connection; onSaved: (url: string) => void }) {
  const api = useAppApi()
  const t = useText()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const save = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true); setProblem('')
    try {
      // Saving is the user's own click on this form, so user_confirmed is true exactly when they asked for it.
      const result = await api.post<{ web_url: string | null }>(`${API}/connection/web_url`, { web_url: value, user_confirmed: true })
      setEditing(false); onSaved(result.web_url || connection.multica_url || '') // cleared: links open the server address again
    } catch (error) { setProblem(friendlyError(t, error)) } finally { setBusy(false) }
  }
  return <div className="ms-fact"><dt>{t.connect.webUrl}</dt><dd>
    {editing ? <form className="ms-inline-edit" onSubmit={save}>
      <input aria-label={t.connect.webUrl} value={value} onChange={(event) => setValue(event.target.value)} placeholder={t.login.webUrlPlaceholder} inputMode="url" autoFocus />
      <button type="submit" className="ms-button ms-button--small ms-button--primary" disabled={busy}>{t.connect.webUrlSave}</button>
      <button type="button" className="ms-button ms-button--small" disabled={busy} onClick={() => { setEditing(false); setProblem('') }}>{t.connect.webUrlCancel}</button>
      <small>{t.connect.webUrlHelp}</small>
      {problem && <small className="ms-fact__note" role="alert">{problem}</small>}
    </form> : <>
      {connection.web_url ? <code>{connection.web_url}</code> : <span className="ms-muted">{t.connect.webUrlNotSet}</span>}{' '}
      <button type="button" className="ms-link" onClick={() => { setValue(connection.web_url || ''); setEditing(true) }}>{t.connect.webUrlEdit}</button>
      {connection.web_url_hint && <small className="ms-fact__note">{t.connect.webUrlHint}</small>}
    </>}
  </dd></div>
}

/** The connection drawer: what you fill in comes first; the integration status is folded at the bottom. */
export function ConnectPanel({ board, active, busy, prefill, onDone, onDisconnect, onWebUrlSaved, onDeploy }: {
  board: Board; active: boolean; busy: boolean; prefill: Prefill | null
  onDone: (name: string) => void; onDisconnect: () => void; onWebUrlSaved: (url: string) => void; onDeploy: (flow: 'private' | 'public', origin: HTMLElement) => void
}) {
  const t = useText()
  const connection = board.connection
  const configured = connection.status !== 'not_connected'
  return <>
    {configured && <section className="ms-card ms-current" aria-labelledby="ms-current-title">
      <h3 id="ms-current-title" className="ms-card__title">{t.connect.currentTitle}</h3>
      <dl className="ms-facts">
        <div className="ms-fact"><dt>{t.connect.urlLabel}</dt><dd><code>{connection.multica_url ?? '—'}</code></dd></div>
        <WebUrlFact connection={connection} onSaved={onWebUrlSaved} />
        {workspaceLabel(board) && <div className="ms-fact"><dt>{t.connect.workspaceName}</dt><dd>{workspaceLabel(board)}</dd></div>}
        <div className="ms-fact"><dt>{t.connect.workspaceLabel}</dt><dd><code>{connection.workspace_id ?? '—'}</code></dd></div>
        <div className="ms-fact"><dt>{t.connect.signedInAs}</dt><dd>{connection.me_name || '—'}{connection.me_known === false && <small className="ms-fact__note">{t.connect.meUnknown}</small>}</dd></div>
        <div className="ms-fact"><dt>{t.connect.lastSync}</dt><dd>{syncAgo(t, connection.last_sync_at)}</dd></div>
      </dl>
    </section>}
    <ConnectForm board={board} active={active} onDone={onDone} prefill={prefill} />
    {/* "No Multica yet?": the deploy wizard (a full-page dialog) in private or public mode; the user runs every command themselves. */}
    <section className="ms-card ms-fromzero" aria-labelledby="ms-fromzero-title">
      <h3 id="ms-fromzero-title" className="ms-card__title">{t.dw.fromZeroTitle}</h3>
      <p className="ms-muted">{t.dw.fromZeroBody}</p>
      <div className="ms-paths ms-paths--stack">{(['private', 'public'] as const).map((flow) => <button key={flow} type="button" className="ms-path ms-path--choice" onClick={(event) => onDeploy(flow, event.currentTarget)}>
        <span><strong>{t.dw.flows[flow].title}</strong><small>{t.dw.flows[flow].pick}</small><small className="ms-path__facts"><b>{t.flowA.timeLabel}</b> {t.dw.flows[flow].time}</small></span>
      </button>)}</div>
      <AiSetup board={board} flows={['private', 'public']} />
      <RecipeSetup board={board} />
    </section>
    <IntegrationStatus board={board} />
    {configured && <div className="ms-danger-zone">
      <div><strong>{t.connect.dangerTitle}</strong><p className="ms-muted">{t.connect.dangerBody}</p></div>
      <button type="button" className="ms-button ms-button--danger" disabled={busy} onClick={onDisconnect}>{t.connect.dangerTitle}</button>
    </div>}
  </>
}

export function ConnectionPill({ board, onOpen }: { board: Board; onOpen: () => void }) {
  const t = useText()
  const { connection, counts } = board
  const text = connection.status === 'connected' ? t.pill.connected(workspaceLabel(board), counts.agents_online ?? board.agents.filter((item) => item.runtime?.status === "online").length)
    : connection.status === 'not_available' ? t.pill.unreachable : t.pill.notConnected
  return <button type="button" className="ms-pill" data-status={connection.status} onClick={onOpen} aria-label={`${t.pill.label}: ${text}`} aria-haspopup="dialog">
    <span className="ms-dot" aria-hidden="true" /><span>{text}</span><span className="ms-pill__chev" aria-hidden="true">›</span>
  </button>
}

export function OffState({ onConnect }: { onConnect: () => void }) {
  const t = useText()
  return <section className="ms-off" aria-labelledby="ms-off-title">
    <h1 id="ms-off-title">{t.off.title}</h1>
    <p className="ms-off__body">{t.off.body}</p>
    <div className="ms-paths ms-paths--one">
      <article className="ms-path" data-primary="true">
        <h2>{t.off.existingTitle}</h2><p>{t.off.existingBody}</p>
        <button type="button" className="ms-button ms-button--primary ms-button--large" onClick={onConnect}>{t.off.existingCta} →</button>
      </article>
    </div>
    {/* Not built yet: a line, not a card you can't click. */}
    <p className="ms-muted ms-later">{t.off.newLater}</p>
  </section>
}

/* First-run guide, step 1 (design section 16): what to approve once on the app's detail page, and what each is for.
 * Hidden once everything is approved, or after "Got it" until something newly needs the user. */
const GUIDE_STORE = 'agent-space-multica.guide-dismissed'
const readDismissed = (): string[] | null => {
  try { const value = JSON.parse(localStorage.getItem(GUIDE_STORE) || 'null'); return Array.isArray(value) ? value.map(String) : null } catch { return null }
}
const GUIDE_TONE: Record<string, string> = { ok: 'ok', not_approved: 'warn', bot_not_selected: 'warn', rate_limited: 'warn', error: 'fail' }

const approvePath = (board: Board) => (typeof location === 'undefined' ? null : sameOriginPath(board.integrations?.approve_at, location.origin))

function IntegrationRow({ item, showAt }: { item: { key: string } & IntegrationItem; showAt?: boolean }) {
  const t = useText()
  const words = t.guide.items[item.key]
  return <li>
    <span><strong>{words?.title ?? item.key}</strong><small>{words?.body ?? t.guide.other(item.permission)}</small>
      {item.status === 'bot_not_selected' && <small className="ms-guide__todo">{t.guide.botHint}</small>}
      {showAt && item.at && <small>{t.guide.lastTried(t.ago(item.at))}</small>}</span>
    <span className="ms-status" data-tone={GUIDE_TONE[item.status] ?? 'off'}><span className="ms-dot" aria-hidden="true" />{t.guide.status[item.status] ?? item.status}</span>
  </li>
}

/** On the desk: only what is still missing (or, the very first time, what each approval is for). Silent when all is well.
 *  `compact` (0.4.5, PX-6): while not connected, one line under the connect step instead of a second "step 1" card. */
export function PermissionGuide({ board, compact }: { board: Board; compact?: boolean }) {
  const t = useText()
  const [dismissed, setDismissed] = useState(readDismissed)
  const mode = guideMode(board.integrations, dismissed)
  if (!mode) return null
  if (compact) return <p className="ms-muted ms-later">{t.guide.afterConnect(guideList(board.integrations, mode).length)}</p>
  const href = approvePath(board)
  const dismiss = () => {
    const keys = guideDismissKey(board.integrations)
    try { localStorage.setItem(GUIDE_STORE, JSON.stringify(keys)) } catch { /* private mode: hidden for this visit only */ }
    setDismissed(keys)
  }
  return <section className="ms-card ms-guide" aria-labelledby="ms-guide-title">
    {mode === 'intro' && <p className="ms-eyebrow">{t.guide.eyebrow}</p>}
    <h2 id="ms-guide-title" className="ms-card__title">{mode === 'missing' ? t.guide.titleMissing : t.guide.title}</h2>
    <p className="ms-muted">{mode === 'missing' ? t.guide.bodyMissing : t.guide.body}</p>
    <dl className="ms-who" data-needs="true">
      <div><dt>{t.wiz.who}</dt><dd>{t.guide.meta.who}</dd></div>
      <div><dt>{t.wiz.confirm}</dt><dd>{t.guide.meta.confirm}</dd></div>
    </dl>
    <ul className="ms-guide__list">{guideList(board.integrations, mode).map((item) => <IntegrationRow key={item.key} item={item} />)}</ul>
    <div className="ms-actions">
      {href && <a className="ms-button ms-button--primary" href={href}>{t.guide.open}</a>}
      <button type="button" className="ms-button" onClick={dismiss}>{t.guide.dismiss}</button>
    </div>
  </section>
}

/** In the connection drawer: every integration and its last known status, any time. */
function IntegrationStatus({ board }: { board: Board }) {
  const t = useText()
  const items = guideItems(board.integrations)
  if (!items.length) return null
  const href = approvePath(board)
  const todo = items.filter((item) => GUIDE_TODO.has(item.status)).length
  const lastError = board.integrations?.last_error ?? null // 0.4.4 (F-3): cleared by the backend once a pass works again
  // Folded by default; open by itself only when something there still waits on you, or the side path just failed.
  return <details className="ms-card ms-guide ms-guide--status" open={todo > 0 || Boolean(lastError) || undefined}>
    <summary className="ms-card__title">{t.guide.statusTitle}{todo > 0 && <span className="ms-count">{todo}</span>}</summary>
    <p className="ms-muted">{t.guide.statusHint}</p>
    {lastError && <p className="ms-callout ms-callout--warn" role="status">{t.guide.lastError(t.guide.errorSteps[lastError.step ?? ''] ?? lastError.step ?? '', lastError.error, t.ago(lastError.at))}</p>}
    <ul className="ms-guide__list">{items.map((item) => <IntegrationRow key={item.key} item={item} showAt />)}</ul>
    {href && <div className="ms-actions"><a className="ms-button" href={href}>{t.guide.open}</a></div>}
  </details>
}

/** Always in the top area (design section 6): "Last sync 12 s ago · Every 30 seconds ▾ · Sync now", and what the interval means. */
export function SyncBar({ connection, syncing, onSyncNow, onInterval, onFeedbackRounds }: { connection: Connection; syncing: boolean; onSyncNow: () => void; onInterval: (seconds: number) => void; onFeedbackRounds?: (rounds: number) => void }) {
  const t = useText()
  const [, tick] = useState(0)
  useEffect(() => { const timer = window.setInterval(() => tick((n) => n + 1), 1000); return () => window.clearInterval(timer) }, [])
  const ago = connection.last_sync_at ? syncAgo(t, connection.last_sync_at) : null
  const current = syncInterval(connection)
  const choices = syncChoices(connection)
  return <div className="ms-syncbar" role="group" aria-label={t.sync.label}>
    <span className="ms-syncbar__last" aria-live="off">{ago ? t.sync.last(ago) : t.sync.never}</span>
    <span aria-hidden="true">·</span>
    <label className="ms-syncbar__every">{t.sync.every}
      <select value={current} aria-label={t.sync.label} aria-describedby="ms-sync-hint" onChange={(event) => onInterval(Number(event.target.value))}>
        {choices.map((value) => <option key={value} value={value}>{t.sync.choices[value] ?? `${value} s`}</option>)}
      </select></label>
    <span aria-hidden="true">·</span>
    <button type="button" className="ms-button ms-button--small" disabled={syncing} aria-busy={syncing} onClick={onSyncNow}>
      {syncing && <span className="ms-dot ms-syncbar__spin" data-tone="run" aria-hidden="true" />}{syncing ? t.sync.syncing : t.sync.now}</button>
    {onFeedbackRounds && typeof connection.feedback_rounds === 'number' && <>
      <span aria-hidden="true">·</span>
      {/* 0.4.10: how many times a result can go back with feedback (local only, never written to Multica) */}
      <label className="ms-syncbar__every" title={t.feedback.roundsHelp}>{t.feedback.roundsSetting}
        <select value={connection.feedback_rounds} aria-label={t.feedback.roundsSetting} onChange={(event) => onFeedbackRounds(Number(event.target.value))}>
          {Array.from({ length: (connection.max_feedback_rounds ?? 10) + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
        </select></label>
    </>}
    <small id="ms-sync-hint" className="ms-syncbar__hint">{t.sync.hint}</small>
  </div>
}
