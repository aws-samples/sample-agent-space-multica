// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import { createRoot } from 'react-dom/client'
import App from '@app/App.tsx'

const params = new URLSearchParams(location.search)
document.documentElement.dataset.theme = params.get('theme') || 'light'
if (params.get('narrow')) document.documentElement.dataset.narrow = '1'
// ?w=420 pins the app to that width: headless Chrome's window is never narrower than 500px, so a 420 screenshot of a
// 500px window is a crop, not a 420px layout. With ?w the app itself is 420 wide and the crop shows all of it.
if (params.get('w')) { const root = document.getElementById('root')!; root.style.flex = `0 0 ${Number(params.get('w'))}px`; root.style.width = `${Number(params.get('w'))}px` }
// ?guide=0 starts with the first-run guide already dismissed, so board screenshots show the board
if (params.get('guide') === '0') localStorage.setItem('agent-space-multica.guide-dismissed', '[]')
// ?every=N picks that interval in the sync dropdown and records what the page and the backend then say
if (params.get('every')) window.setTimeout(() => {
  const select = document.querySelector<HTMLSelectElement>('.ms-syncbar select')
  if (select) { const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!; setter.call(select, params.get('every')); select.dispatchEvent(new Event('change', { bubbles: true })) }
  window.setTimeout(async () => {
    const saved = await (await fetch('/apps/agent-space-multica/api/settings')).json()
    document.title = `select=${select?.value} backend=${saved.sync_interval_s} toast=${document.querySelector('.ms-toast')?.textContent ?? 'none'}`
  }, 800)
}, 900)
// ?syncnow=1 presses "Sync now" and records whether the button showed the in-progress state
if (params.get('syncnow')) window.setTimeout(() => {
  const button = [...document.querySelectorAll<HTMLButtonElement>('.ms-syncbar button')][0]
  button?.click()
  // Sample the button while the request is in flight: it should show "Syncing…" and refuse a second press, then come back.
  const seen: string[] = []
  const sample = window.setInterval(() => { const label = `${button?.disabled}:${button?.textContent}`; if (seen.at(-1) !== label) seen.push(label) }, 20)
  button?.click() // a second press while syncing must be ignored
  window.setTimeout(() => { window.clearInterval(sample); document.title = `states=${seen.join(' > ')}` }, 1500)
}, 900)
// ?wizard=<flow> opens the deploy wizard (App reads it). With &wat=<step id> the harness first keeps example values and
// that step as saved progress, then presses "Continue", so a screenshot shows that step filled in. &wpanel=1 also opens
// "All steps"; &wfinish=1 presses Next once more (on the last step: the finish screen); &wfill=1 then fills the connect form.
// &wreset=1 forgets any saved wizard progress first (a fresh start).
if (params.get('wreset')) for (const key of Object.keys(localStorage)) if (key.startsWith('agent-space-multica.wizard.')) localStorage.removeItem(key)
if (params.get('wizard') && params.get('wat')) {
  const flow = params.get('wizard')!
  const at = params.get('wat')!
  const multica = { deploymentName: 'demo', adminEmail: 'you@example.com', instanceType: 't3.medium', domainName: 'multica.example.com',
    certificateArn: 'arn:aws:acm:us-west-2:123456789012:certificate/00000000-0000-0000-0000-000000000000', allowedCidrs: '203.0.113.0/24',
    smtpPort: '587', instanceId: 'i-0123456789ab', workspaceId: '00000000-0000-4000-8000-000000000000' }
  const runtime = { deploymentName: 'demo', purpose: 'main', ownerTag: 'platform-team', multicaServerUrl: 'https://multica.example.com',
    workspaceId: '00000000-0000-4000-8000-000000000000', sharedWith: 'none', modelId: 'us.anthropic.claude-sonnet-4-6', foundationModelId: 'anthropic.claude-sonnet-4-6',
    vpcId: 'vpc-0123456789abcdef0', subnetId: 'subnet-0123456789abcdef0', vpcDnsCidr: '10.0.0.2/32', entry: 'https', apiPort: '80', instanceType: flow === 'agentcore' ? 't3.small' : 't3.medium' }
  const common = { profile: 'my-test-account', region: flow === 'private' || flow === 'public' ? 'us-west-2' : 'us-east-1', account: '123456789012' }
  const values = { ...common, ...(flow === 'private' || flow === 'public' ? multica : runtime), ...(params.get('wtype') ? { instanceType: params.get('wtype')! } : {}) }
  const order = (params.get('wdone') || '').split(',').filter(Boolean)
  localStorage.setItem(`agent-space-multica.wizard.${flow}`, JSON.stringify({ at, done: order, values }))
  localStorage.setItem('agent-space-multica.wizard.common', JSON.stringify({ done: { c1: flow, c2: flow, c3: flow }, values: common }))
  window.setTimeout(() => document.querySelector<HTMLElement>('.ms-dw .ms-button--primary')?.click(), 900)
  if (params.get('wpanel')) window.setTimeout(() => document.querySelector<HTMLElement>('.ms-dw__head .ms-button')?.click(), 1100)
  if (params.get('wfinish')) window.setTimeout(() => document.querySelector<HTMLElement>('.ms-dw__foot .ms-button--primary')?.click(), 1100)
  // &wfill=1 (with wfinish on a Multica flow's last step) then presses "Fill in the connect form"
  if (params.get('wfill')) window.setTimeout(() => document.querySelector<HTMLElement>('.ms-dw .ms-button--primary')?.click(), 1400)
}
createRoot(document.getElementById('root')!).render(<App />)

// Review helpers: ?open=N opens the N-th card, ?launch=1 the handoff drawer, ?connect=1 the connection drawer,
// ?agents=1 the Agents tab, ?prepare=open|0|1|2 the "prepare a runtime" wizard (and picks runner / computer / AgentCore),
// ?newagent=1 the "new agent" wizard, ?ask=N presses the N-th "waiting for you" primary button, ?flow=1 runs a round trip.
const click = (selector: string, index = 0) => (document.querySelectorAll<HTMLElement>(selector)[index])?.click()
const key = (name: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key: name }))
window.setTimeout(() => {
  if (params.get('open')) click('.ms-tcard__main', Number(params.get('open')))
  if (params.get('launch')) click('.ms-topbar__launch')
  if (params.get('connect')) click('.ms-pill')
  if (params.get('agents')) click('.ms-tab', 1)
  if (params.get('ask')) click('.ms-needs__actions .ms-button--primary', Number(params.get('ask')))
  if (params.get('prepare') || params.get('newagent')) { click('.ms-tab', 1); window.setTimeout(() => click('.ms-section-head button.ms-button', params.get('prepare') ? 0 : 1), 150) }
}, 700)
window.setTimeout(() => { const pick = params.get('prepare'); if (pick && pick !== 'open') click('.ms-drawer:not([hidden]) .ms-path--choice', Number(pick)) }, 1100)
// ?next=N then presses the open wizard's primary button N times: from 1.5 s, or from 11.5 s with ?s=grow (after the board has grown)
const wizardButtons = () => [...document.querySelectorAll<HTMLButtonElement>('.ms-drawer:not([hidden]) .ms-wizard .ms-actions button.ms-button')].filter((item) => !item.disabled)
const nexts = Number(params.get('next') || 0)
const start = params.get('s') === 'grow' ? 11_500 : 1500
for (let index = 0; index < nexts; index += 1) {
  window.setTimeout(() => { const buttons = wizardButtons(); (buttons.find((item) => item.classList.contains('ms-button--primary')) ?? buttons[0])?.click() }, start + index * 400)
}
// ?build=1 (flow A, after next reaches A8) presses "build an agent on it" and records the runtime flow B preselected
if (params.get('build')) window.setTimeout(() => {
  window.setTimeout(() => { document.title = `agent-wizard-open=${Boolean(document.querySelector('.ms-drawer:not([hidden]) #ms-agent-title'))} preselected-runtime=${document.querySelector<HTMLInputElement>('.ms-drawer:not([hidden]) input[name=agent-runtime]:checked')?.closest('label')?.querySelector('strong')?.textContent ?? 'none'}` }, 300)
}, start + nexts * 400 + 200)
// ?try=1 (flow B, after next reaches B4) presses "hand it a small step" and records which agent the handoff form preselected
if (params.get('try')) window.setTimeout(() => {
  click('.ms-drawer:not([hidden]) .ms-wizard .ms-agent-list .ms-button--primary')
  window.setTimeout(() => { document.title = `launch-open=${Boolean(document.querySelector('#ms-launch-title'))} preselected=${document.querySelector<HTMLInputElement>('input[name=agent]:checked')?.value ?? 'none'}` }, 300)
}, start + nexts * 400 + 200)
if (params.get('flow')) {
  const notes: string[] = []
  const note = (text: string) => { notes.push(text); document.title = notes.join(' | ') }
  window.setTimeout(() => { click('.ms-pill') }, 700)
  window.setTimeout(() => {
    const input = document.querySelector<HTMLInputElement>('.ms-drawer:not([hidden]) input')
    note(`connect-open=${Boolean(input)}`)
    key('Escape')
  }, 1000)
  window.setTimeout(() => { note(`back-on-desk=${!document.querySelector('.ms-drawer:not([hidden])') && Boolean(document.querySelector('.ms-columns'))}`); click('.ms-tcard__main', 4) }, 1300)
  window.setTimeout(() => { note(`task-drawer=${document.querySelector('#ms-detail-title')?.textContent}`); key('Escape') }, 1700)
  window.setTimeout(() => { note(`focus-back=${document.activeElement?.classList.contains('ms-tcard__main')}`); click('.ms-needs__actions .ms-button--primary', 1) }, 2100)
  window.setTimeout(() => { note(`confirm-from-list-opens=${document.querySelector('#ms-detail-title')?.textContent}`); click('.ms-detail__actions .ms-button--primary') }, 2500)
  window.setTimeout(() => { note(`dialog=${document.querySelector('#ms-dialog-title')?.textContent}`); key('Escape') }, 2900)
  window.setTimeout(() => { note(`dialog-closed=${!document.querySelector('.ms-dialog')} drawer-kept=${Boolean(document.querySelector('#ms-detail-title'))}`) }, 3300)
}
// ?crewchat=1 (with ?agents=1) presses the first "Open chat" in the Crew Bots card, if the host offers one
if (params.get('crewchat')) window.setTimeout(() => {
  const button = document.querySelector<HTMLButtonElement>('section[aria-labelledby="ms-crew-title"] button')
  if (button) button.click(); else document.title = 'no-chat-button'
}, 1300)
// ?node=<id> (with ?task=) clicks that step in the detail flow, e.g. node=run:1, to show its details popover
if (params.get('node')) window.setTimeout(() => document.querySelector<HTMLElement>(`[data-lane-node="${CSS.escape(params.get('node')!)}"]`)?.click(), 1500)
// ?esc=1 (with ?task= and ?node=) presses Esc twice: the first closes the step details, the second the drawer
if (params.get('esc')) {
  window.setTimeout(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })), 1900)
  window.setTimeout(() => { document.title = `after-1st: details=${Boolean(document.querySelector('.ms-lanes__detail[data-open="true"]'))} drawer=${Boolean(document.querySelector('#ms-detail-title'))}`; window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) }, 2100)
  window.setTimeout(() => { document.title += ` | after-2nd: drawer=${Boolean(document.querySelector('#ms-detail-title'))}` }, 2400)
}
// ?files=1 (with ?task=) scrolls the drawer to the "Files" block; ?preview=N also opens the N-th file preview there.
if (params.get('files') || params.get('preview')) window.setTimeout(() => {
  const n = params.get('preview')
  if (n !== null) document.querySelectorAll<HTMLButtonElement>('.ms-file .ms-button[aria-expanded]')[Number(n)]?.click()
  window.setTimeout(() => {
    // scroll the drawer's own body only (scrollIntoView would also move the page)
    const body = document.querySelector<HTMLElement>('.ms-drawer:not([hidden]) .ms-drawer__body')
    const files = document.querySelector<HTMLElement>('.ms-files')
    if (body && files) body.scrollTop += files.getBoundingClientRect().top - body.getBoundingClientRect().top - 140
  }, 400)
}, 1500)
// ?measure=1 (with ?task=) writes the flow scroller's widths into the title (layout check)
if (params.get('measure')) window.setTimeout(() => {
  const el = document.querySelector<HTMLElement>('.ms-lanes__scroll'); const canvas = el?.firstElementChild as HTMLElement | null
  const cols = canvas ? getComputedStyle(canvas).gridTemplateColumns : ''
  // first=px of the first step still visible right of the sticky lane names (52px), i.e. not under them
  const first = el && canvas?.querySelector<HTMLElement>('[data-lane-node]')
  const seen = first ? Math.round(first.getBoundingClientRect().right - el.getBoundingClientRect().left - 52) : null
  document.title = `client=${el?.clientWidth} scroll=${el?.scrollWidth} left=${el?.scrollLeft} first=${seen} cols=${cols}`
}, 1500)
// ?measure=1 records the viewport width and every element that sticks out past the app's right edge (narrow review)
if (params.get('measure')) window.setTimeout(() => {
  const app = document.querySelector<HTMLElement>('.ms-app')
  const edge = app?.getBoundingClientRect().right ?? window.innerWidth
  const wide = [...document.querySelectorAll<HTMLElement>('.ms-app *')].filter((el) => el.getBoundingClientRect().right > edge + 1 && el.offsetParent !== null)
    .filter((el) => !wide_parent(el)).slice(0, 8).map((el) => `${el.className || el.tagName}:${Math.round(el.getBoundingClientRect().right)}`)
  function wide_parent(el: HTMLElement) { const p = el.parentElement; return Boolean(p && p.getBoundingClientRect().right > edge + 1 && p !== app) }
  document.title = `inner=${window.innerWidth} app=${Math.round(edge)} main-scroll=${document.querySelector('.ms-main')?.scrollWidth} over=${wide.join(',') || 'none'}`
}, Number(params.get('measure')) > 1 ? Number(params.get('measure')) : 2500)
