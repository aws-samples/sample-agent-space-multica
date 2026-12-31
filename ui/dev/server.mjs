// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// Mock Agent Farm backend for local UI review. Binds 127.0.0.1 only.
// GET /api/board is the backend's own example (backend/tests/fixtures/board.example.json), with live-looking
// times and a longer result text so folding and timing can be reviewed. 0.4.4 (K-10): tasks with two attempts (a rerun,
// an automatic retry) and a Bot task confirmed on the page come from the backend's own example too, never hand-built here. Scenario comes from the x-scenario
// header the mock SDK sends: off | empty | busy | down.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { createHash } from 'node:crypto'
import { deflateSync } from 'node:zlib'

const PORT = Number(process.env.PORT || 4317)
const DIST = process.env.DIST || join(import.meta.dirname, 'dist')
const API = '/apps/agent-space-multica/api'
const FIXTURE = JSON.parse(readFileSync(join(import.meta.dirname, '../../backend/tests/fixtures/board.example.json'), 'utf8'))

const iso = (secondsAgo) => new Date(Date.now() - secondsAgo * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z')
const ELAPSED = { handing_off: 20, queued: 14 * 60, running: 23 * 60, retrying: 41 * 60, stalled: 52 * 60, needs_confirm: 44 * 60, resumed: 3 * 3600 + 5 * 60, failed: 71 * 60, cancelled: 9 * 60 }
const LONG_SUMMARY = `Found the cause: the regression tests for P1 were reusing one session cookie, so they passed or failed depending on order. Each test now gets a fresh browser context.

Changes
- tests/e2e/p1.spec.ts: new context in beforeEach; 14 new cases for the edge paths
- tests/e2e/fixtures.ts: dropped the shared storageState

Checked
- 200 local reruns, 0 failures
- Full suite: 412 passed, 0 failed, 3 skipped (the same 3 as on main)

Not done
- signup.spec.ts has the same pattern; left as is, it hasn't flaked.`

function busy() {
  const board = structuredClone(FIXTURE)
  board.connection.workspace_id = '00000019-0000-4000-8000-000000000019' // a full UUID: the top bar must not show it
  board.connection.last_sync_at = iso(6)
  for (const task of board.tasks) {
    task.elapsed_s = ELAPSED[task.status_code] ?? 60
    task.started_at = iso(task.elapsed_s)
    task.updated_at = iso(Math.min(task.elapsed_s, 90))
    for (const node of task.timeline) if (node.at) node.at = iso(Math.max(5, task.elapsed_s - 30))
    // attempts too, so a run node's time matches the task's age (the fixture's own dates are days old)
    for (const attempt of task.attempts ?? []) {
      if (attempt.started_at) attempt.started_at = iso(Math.max(5, task.elapsed_s - 40))
      if (attempt.completed_at) attempt.completed_at = iso(Math.max(5, Math.min(task.elapsed_s - 60, 90)))
    }
    // only the commit-check task gets the long text; the 0.4.1 examples (files, text only, no structured result) keep the fixture's own
    if (task.status_code === 'needs_confirm' && task.status_detail?.reason_code === 'commit_unverified') { task.result.summary = LONG_SUMMARY; task.result.truncated = false }
    // resumed: the agent left no text, as in the user's screenshot. A page confirm (local_ref manual:<time>) gets a live-looking
    // time; a Bot's own confirm keeps its ref (0.4.6, #5: rewriting it to manual: made the flow say "you confirmed it here")
    if (task.status_code === 'resumed') {
      task.result = { ...task.result, summary: null, summary_source: null, reason: 'no_text' }
      for (const node of task.timeline) if (node.node === 'resume' && node.note?.startsWith('manual:')) node.note = `manual:${iso(120)}`
    }
  }
  withFiles(board)
  board.agents[1] = { ...board.agents[1], name: board.agents[1].name || 'cloud-builder' }
  board.observed_at = iso(0)
  return board
}

// Files (0.4.1). The fixture's files_verified task has deck.pptx; the mock adds a notes.md and a chart.png next to it
// so text and image previews can be reviewed, and a still-downloading file to the task with rejected files.
// Every file the board lists as downloaded is served by the artifacts route below.
const ARTIFACTS = new Map()
function chartPng() {
  // a 96x48 PNG drawn here: three bars on a light ground (zlib + crc32, no image library)
  const w = 96, h = 48, rows = []
  for (let y = 0; y < h; y++) {
    const row = [0]
    for (let x = 0; x < w; x++) {
      const bar = [[10, 30, 20], [40, 60, 8], [70, 90, 28]].find(([a, b]) => x >= a && x < b)
      row.push(...(bar && y >= bar[2] ? [16, 120, 96] : [238, 242, 240]))
    }
    rows.push(...row)
  }
  const crc = (buf) => { let c = ~0; for (const byte of buf) { c ^= byte; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)) } return ~c >>> 0 }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type), data]); const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body)); return Buffer.concat([len, body, sum]) }
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.from(rows))), chunk('IEND', Buffer.alloc(0))])
}
function withFiles(board) {
  const verified = board.tasks.find((task) => task.status_detail?.reason_code === 'files_verified')
  const rejected = board.tasks.find((task) => task.status_detail?.reason_code === 'artifact_rejected')
  if (verified) {
    const taskId = verified.result.files[0]?.href?.split('/').slice(-2, -1)[0] ?? 'task'
    const notes = Buffer.from('# Quarterly deck\n\n- 5 slides: summary, revenue, pipeline, risks, asks\n- Charts are in chart.png\n- <b>tags stay text</b>\n', 'utf8')
    const png = chartPng()
    const add = (name, bytes) => {
      ARTIFACTS.set(`${taskId}/${name}`, bytes)
      return { name, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), local_path: `<app-data-dir>/artifacts/${taskId}/${name}`, attachment_id: `att-mock-${name}`, status: 'downloaded', reason_code: null, href: `${API}/artifacts/${taskId}/${name}` } // nosemgrep: html-in-template-string -- a path placeholder in the local mock, not HTML
    }
    for (const file of verified.result.files) if (file.status === 'downloaded') ARTIFACTS.set(`${taskId}/${file.name}`, Buffer.alloc(file.size ?? 1024, 7))
    verified.result.files.push(add('notes.md', notes), add('chart.png', png))
  }
  if (rejected) rejected.result.files.push({ name: 'summary.csv', size: 1310, sha256: null, local_path: null, attachment_id: 'att-mock-csv', status: 'pending', reason_code: null, href: null })
}

// grow: the first read has no personal computer; from the second read (or after POST /sync) one is discovered,
// and an agent on it appears, so the wizard's "discovered" and "ready" steps can be reviewed.
let grown = false
function grow(base) {
  if (!grown) { grown = true; return base }
  const runtime = { id: 'rt-device-demo', name: 'Claude (device-demo-macbook)', kind: 'personal_device', kind_source: 'device_name', device_name: 'device-demo-macbook', status: 'online', last_seen_at: iso(4),
    providers: [{ provider: 'claude', runtime_id: 'rt-device-demo', status: 'online', launch_header: 'claude (stream-json)' }], model: { provider: 'claude', model_id: 'default', auth: 'unknown' },
    new_agent_url: `${base.links.new_agent}?runtime=rt-device-demo` }
  const agent = { id: 'ag-device-demo', name: 'demo-macbook（个人电脑）', settings_url: `${base.links.multica_agents}/ag-device-demo?view=general`, owner: 'user-me', shared: false, mine: true, runtime: { id: runtime.id, name: runtime.name, kind: runtime.kind, status: 'online' }, recent_task_ref: null }
  return { ...base, runtimes: [...base.runtimes, runtime], agents: [...base.agents, agent], capacity: { ...base.capacity, personal_device: { online: 1, total: 1 } } }
}

// live: the shape of the user's real workspace (screenshot 2026-11-24): 4 agents, 2 of them offline, 1 runtime whose
// type isn't labeled, no Crew Bots, and `mine: null` everywhere (connected before the backend recorded me_id).
function live(base) {
  const rt = (id, name, kind, status, seen) => ({ id, name, kind, kind_source: kind === 'unknown' ? 'none' : 'device_name', device_name: kind === 'unknown' ? null : name.replace(/^.*\((.*)\)$/, '$1'), status, last_seen_at: iso(seen),
    providers: [{ provider: 'claude', runtime_id: id, status, launch_header: 'claude (stream-json)' }], model: { provider: 'claude', model_id: kind === 'ec2_runner' ? 'default' : null, auth: 'unknown', last_invoke_ok: null, checked_at: null, last_failure_reason: null },
    new_agent_url: `${base.links.new_agent}?runtime=${id}` })
  const runtimes = [rt('rt-p0', 'Claude (build-host)', 'unknown', 'online', 20), rt('rt-ec2-1', 'Claude (ec2-cloud-runner-1)', 'ec2_runner', 'online', 15),
    rt('rt-ac-1', 'Claude (agentcore-bridge)', 'agentcore', 'offline', 3 * 86400), rt('rt-dev-1', 'Claude (device-old-laptop)', 'personal_device', 'offline', 5 * 86400)]
  const agent = (id, name, runtime, recent) => ({ id, name, owner: 'user-owner', shared: true, mine: null, model: null, recent_task_ref: recent,
    runtime: { id: runtime.id, name: runtime.name, kind: runtime.kind, status: runtime.status },
    chat_url: `${base.links.multica_chat}?agent=${id}`, settings_url: `${base.links.multica_agents}/${id}?view=general` })
  const agents = [agent('ag-main', 'demo-main-agent', runtimes[0], base.tasks[7].ref), agent('ag-rev', 'demo-reviewer', runtimes[1], null),
    agent('ag-docs', 'demo-docs-writer', runtimes[2], null), agent('ag-old', 'demo-laptop-agent', runtimes[3], null)]
  // me_known false is why every mine is null here (0.4.1: the next sync records the account).
  return { ...base, connection: { ...base.connection, me_known: false }, agents, runtimes, crew_agents: [], counts: { ...base.counts, agents_total: 4, agents_online: 2 } }
}

// demo: busy for store screenshots. The fixture's names are already neutral (backend/tests/fixtures/SANITIZED.md);
// only its loopback Multica address is swapped for an example host, so a screenshot shows no local address. The backend
// hints at the web address for a loopback one only (agent_tools web_url_hint), so that goes too.
function demo(base) {
  const board = JSON.parse(JSON.stringify(base).split('http://127.0.0.1:18080').join('https://multica.example.com'))
  board.connection.web_url_hint = false
  return board
}

function scenario(name) {
  const base = busy()
  if (name === 'busy') return base
  if (name === 'demo') return demo(base)
  if (name === 'grow') return grow(base)
  if (name === 'live') return live(base)
  // perm: notifications came back 403 and a Bot isn't ticked; the rest worked.
  if (name === 'perm') {
    const items = Object.fromEntries(Object.entries(base.integrations.items).map(([key, item]) => [key, { ...item, status: 'ok', at: iso(600) }]))
    items.notifications = { ...items.notifications, status: 'not_approved', at: iso(120) }
    items.bot_wake = { ...items.bot_wake, status: 'bot_not_selected', at: iso(300) }
    return { ...base, integrations: { ...base.integrations, items } }
  }
  // noslug: the backend couldn't learn the workspace slug yet, so it has no Multica links to give.
  if (name === 'noslug') return { ...base, links: { ...base.links, multica_agents: null, new_agent: null, multica_chat: null, new_agent_reason: 'workspace_slug_unknown' }, runtimes: base.runtimes.map((runtime) => ({ ...runtime, new_agent_url: null })) }
  if (name === 'empty') return { ...base, tasks: [], needs_you: [], counts: { ...base.counts, by_status: {}, needs_you: 0, open: 0 } }
  // chain (0.4.6 flow grouping): the backend example's three-step flow (picked up -> needs your OK -> running) next to two
  // standalone tasks, so the shared mark across columns and the chain in the details can be reviewed on their own.
  if (name === 'chain') {
    const keep = new Set(['Run the integration suite', 'Migrate fixtures to the new schema'])
    const tasks = base.tasks.filter((task) => task.flow || keep.has(task.title))
    const refs = new Set(tasks.map((task) => task.ref))
    const by_stage = {}; const by_status = {}
    for (const task of tasks) { by_stage[task.stage] = (by_stage[task.stage] ?? 0) + 1; by_status[task.status_code] = (by_status[task.status_code] ?? 0) + 1 }
    const needs_you = base.needs_you.filter((need) => refs.has(need.task_ref))
    return { ...base, tasks, needs_you, counts: { ...base.counts, by_stage, by_status, needs_you: needs_you.length, open: tasks.filter((task) => !task.terminal).length } }
  }
  // First-run states (①⑦): connected with nothing yet; online runtimes but no agent; agents whose runtimes are all offline.
  const idle = { ...base, tasks: [], needs_you: [], counts: { ...base.counts, by_status: {}, by_stage: {}, needs_you: 0, open: 0 } }
  if (name === 'first') return { ...idle, agents: [], runtimes: [], capacity: {}, counts: { ...idle.counts, agents_total: 0, agents_online: 0 } }
  if (name === 'noagents') return { ...idle, agents: [], counts: { ...idle.counts, agents_total: 0, agents_online: 0 } }
  // PR12_REVIEW 应修-1: one runtime online with no agent on it; every agent sits on an offline runtime.
  if (name === 'offagents') {
    const used = new Set(base.agents.map((agent) => agent.runtime?.id))
    const runtimes = base.runtimes.map((runtime) => (used.has(runtime.id) ? { ...runtime, status: 'offline' } : { ...runtime, status: 'online' }))
    const agents = base.agents.map((agent) => ({ ...agent, runtime: { ...agent.runtime, status: 'offline' } }))
    return { ...idle, runtimes, agents, counts: { ...idle.counts, agents_online: 0 } }
  }
  if (name === 'noonline') {
    const runtimes = base.runtimes.map((runtime) => ({ ...runtime, status: 'offline', last_seen_at: iso(26 * 3600) }))
    const agents = base.agents.map((agent) => ({ ...agent, runtime: runtimes.find((runtime) => runtime.id === agent.runtime?.id) ?? { ...agent.runtime, status: 'offline' } }))
    return { ...idle, runtimes, agents, capacity: Object.fromEntries(Object.entries(base.capacity ?? {}).map(([kind, item]) => [kind, { ...item, online: 0 }])), counts: { ...idle.counts, agents_online: 0 } }
  }
  if (name === 'off') {
    return { ...base, connection: { status: 'not_connected', reason: 'not_configured', truth: 'unavailable', workspace_id: null, me_name: null, multica_url: null, last_sync_at: null },
      tasks: [], agents: [], runtimes: [], needs_you: [{ task_ref: null, task_id: null, title: null, kind: 'reconnect', reason_code: 'not_configured', primary_action: 'sign_in', secondary_actions: [] }],
      counts: { by_status: {}, needs_you: 1, open: 0, agents_total: 0, agents_online: 0 } }
  }
  // down: Multica unreachable. Local records keep their state; everything else becomes "unreachable".
  const local = new Set(['needs_confirm', 'resumed', 'handing_off'])
  const tasks = base.tasks.map((task) => local.has(task.status_code) ? task : { ...task, status_code: 'unreachable', stage: 'unknown', actions: ['sync_now'], needs_user: [] })
  return { ...base, connection: { ...base.connection, status: 'not_available', reason: 'multica_rest_unreachable', truth: 'local_record', last_sync_at: iso(14 * 60) }, tasks,
    needs_you: [{ task_ref: null, task_id: null, title: null, kind: 'reconnect', reason_code: 'multica_rest_unreachable', primary_action: 'check_connection', secondary_actions: ['sync_now'] }, ...base.needs_you.filter((need) => need.kind === 'confirm_result')],
    counts: { ...base.counts, agents_online: 0 } }
}

// Sync cadence the real backend keeps in its local settings; "sync now" moves the last sync to now.
let syncInterval = 30
let lastSync = null
function withSync(board) {
  if (!board.connection || board.connection.status === 'not_connected') return board
  const last = lastSync ?? board.connection.last_sync_at
  const next = new Date(Date.parse(last) + syncInterval * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z')
  return { ...board, connection: { ...board.connection, sync_interval_s: syncInterval, last_sync_at: last, next_sync_at: next } }
}

function api(method, path, name, body) {
  if (method === 'GET' && path === '/board') return [200, withSync(scenario(name))]
  if (method === 'GET' && path === '/settings') return [200, { sync_interval_s: syncInterval, allowed_sync_intervals_s: [10, 30, 60, 300], default_sync_interval_s: 30 }]
  if (method === 'POST' && path === '/settings') {
    if (![10, 30, 60, 300].includes(body?.sync_interval_s)) return [400, { error: 'invalid_sync_interval' }]
    syncInterval = body.sync_interval_s; return [200, { sync_interval_s: syncInterval, allowed_sync_intervals_s: [10, 30, 60, 300], default_sync_interval_s: 30 }]
  }
  if (method === 'POST' && path === '/sync') { lastSync = iso(0); return [200, { ok: true }] }
  if (method === 'GET' && path === '/login/status') return [200, { status: 'idle', login_url: null, error: null, me_name: null }]
  if (method === 'POST' && path === '/login/start') return [200, { status: 'waiting', login_url: null, error: null }]
  if (method === 'POST' && path === '/connection') return [200, { connected: true, me_name: 'Demo User', storage: 'file' }]
  if (method === 'POST' && path === '/launch') return [200, { state: 'assigned', run_outcome: null }]
  if (method === 'POST') return [200, { ok: true }]
  return [404, { error: 'not_found' }]
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' }
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1')
  // Downloaded files, like the backend's GET /api/artifacts/<task_id>/<name>: always octet-stream + attachment.
  const artifact = req.method === 'GET' && url.pathname.startsWith(`${API}/artifacts/`) ? ARTIFACTS.get(decodeURIComponent(url.pathname.slice(`${API}/artifacts/`.length))) : undefined
  if (artifact) {
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment', 'content-security-policy': 'sandbox' }); res.end(artifact); return
  }
  if (url.pathname.startsWith(API)) {
    let raw = ''; for await (const chunk of req) raw += chunk
    let input = null; try { input = raw ? JSON.parse(raw) : null } catch { input = null }
    // "sync now" takes a moment, like the real pull, so the in-progress state can be reviewed.
    if (req.method === 'POST' && url.pathname.endsWith('/sync')) await new Promise((done) => setTimeout(done, 600))
    const [code, body] = api(req.method, url.pathname.slice(API.length), String(req.headers['x-scenario'] || 'busy'), input)
    res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); return
  }
  if (url.pathname === '/') { grown = false; lastSync = null; syncInterval = 30 } // each page load starts over
  const file = normalize(join(DIST, url.pathname === '/' ? 'index.html' : url.pathname))
  if (!file.startsWith(DIST)) { res.writeHead(403); res.end(); return }
  try { const data = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(data) }
  catch { res.writeHead(404); res.end('not found') }
}).listen(PORT, '127.0.0.1', () => console.log(`mock on http://127.0.0.1:${PORT}`))
