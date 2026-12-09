// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import { useEffect, useRef, useState } from 'react'
import {
  agentSuggestion, AGENT_STEPS, AUTH_CHOICES, capacitySteps, defaultDeviceName, devicePrefix, deviceNameProblem, discovered, initialOf,
  newAgents, NEEDS_YOU_STEPS, onlineCapacity, PATH_KIND, runtimeChoices, safeUrl, secretArnOk, type Board, type RuntimeRef, type WizardPath,
} from './board'
import { AiSetup } from './AiSetup'
import { RecipeSetup } from './RecipeSetup'
import { CopyButton } from './Detail'
import { useText } from './i18n'
import { ConnectFirst, HowToCheck, kindWord, ModelLine, NoLinkNote, notConnected, RuntimeChip } from './Shared'
import { runtimeLabel } from './lanes'

// 0.4.5 (K-7): the two wizards ("prepare a runtime" and "new agent"), split out of App.tsx.

/* Design section 15: the app owns capacity (flow A, "prepare a runtime"); Multica discovers runtimes and defines
 * agents (flow B, "new agent", deep links only). Every step says who does it and whether it needs your OK.
 * The app never calls AWS (⑧: a cloud runtime is set up outside it today; V8: AgentCore is provisioned by the platform
 * owner with IaC, the app explains and discovers) and never calls a create-agent API. */
type StepItem = { key: string; label: string }
function Stepper({ steps, at, label }: { steps: StepItem[]; at: number; label: string }) {
  return <ol className="ms-stepper" aria-label={label}>{steps.map((step, index) => {
    const state = index < at ? 'done' : index === at ? 'now' : 'later'
    return <li key={step.key} data-state={state} aria-current={state === 'now' ? 'step' : undefined}>
      <span className="ms-stepper__n" aria-hidden="true">{state === 'done' ? '✓' : index + 1}</span><span>{step.label}</span>
    </li>
  })}</ol>
}

function StepHead({ id, title, hint, meta, needsYou }: { id: string; title: string; hint?: string; meta: { who: string; confirm: string }; needsYou: boolean }) {
  const t = useText()
  return <>
    <h3 id={id} className="ms-card__title">{title}</h3>
    {hint && <p className="ms-muted">{hint}</p>}
    <dl className="ms-who" data-needs={needsYou || undefined}>
      <div><dt>{t.wiz.who}</dt><dd>{meta.who}</dd></div>
      <div><dt>{t.wiz.confirm}</dt><dd>{meta.confirm}</dd></div>
    </dl>
  </>
}

function RuntimeOption({ runtime, group, checked, isNew, onPick }: { runtime: RuntimeRef; group: string; checked: boolean; isNew?: boolean; onPick: () => void }) {
  const t = useText()
  const online = runtime.status === 'online'
  return <label className="ms-agent-option" data-checked={checked} aria-disabled={!online}>
    <input type="radio" name={group} checked={checked} disabled={!online} onChange={onPick} />
    <span className="ms-kind" data-kind={runtime.kind} aria-hidden="true">{t.agents.kindIcons[runtime.kind] ?? '?'}</span>
    <span className="ms-agent-option__text"><strong>{runtimeLabel(runtime)}{isNew && <span className="ms-badge" data-tone="ok">{t.wiz.newBadge}</span>}</strong>
      <small>{[kindWord(t, runtime.kind), runtime.device_name].filter(Boolean).join(' · ')}</small></span>
    <span className="ms-status" data-tone={online ? 'ok' : 'off'}><span className="ms-dot" aria-hidden="true" />{online ? t.wiz.found : runtime.last_seen_at ? t.wiz.offlineSeen(t.ago(runtime.last_seen_at)) : t.wiz.offline}</span>
  </label>
}

type CapacitySettings = { name: string; model: string; auth: string; secretArn: string }
const SLOW_MINUTES = 10

export function CapacityWizard({ board, busy, deployDone, onSync, onConnect, onBuild, onDone, onDeploy }: {
  board: Board; busy: boolean
  /** Set when the deploy wizard's "Back to Agents" was pressed: this wizard then moves on to waiting for discovery. */
  deployDone: number
  onSync: () => void; onConnect: () => void; onBuild: (runtimeId: string) => void; onDone: () => void
  onDeploy: (flow: 'ec2' | 'agentcore', origin: HTMLElement) => void
}) {
  const t = useText()
  const [path, setPath] = useState<WizardPath | null>(null)
  const [at, setAt] = useState(0)
  const [settings, setSettings] = useState<CapacitySettings | null>(null)
  const [runtimeId, setRuntimeId] = useState<string | null>(null)
  const [waitingSince, setWaitingSince] = useState<number | null>(null)
  // What Multica already knew when the wizard opened, so "new" means discovered since then.
  const seen = useRef(new Set(board.runtimes.map((item) => item.id)))
  const steps = capacitySteps(path)
  const step = steps[at]
  const kind = path ? PATH_KIND[path] : ''
  const found = path ? discovered(board, kind, seen.current) : []
  const picked = found.find((item) => item.online && item.runtime.id === runtimeId) ?? found.find((item) => item.online && item.isNew) ?? found.find((item) => item.online)
  const aws = board.aws_layer
  const update = (patch: Partial<CapacitySettings>) => setSettings((current) => current && { ...current, ...patch })
  const choose = (next: WizardPath) => {
    setPath(next); setRuntimeId(null); setWaitingSince(null); setAt(1)
    // shortcut: the model is prefilled with the one the existing w2 runner uses (design section 17.2); prefill from aws_layer.stacks once the backend sends it.
    setSettings({ name: defaultDeviceName(board, PATH_KIND[next]), model: 'jp.anthropic.claude-sonnet-4-6', auth: AUTH_CHOICES[PATH_KIND[next]][0], secretArn: '' })
  }
  useEffect(() => { if (step === 'a7' && waitingSince === null) setWaitingSince(Date.now()) }, [step, waitingSince])
  useEffect(() => { if (deployDone && step === 'now') setAt(steps.indexOf('a7')) }, [deployDone]) // eslint-disable-line react-hooks/exhaustive-deps

  const prefix = devicePrefix(board, kind)
  const nameProblem = settings ? deviceNameProblem(settings.name, prefix) : 'empty'
  const nameBlocks = nameProblem === 'empty' || nameProblem === 'reserved'
  // A3b: a cloud runtime needs a model; an API key is only ever a Secrets Manager ARN. A computer uses its own sign-in.
  const settingsOk = Boolean(settings) && (path === 'device' || settings!.model.trim() !== '') && (settings!.auth !== 'key' || secretArnOk(settings!.secretArn))
  const slowFor = waitingSince ? Math.floor((Date.now() - waitingSince) / 60_000) : 0
  const existing = board.capacity?.[kind] ?? { online: onlineCapacity(board, kind), total: board.runtimes.filter((item) => item.kind === kind).length }
  const command = `${aws?.alternatives?.find((item) => item.kind === 'personal_device')?.command || 'multica daemon start'} --device-name ${settings?.name.trim() || 'device-me'}`
  const head = (title: string, hint?: string) => <StepHead id="ms-wiz-a" title={title} hint={hint} meta={t.flowA.meta[step]} needsYou={NEEDS_YOU_STEPS.has(step)} />
  const next = (disabled = false) => <button type="button" className="ms-button ms-button--primary" disabled={disabled} onClick={() => setAt(at + 1)}>{t.wiz.next}</button>
  const nameField = settings && <label>{t.flowA.fields.name}<input value={settings.name} onChange={(event) => update({ name: event.target.value })} spellCheck={false} autoComplete="off" aria-invalid={nameBlocks || undefined} />
    <small data-warn={Boolean(nameProblem)}>{nameProblem === 'prefix' ? t.flowA.nameProblem.prefix(prefix) : nameProblem ? t.flowA.nameProblem[nameProblem] : t.flowA.fields.nameHelp(prefix)}</small></label>
  if (notConnected(board)) return <div className="ms-wizard"><ConnectFirst onConnect={onConnect} /></div> // ⑥
  return <div className="ms-wizard">
    <Stepper label={t.flowA.title} at={at} steps={steps.map((key) => ({ key, label: t.flowA.steps[key] }))} />
    {at > 0 && <button type="button" className="ms-link" onClick={() => setAt(at - 1)}>← {t.wiz.back}</button>}
    <section key={step} aria-labelledby="ms-wiz-a">
      {step === 'a1' && <>
        {head(t.flowA.a1Title, t.flowA.a1Hint)}
        <div className="ms-paths ms-paths--stack">{(['runner', 'device', 'agentcore'] as const).map((key) => {
          const words = t.flowA.kinds[key]; const count = onlineCapacity(board, PATH_KIND[key])
          return <button key={key} type="button" className="ms-path ms-path--choice" aria-pressed={path === key} onClick={(event) => { choose(key); if (key !== 'device') onDeploy(key === 'agentcore' ? 'agentcore' : 'ec2', event.currentTarget) }}>
            <span className="ms-kind" data-kind={PATH_KIND[key]} aria-hidden="true">{t.agents.kindIcons[PATH_KIND[key]]}</span>
            <span><strong>{words.title}{key === 'agentcore' && <span className="ms-badge">{t.wiz.pilot}</span>}</strong><small>{words.body}</small>
              <small className="ms-path__facts"><b>{t.flowA.costLabel}</b> {words.cost}</small><small className="ms-path__facts"><b>{t.flowA.timeLabel}</b> {words.time}</small></span>
            <span className="ms-status" data-tone={count ? 'ok' : 'off'}><span className="ms-dot" aria-hidden="true" />{t.wiz.online(count)}</span>
          </button>
        })}</div>
        <RecipeSetup board={board} from="runtime" />
      </>}

      {/* ⑧ / B: a cloud runner or AgentCore is set up by the user with the CloudFormation reference templates that ship
          with this app, step by step in the deploy wizard (a full-page dialog); this step opens it and waits. */}
      {step === 'now' && path && path !== 'device' && settings && <>
        {/* AgentCore is managed: its "who" is the platform owner, not whoever runs a machine (PR12_REVIEW 建议-9). */}
        <StepHead id="ms-wiz-a" title={t.dw.flows[path === 'agentcore' ? 'agentcore' : 'ec2'].title} hint={t.flowA.cloud.hint} meta={t.flowA.meta.now} needsYou={false} />
        {path === 'agentcore' && <p className="ms-callout">{t.flowA.agentcoreSoon}</p>}
        <p className="ms-muted">{t.flowA.existing(existing.online, existing.total)}</p>
        <div className="ms-actions">
          <button type="button" className="ms-button ms-button--primary" onClick={(event) => onDeploy(path === 'agentcore' ? 'agentcore' : 'ec2', event.currentTarget)}>{t.flowA.cloud.open}</button>
          <button type="button" className="ms-button" onClick={() => setAt(at + 1)}>{t.flowA.cloud.go}</button>
          <button type="button" className="ms-button" onClick={() => choose('device')}>{t.flowA.useDevice}</button>
        </div>
        <small className="ms-muted">{t.flowA.cloud.resumeHint}</small>
        <AiSetup board={board} flows={[path === 'agentcore' ? 'agentcore' : 'ec2']} />
      </>}

      {step === 'a3b' && path && settings && <>
        {head(t.flowA.a3b.title, t.flowA.a3b.hint)}
        <dl className="ms-facts">
          <div className="ms-fact"><dt>{t.flowA.a3b.recommended}</dt><dd>{t.flowA.a3b.rows[kind]?.recommended}</dd></div>
          <div className="ms-fact"><dt>{t.flowA.a3b.other}</dt><dd>{t.flowA.a3b.rows[kind]?.other}</dd></div>
          <div className="ms-fact"><dt>{t.flowA.a3b.where}</dt><dd>{t.flowA.a3b.rows[kind]?.where}</dd></div>
        </dl>
        <p className="ms-callout ms-callout--warn" id="ms-wiz-preview"><span className="ms-badge">{t.wiz.soon}</span> {t.wiz.previewOnly}</p>
        <div className="ms-form" aria-describedby="ms-wiz-preview">
          {path !== 'device' && <label>{t.flowA.fields.model}<input value={settings.model} onChange={(event) => update({ model: event.target.value })} placeholder="jp.anthropic.claude-sonnet-4-6" spellCheck={false} autoComplete="off" required /><small>{t.flowA.fields.modelHelp}</small></label>}
          <p className="ms-result__label">{t.flowA.fields.auth}</p>
          <div className="ms-choice" role="radiogroup" aria-label={t.flowA.fields.auth}>{(AUTH_CHOICES[kind] ?? []).map((value) => <label key={value} data-checked={settings.auth === value}>
            <input type="radio" name="capacity-auth" checked={settings.auth === value} onChange={() => update({ auth: value })} /><span><strong>{t.flowA.fields.auths[value].title}</strong><small>{t.flowA.fields.auths[value].body}</small></span>
          </label>)}</div>
          {settings.auth === 'key' && <label>{t.flowA.fields.secretArn}<input value={settings.secretArn} onChange={(event) => update({ secretArn: event.target.value })} placeholder="arn:aws:secretsmanager:…" spellCheck={false} autoComplete="off" />
            <small data-warn={Boolean(settings.secretArn) && !secretArnOk(settings.secretArn)}>{settings.secretArn && !secretArnOk(settings.secretArn) ? t.flowA.secretProblem : t.flowA.fields.secretHelp}</small></label>}
        </div>
        {path === 'device' ? <p className="ms-callout">{t.flowA.a3b.deviceCheck}</p> : <p className="ms-callout">{t.flowA.a3b.noAws}</p>}
        <p className="ms-result__label">{t.flowA.a3b.checksTitle}</p>
        {board.runtimes.some((item) => item.kind === kind)
          ? <><ul className="ms-agent-list">{board.runtimes.filter((item) => item.kind === kind).map((runtime) => <li key={runtime.id}><span className="ms-kind" data-kind={runtime.kind} aria-hidden="true" /><span><strong>{runtimeLabel(runtime)}</strong><ModelLine runtime={runtime} /></span></li>)}</ul>
            <HowToCheck runtimes={board.runtimes.filter((item) => item.kind === kind)} /></>
          : <p className="ms-muted">{t.flowA.a3b.checksNone}</p>}
        <div className="ms-actions">{next(!settingsOk)}</div>
      </>}

      {step === 'device' && settings && <>
        {head(t.flowA.deviceTitle, t.flowA.deviceHint)}
        <div className="ms-form">{nameField}</div>
        <ol className="ms-how">{t.flowA.deviceSteps.map((item, index) => <li key={item.title}><strong>{index + 1}. {item.title}</strong><p>{item.body}</p>
          {index === 2 && <span className="ms-id"><code>{command}</code><CopyButton value={command} /></span>}</li>)}</ol>
        <div className="ms-actions">{next(nameBlocks)}</div>
      </>}

      {step === 'a7' && path && <>
        {head(t.flowA.a7Title, t.flowA.a7Hint)}
        {found.some((item) => item.online) ? <fieldset className="ms-agents-pick"><legend>{t.flowA.a7Pick}</legend>
          {found.map(({ runtime, isNew }) => <RuntimeOption key={runtime.id} group="capacity-runtime" runtime={runtime} isNew={isNew} checked={picked?.runtime.id === runtime.id} onPick={() => setRuntimeId(runtime.id)} />)}
        </fieldset> : <p className="ms-callout ms-wizard__wait" role="status"><span className="ms-dot" data-tone="run" aria-hidden="true" />{t.flowA.a7Waiting}</p>}
        {!found.some((item) => item.online && item.isNew) && slowFor >= SLOW_MINUTES && <div className="ms-callout ms-callout--warn"><p>{t.flowA.a7Slow(slowFor)}</p>
          <ul>{t.flowA.a7Tips[path === 'device' ? 'device' : 'cloud'].map((item) => <li key={item}>{item}</li>)}</ul></div>}
        <div className="ms-actions">{next(!picked)}<button type="button" className="ms-button" disabled={busy} onClick={onSync}>{t.wiz.syncNow}</button></div>
      </>}

      {step === 'a8' && <>
        {head(t.flowA.a8Title)}
        {picked ? <p className="ms-callout">{t.flowA.a8Body(runtimeLabel(picked.runtime))}</p>
          : <p className="ms-callout ms-wizard__wait" role="status"><span className="ms-dot" data-tone="run" aria-hidden="true" />{t.flowA.a7Waiting}</p>}
        <div className="ms-actions">
          <button type="button" className="ms-button ms-button--primary" disabled={!picked} onClick={() => picked && onBuild(picked.runtime.id)}>{t.flowA.a8Cta}</button>
          <button type="button" className="ms-button" onClick={onDone}>{t.flowA.a8Done}</button>
        </div>
      </>}
    </section>
  </div>
}

export function AgentWizard({ board, busy, preset, onSync, onConnect, onPrepare, onTry, onDone }: {
  board: Board; busy: boolean; preset: { runtimeId: string; at: number } | null
  onSync: () => void; onConnect: () => void; onPrepare: () => void; onTry: (agentId: string, origin: HTMLElement) => void; onDone: () => void
}) {
  const t = useText()
  const [at, setAt] = useState(0)
  const [runtimeId, setRuntimeId] = useState<string | null>(preset?.runtimeId ?? null) // nosemgrep: react-props-in-state -- preselects a runtime once; the user can change it
  // Agents Multica already had when the wizard opened, so "ready" means created since then.
  const seenAgents = useRef(new Set(board.agents.map((item) => item.id)))
  useEffect(() => { if (preset) { setRuntimeId(preset.runtimeId); setAt(0) } }, [preset])
  const step = AGENT_STEPS[at]
  const { groups, offline } = runtimeChoices(board)
  const online = groups.flatMap((group) => group.runtimes)
  const picked = online.find((item) => item.id === runtimeId) ?? online[0]
  const suggestion = picked ? agentSuggestion(picked) : null
  // Agent name in words ("demo-macbook（个人电脑）"), not in the device-name format; unlabelled runtimes get the bare name.
  const agentLabel = suggestion && picked ? t.flowB.agentName(suggestion.name, picked.kind === 'unknown' ? null : t.agents.kinds[picked.kind] ?? null) : ''
  const href = picked ? safeUrl(picked.new_agent_url) ?? safeUrl(board.links.new_agent) : null
  const agentsPage = safeUrl(board.links.multica_agents)
  const ready = newAgents(board, seenAgents.current)
  const head = (title: string, hint?: string) => <StepHead id="ms-wiz-b" title={title} hint={hint} meta={t.flowB.meta[step]} needsYou={NEEDS_YOU_STEPS.has(step)} />
  const next = (disabled = false) => <button type="button" className="ms-button ms-button--primary" disabled={disabled} onClick={() => setAt(at + 1)}>{t.wiz.next}</button>
  const where = picked ? t.flowB.runsOn(kindWord(t, picked.kind), suggestion?.description ?? picked.id) : ''

  if (notConnected(board)) return <div className="ms-wizard"><ConnectFirst onConnect={onConnect} /></div> // ⑥
  return <div className="ms-wizard">
    <Stepper label={t.flowB.title} at={at} steps={AGENT_STEPS.map((key) => ({ key, label: t.flowB.steps[key] }))} />
    {at > 0 && <button type="button" className="ms-link" onClick={() => setAt(at - 1)}>← {t.wiz.back}</button>}
    <section key={step} aria-labelledby="ms-wiz-b">
      {step === 'b1' && <>
        {head(t.flowB.b1Title, t.flowB.b1Hint)}
        {groups.length === 0 && <p className="ms-callout ms-callout--warn">{t.flowB.b1None}</p>}
        {groups.map((group) => <fieldset key={group.kind} className="ms-agents-pick"><legend>{t.agents.kinds[group.kind] ?? group.kind}</legend>
          {group.kind === 'unknown' && <details className="ms-agents__naming"><summary>{t.agents.namingTitle}</summary><p>{t.agents.unknownHint}</p></details>}
          {group.runtimes.map((runtime) => <RuntimeOption key={runtime.id} group="agent-runtime" runtime={runtime} checked={picked?.id === runtime.id} onPick={() => setRuntimeId(runtime.id)} />)}
        </fieldset>)}
        {offline.length > 0 && <div className="ms-agents-pick"><p className="ms-result__label">{t.flowB.b1OfflineTitle}</p>
          {offline.map((runtime) => <RuntimeOption key={runtime.id} group="agent-runtime-offline" runtime={runtime} checked={false} onPick={() => undefined} />)}</div>}
        <div className="ms-actions">{next(!picked)}<button type="button" className={groups.length ? 'ms-button' : 'ms-button ms-button--primary'} onClick={onPrepare}>{t.flowB.b1Prepare}</button></div>
      </>}

      {step === 'b2' && picked && suggestion && <>
        {head(t.flowB.b2Title, t.flowB.b2Hint)}
        <dl className="ms-facts">
          <div className="ms-fact"><dt>{t.flowB.fields.name}</dt><dd><code>{agentLabel}</code><CopyButton value={agentLabel} /></dd></div>
          <div className="ms-fact"><dt>{t.flowB.fields.description}</dt><dd>{where}<CopyButton value={where} /></dd></div>
          <div className="ms-fact"><dt>{t.flowB.fields.executor}</dt><dd>{suggestion.executor || '—'} · {suggestion.model ?? t.flowB.defaultModel}</dd></div>
          <div className="ms-fact"><dt>{t.flowB.fields.runtime}</dt><dd>{picked.name || picked.id}</dd></div>
          <div className="ms-fact"><dt>{t.flowB.fields.visibility}</dt><dd>{t.flowB.private}</dd></div>
          <div className="ms-fact"><dt>{t.flowB.fields.share}</dt><dd>{t.flowB.shareNone}</dd></div>
        </dl>
        <div className="ms-actions">{next()}</div>
      </>}

      {step === 'b3' && picked && <>
        {head(t.flowB.b3Title, t.flowB.b3Hint)}
        {/* B3 opens runtime.new_agent_url as is (Multica's /<slug>/agents/new?runtime=<id>); without one, say why first. */}
        {!href && <NoLinkNote board={board} busy={busy} onSync={onSync} onConnect={onConnect} />}
        <div className="ms-actions">
          {href && <a className="ms-button ms-button--primary" href={href} target="_blank" rel="noopener noreferrer">{t.flowB.b3Open}</a>}
          <button type="button" className="ms-button" onClick={() => setAt(at + 1)}>{t.flowB.b3Done}</button>
        </div>
        {href && <small className="ms-muted">{t.flowB.b3Prefill}</small>}
      </>}

      {step === 'b4' && <>
        {head(t.flowB.b4Title)}
        {ready.length ? <ul className="ms-agent-list">{ready.map((agent) => <li key={agent.id}>
          <span className="ms-avatar" aria-hidden="true">{initialOf(agent.name)}</span>
          <span><strong>{agent.name}<span className="ms-badge" data-tone="ok">{t.flowB.b4Ready}</span></strong><small><RuntimeChip runtime={agent.runtime} /></small></span>
          <button type="button" className="ms-button ms-button--primary ms-button--small" onClick={(event) => onTry(agent.id, event.currentTarget)}>{t.flowB.b4Try}</button>
        </li>)}</ul> : <p className="ms-callout ms-wizard__wait" role="status"><span className="ms-dot" data-tone="run" aria-hidden="true" />{t.flowB.b4Waiting}</p>}
        <div className="ms-actions"><button type="button" className="ms-button" onClick={() => setAt(at + 1)}>{t.wiz.next}</button><button type="button" className="ms-button" disabled={busy} onClick={onSync}>{t.wiz.syncNow}</button></div>
      </>}

      {step === 'b5' && <>
        {head(t.flowB.b5Title, t.flowB.b5Hint)}
        {/* B5 opens the new agent's own settings page in Multica (agents[].settings_url); without one, the agents list. */}
        {ready.some((agent) => safeUrl(agent.settings_url)) ? <ul className="ms-agent-list">{ready.filter((agent) => safeUrl(agent.settings_url)).map((agent) => <li key={agent.id}>
          <span className="ms-avatar" aria-hidden="true">{initialOf(agent.name)}</span><span><strong>{agent.name}</strong></span>
          <a className="ms-button ms-button--small" href={safeUrl(agent.settings_url)!} target="_blank" rel="noopener noreferrer">{t.flowB.b5Settings}</a>
        </li>)}</ul> : !agentsPage && <NoLinkNote board={board} busy={busy} onSync={onSync} onConnect={onConnect} />}
        <div className="ms-actions">
          {agentsPage && !ready.some((agent) => safeUrl(agent.settings_url)) && <a className="ms-button" href={agentsPage} target="_blank" rel="noopener noreferrer">{t.flowB.b5Open}</a>}
          <button type="button" className="ms-button ms-button--primary" onClick={onDone}>{t.flowB.b5Done}</button>
        </div>
      </>}
    </section>
  </div>
}
