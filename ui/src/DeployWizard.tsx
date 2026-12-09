// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { LOOPBACK_URL } from './cfnGuide'
import { CopyButton } from './Detail'
import {
  cleanupCommand, COMMON_STEPS, defaultValues, finishValues, FLOW_STEPS, inertSiblings, isMulticaFlow, loadCommon, loadProgress, nextIndex,
  saveCommon, saveProgress, stagesOf, stepProblems, stepView, stepWarnings, storeKey,
  type CommandBlock, type CommonProgress, type CommonStep, type FieldId, type FileBlock, type FlowId, type StepDef, type StepId, type Values,
} from './wizardPlan'
import { PRIVATE_WEB, SMTP_PORTS } from './fromZeroPlan'
import { useText } from './i18n'
import { CloseIcon } from './Shared'

// The deploy wizard as a full-page dialog over the app (OPEN_QUESTIONS 1-5 as recommended): one thing per
// screen, the stage bar on top, "All steps" to jump anywhere, progress kept on this computer. "I've done this step"
// only records progress; a form step's "Next" waits for valid values, a command step's never does (the app can't see
// the user's terminal). Nothing here calls AWS: it shows commands and links only.

export type WizardResult = ReturnType<typeof finishValues>
type Screen = 'resume' | 'step' | 'finish' | 'cleanup'

const read = (key: string): string | null => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key: string, value: string | null) => {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value) } catch { /* private mode: kept for this visit only */ }
}

function download(file: FileBlock) {
  const url = URL.createObjectURL(new Blob([file.content], { type: 'application/json' }))
  const link = document.createElement('a'); link.href = url; link.download = file.name; link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Command({ item, label }: { item: CommandBlock; label: string }) {
  const t = useText()
  return <div className="ms-dw__cmd">
    <div className="ms-dw__cmdhead"><small>{label}{item.dir && <> · {t.dw.runIn(item.dir)}</>}</small><CopyButton value={item.command} /></div>
    <pre><code>{item.command}</code></pre>
  </div>
}

export function DeployWizard({ flow, seed, onClose, onFinish, onSwitch }: {
  flow: FlowId
  /** The current connection, prefilled into a runtime flow. */
  seed?: { multicaUrl?: string | null; workspaceId?: string | null }
  onClose: () => void
  onFinish: (result: WizardResult) => void
  /** "Set up Multica · public" from a runtime flow whose Multica is only reachable on this computer. */
  onSwitch?: (flow: FlowId) => void
}) {
  const t = useText()
  const d = t.dw
  const steps = FLOW_STEPS[flow]
  const saved = useMemo(() => loadProgress(flow, read(storeKey(flow))), [flow])
  const [common, setCommon] = useState<CommonProgress>(() => loadCommon(read(storeKey('common'))))
  const [values, setValues] = useState<Values>(() => ({ ...defaultValues(flow, seed), ...common.values, ...saved?.values })) // nosemgrep: react-props-in-state -- seeds the form once; the user edits it from there
  const [at, setAt] = useState(() => Math.max(0, steps.findIndex((item) => item.id === saved?.at)))
  const [done, setDone] = useState<Set<StepId>>(() => new Set(saved?.done ?? []))
  const [screen, setScreen] = useState<Screen>(saved && saved.at !== steps[0].id ? 'resume' : 'step')
  const [panel, setPanel] = useState(false)
  const root = useRef<HTMLDivElement | null>(null)
  const box = useRef<HTMLDivElement | null>(null)
  const heading = useRef<HTMLHeadingElement | null>(null)
  const panelButton = useRef<HTMLButtonElement | null>(null)
  const item = steps[Math.min(at, steps.length - 1)]

  useEffect(() => { write(storeKey(flow), saveProgress(flow, { at: item.id, done: [...done], values })) }, [flow, item.id, done, values])
  useEffect(() => { write(storeKey('common'), saveCommon(common)) }, [common])
  useEffect(() => { heading.current?.focus({ preventScroll: true }); box.current?.querySelector('.ms-dw__main')?.scrollTo?.({ top: 0 }) }, [at, screen])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('.ms-dialog')) return
      event.preventDefault()
      if (panel) { setPanel(false); panelButton.current?.focus() } else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, panel])
  // Modal: while the wizard is open, the rest of the app (its siblings) takes no focus, clicks or screen-reader reading.
  // The toast region stays live (inertSiblings), so a toast raised meanwhile is still read.
  useEffect(() => {
    const self = root.current
    const others = self?.parentElement
      ? inertSiblings([...self.parentElement.children].filter((el): el is HTMLElement => el instanceof HTMLElement && !el.inert), self)
      : []
    for (const el of others) el.inert = true
    return () => { for (const el of others) el.inert = false }
  }, [])
  // Keep Tab inside the dialog (it is modal: the app behind it is covered).
  const trap = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab' || !box.current) return
    const focusable = [...box.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), summary, [tabindex="0"]')].filter((el) => el.offsetParent !== null)
    if (!focusable.length) return
    const first = focusable[0], last = focusable[focusable.length - 1]
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }

  const set = (key: FieldId, value: string) => setValues((old) => ({ ...old, [key]: value }))
  const problems = stepProblems(flow, item, values)
  const warnings = stepWarnings(item, values)
  const blocked = Object.keys(problems).length > 0
  const view = stepView(flow, item.id, values)
  const runtime = !isMulticaFlow(flow)
  const loopback = runtime && LOOPBACK_URL.test((seed?.multicaUrl ?? '').trim())
  const titleOf = (step: StepDef) => (step.id === 'rC' ? d.titles.rC(d.titles.machine[flow]) : d.steps[step.id].title)
  const commonDoneElsewhere = (step: StepDef) => step.common && common.done[step.id as CommonStep] && common.done[step.id as CommonStep] !== flow ? common.done[step.id as CommonStep]! : null
  const isDone = (step: StepDef) => done.has(step.id) || Boolean(step.common && common.done[step.id as CommonStep])
  const fieldWords = (key: FieldId) => {
    const map: Partial<Record<FieldId, string>> = runtime
      ? { deploymentName: 'rDeploymentName', instanceType: flow === 'agentcore' ? 'bridgeInstanceType' : 'rInstanceType', region: 'rRegion', account: 'rAccount' }
      : {}
    return d.fields[map[key] ?? key]
  }
  const markDone = (id: StepId, on: boolean) => {
    setDone((old) => { const next = new Set(old); if (on) next.add(id); else next.delete(id); return next })
    if ((COMMON_STEPS as readonly string[]).includes(id)) setCommon((old) => {
      const next: CommonProgress = { done: { ...old.done }, values: { profile: values.profile, region: values.region, account: values.account } }
      if (on) next.done[id as CommonStep] = flow; else delete next.done[id as CommonStep]
      return next
    })
  }
  const go = (index: number) => {
    // jumping to the step already shown changes nothing the heading effect watches, and the clicked button unmounts with
    // the panel: put focus on the heading here so it doesn't fall to <body>
    if (screen === 'step' && index === at) heading.current?.focus({ preventScroll: true })
    setPanel(false); setScreen('step'); setAt(index)
  }
  const next = () => {
    if (item.fields) markDone(item.id, true) // a form step is done once its values pass
    const index = nextIndex(flow, at, values, common)
    if (index >= steps.length) { setScreen('finish'); setPanel(false) } else go(index)
  }
  const restart = () => {
    write(storeKey(flow), null)
    setValues({ ...defaultValues(flow, seed), ...common.values }); setDone(new Set()); setAt(0); setScreen('step')
  }

  const field = (key: FieldId) => {
    const words = fieldWords(key)
    const id = `ms-dw-${key}`
    const problem = problems[key]
    const shown = problem && problem !== 'missing' && (values[key] ?? '') !== '' ? d.problems[problem] ?? problem : null
    if (key === 'noWafOk') {
      if ((values.allowedCidrs ?? '').trim()) return null
      return <div key={key} className="ms-callout ms-callout--warn"><label className="ms-dw__check"><input type="checkbox" checked={values.noWafOk === 'yes'} onChange={(event) => set('noWafOk', event.target.checked ? 'yes' : '')} /><span>{d.noWafAccept}</span></label></div>
    }
    if (key === 'entry') return <div key={key} className="ms-choice" role="radiogroup" aria-label={words.label}>
      {(['https', 'alb'] as const).map((value) => <label key={value} data-checked={values.entry === value}>
        <input type="radio" name="ms-dw-entry" checked={values.entry === value} onChange={() => set('entry', value)} /><span><strong>{value === 'https' ? d.entryHttps : d.entryAlb}</strong><small>{value === 'https' ? words.help : d.fields.apiSgId.help}</small></span>
      </label>)}
    </div>
    if ((key === 'apiSgId' || key === 'apiPort') && values.entry !== 'alb') return null
    const warn = warnings[key] === 'arm' ? d.armWarning : null
    return <label key={key} htmlFor={id}><span>{words.label}</span>
      {key === 'smtpPort'
        ? <select id={id} value={values.smtpPort ?? ''} onChange={(event) => set(key, event.target.value)}>{SMTP_PORTS.map((port) => <option key={port}>{port}</option>)}</select>
        : <input id={id} value={values[key] ?? ''} onChange={(event) => set(key, event.target.value)} spellCheck={false} autoComplete="off"
            aria-invalid={Boolean(shown) || undefined} aria-describedby={`${id}-help`} />}
      <small id={`${id}-help`} data-warn={Boolean(shown || warn) || undefined}>{shown ?? warn ?? words.help}</small>
    </label>
  }

  const stage = (name: string) => d.stages[name] ?? name
  const stages = stagesOf(flow)
  const finished = screen === 'finish'
  const bar = <div className="ms-dw__bar" aria-hidden="true">{stages.map((name) => {
    const inStage = steps.map((step, index) => ({ step, index })).filter(({ step }) => step.stage === name)
    const passed = finished ? inStage.length : inStage.filter(({ index }) => index < at).length
    const share = inStage.length ? passed / inStage.length : finished ? 1 : 0
    const current = !finished && screen === 'step' && item.stage === name
    return <span key={name} className="ms-dw__seg" data-current={current || undefined}><span className="ms-dw__fill" style={{ width: `${Math.round(share * 100)}%` }} /><small>{stage(name)}</small></span>
  })}</div>

  const errorsBlock = (list: readonly string[]) => <details className="ms-more ms-dw__errors"><summary>{d.blocks.errors}</summary>
    <ul>{list.map((line) => <li key={line}>{line}</li>)}<li>{d.stillStuck}</li></ul></details>

  const blocks = (): ReactNode => {
    const words = d.steps[item.id]
    const elsewhere = commonDoneElsewhere(item)
    return <>
      {elsewhere && <p className="ms-callout" role="status">✓ {d.doneElsewhere(d.flows[elsewhere].title)}</p>}
      <section className="ms-dw__block"><h4>{d.blocks.what}</h4>
        <p>{words.what}</p>
        {item.id === 'what' && <ul className="ms-dw__list">{d.creates[flow].map((line) => <li key={line}>{line}</li>)}</ul>}
        {item.id === 'what' && flow === 'private' && <p className="ms-callout ms-callout--warn">{d.privateLimit}</p>}
        {item.id === 'what' && flow === 'agentcore' && <><p className="ms-callout">{t.flowA.agentcoreSoon}</p><p className="ms-callout ms-callout--warn">{d.agentcoreUnsupported}</p></>}
        {item.id === 'what' && loopback && <div className="ms-callout ms-callout--warn"><p>{d.loopbackNote}</p>
          {onSwitch && <div className="ms-actions"><button type="button" className="ms-button" onClick={() => onSwitch('public')}>{d.publicFirst} →</button></div>}</div>}
        {item.id === 'mLogin' && <p className="ms-dw__fact"><span>{d.webLabel}</span> <code>{flow === 'public' ? `https://${(values.domainName ?? '').trim() || 'multica.example.com'}` : PRIVATE_WEB}</code></p>}
        {item.id === 'rNames' && <p className="ms-dw__fact"><span>{t.flowA.fields.name}</span> <code>{(finishValues(flow, values) as { device: string }).device}</code></p>}
      </section>
      {item.fields && <section className="ms-dw__block"><h4>{d.blocks.fill}</h4><div className="ms-form ms-dw__form">{item.fields.map(field)}</div></section>}
      {(view.commands.length > 0 || view.links.length > 0) && <section className="ms-dw__block"><h4>{view.commands.length ? d.blocks.run : d.blocks.open}</h4>
        {view.commands.map((cmd) => <Command key={cmd.key} item={cmd} label={d.cmd[cmd.key] ?? cmd.key} />)}
        {view.links.length > 0 && <div className="ms-actions">{view.links.map((link) => <a key={link.key} className="ms-button" href={link.url} target="_blank" rel="noopener noreferrer">{d.links[link.key] ?? link.key}</a>)}</div>}
        {view.folded && <details className="ms-more"><summary>{d.cmd.deployAll}</summary>{view.folded.map((cmd) => <Command key={cmd.key} item={cmd} label={d.cmd[cmd.key] ?? cmd.key} />)}</details>}
      </section>}
      {view.file && <section className="ms-dw__block"><h4>{d.blocks.file}: {view.file.name}</h4>
        <pre className="ms-dw__file" aria-label={view.file.name}><code>{view.file.content}</code></pre>
        <div className="ms-actions"><button type="button" className="ms-button" onClick={() => download(view.file!)}>{d.download} {view.file.name}</button><CopyButton value={view.file.content} label={d.copyFile} /></div>
      </section>}
      <section className="ms-dw__block"><h4>{d.blocks.check}</h4><p>{words.check}</p></section>
      {errorsBlock([...words.errors, ...(words.errorsByFlow?.[flow] ?? [])])}
    </>
  }

  const allCommands = (): CommandBlock[] => {
    const out: CommandBlock[] = []
    for (const step of steps) { const v = stepView(flow, step.id, values); out.push(...v.commands, ...(v.folded ?? [])) }
    out.push(cleanupCommand(flow, values))
    return out.filter((cmd, index) => out.findIndex((other) => other.command === cmd.command) === index)
  }

  const result = finishValues(flow, values)
  const body = (): ReactNode => {
    if (screen === 'resume') return <section className="ms-dw__screen">
      <h3 ref={heading} tabIndex={-1} className="ms-dw__title">{d.resumeTitle(at + 1, titleOf(item))}</h3>
      <div className="ms-actions"><button type="button" className="ms-button ms-button--primary" onClick={() => setScreen('step')}>{d.resume}</button><button type="button" className="ms-button" onClick={restart}>{d.restart}</button></div>
      <p className="ms-muted">{d.restartNote}</p><p className="ms-muted">{d.savedNote}</p>
    </section>
    if (screen === 'cleanup') return <section className="ms-dw__screen">
      <h3 ref={heading} tabIndex={-1} className="ms-dw__title">{d.cleanupTitle}</h3>
      <p>{runtime ? d.cleanupWhat.runtime : d.cleanupWhat.multica}</p>
      <Command item={cleanupCommand(flow, values)} label={d.cmd.cleanup} />
      <div className="ms-actions"><button type="button" className="ms-button" onClick={() => setScreen('step')}>← {titleOf(item)}</button></div>
    </section>
    if (screen === 'finish') {
      const pub = flow === 'public'
      return <section className="ms-dw__screen">
        <h3 ref={heading} tabIndex={-1} className="ms-dw__title">{d.finishTitle}</h3>
        {'device' in result ? <>
          <p>{d.finishRuntime(result.device)}</p>
          {flow === 'agentcore' && <p className="ms-callout ms-callout--warn">{d.agentcoreUnsupported}</p>}
          <div className="ms-actions"><button type="button" className="ms-button ms-button--primary" onClick={() => onFinish(result)}>{d.backToAgents}</button></div>
        </> : <>
          <p>{d.finishMultica}</p>
          <dl className="ms-facts">
            <div className="ms-fact"><dt>{d.urlLabel}</dt><dd><code>{result.multicaUrl}</code></dd></div>
            <div className="ms-fact"><dt>{d.webLabel}</dt><dd><code>{result.webUrl}</code></dd></div>
            <div className="ms-fact"><dt>{d.workspaceLabel}</dt><dd><code>{result.workspaceId || '—'}</code></dd></div>
          </dl>
          <div className="ms-actions"><button type="button" className="ms-button ms-button--primary" onClick={() => onFinish(result)}>{d.fill}</button></div>
          <details className="ms-more"><summary>{d.launchChecklist.title}</summary><ul className="ms-dw__list">{[...d.launchChecklist.common, ...(pub ? d.launchChecklist.public : [])].map((line) => <li key={line}>{line}</li>)}</ul></details>
          <details className="ms-more"><summary>{d.securityChecklist.title}</summary><ul className="ms-dw__list">{[...d.securityChecklist.common, ...(pub ? d.securityChecklist.public : [])].map((line) => <li key={line}>{line}</li>)}</ul></details>
        </>}
        <details className="ms-more"><summary>{d.allCommands}</summary>{allCommands().map((cmd) => <Command key={cmd.command} item={cmd} label={d.cmd[cmd.key] ?? cmd.key} />)}</details>
        <details className="ms-more"><summary>{d.cleanupTitle}</summary><p className="ms-muted">{runtime ? d.cleanupWhat.runtime : d.cleanupWhat.multica}</p><Command item={cleanupCommand(flow, values)} label={d.cmd.cleanup} /></details>
      </section>
    }
    return <section className="ms-dw__screen" aria-labelledby="ms-dw-step-title">
      <p className="ms-dw__where"><span className="ms-badge">{d.where[item.where]}</span></p>
      <h3 id="ms-dw-step-title" ref={heading} tabIndex={-1} className="ms-dw__title">{titleOf(item)}</h3>
      {blocks()}
    </section>
  }

  const missing = Object.keys(problems).map((key) => fieldWords(key as FieldId).label)
  const counter = finished ? d.finishTitle : screen === 'cleanup' ? d.cleanupItem : d.stepOf(at + 1, steps.length, stage(item.stage))
  return <div ref={root} className="ms-dw" role="presentation">
    <div ref={box} className="ms-dw__box" role="dialog" aria-modal="true" aria-labelledby="ms-dw-title" aria-describedby="ms-dw-counter" onKeyDown={trap}>
      <header className="ms-dw__head">
        <div className="ms-dw__headline">
          <h2 id="ms-dw-title">{d.flows[flow].title}</h2>
          <p id="ms-dw-counter" className="ms-dw__counter" aria-live="polite">{counter}</p>
        </div>
        <button type="button" className="ms-button ms-button--small" aria-expanded={panel} aria-controls="ms-dw-panel" ref={panelButton} onClick={() => setPanel(!panel)}>{d.allSteps}</button>
        <button type="button" className="ms-icon-button" onClick={onClose} aria-label={d.close}><CloseIcon /></button>
      </header>
      <div className="ms-dw__progress" role="progressbar" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={finished ? steps.length : at + 1} aria-valuetext={counter}>{bar}</div>
      <div className="ms-dw__layout">
        <main className="ms-dw__main">{body()}</main>
        {panel && <nav id="ms-dw-panel" className="ms-dw__panel" aria-label={d.allStepsTitle}>
          <p className="ms-result__label">{d.allStepsTitle}</p>
          <ol>{steps.map((step, index) => <li key={step.id}>
            <button type="button" className="ms-dw__jump" data-state={screen === 'step' && index === at ? 'now' : isDone(step) ? 'done' : 'later'} aria-current={screen === 'step' && index === at ? 'step' : undefined} onClick={() => go(index)}>
              <span className="ms-dw__n" aria-hidden="true">{isDone(step) ? '✓' : index + 1}</span><span>{titleOf(step)}</span><span className="ms-sr">{isDone(step) ? ` (${d.markDone})` : ''}</span>
            </button></li>)}</ol>
          <button type="button" className="ms-dw__jump ms-dw__jump--cleanup" onClick={() => { setPanel(false); setScreen('cleanup') }}>{d.cleanupItem}</button>
        </nav>}
      </div>
      {screen === 'step' && <footer className="ms-dw__foot">
        <button type="button" className="ms-button" disabled={at === 0} onClick={() => go(at - 1)}>{d.back}</button>
        {item.fields ? <span className="ms-dw__why" role="status">{blocked ? d.fixFirst(missing) : ''}</span>
          : <label className="ms-dw__check"><input type="checkbox" checked={done.has(item.id) || Boolean(item.common && common.done[item.id as CommonStep])} onChange={(event) => markDone(item.id, event.target.checked)} /><span>{d.markDone}</span></label>}
        <button type="button" className="ms-button ms-button--primary" disabled={blocked} onClick={next}>{at === steps.length - 1 ? d.finish : d.next} →</button>
      </footer>}
    </div>
  </div>
}
