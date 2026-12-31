// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// The status vocabulary (design section 5) and the "waiting for you" render model, checked against the
// backend's own example of GET /api/board (backend/tests/fixtures/board.example.json).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { columns, connectRequest, feedbackTextProblem, formWebUrl, isBoard, isLoopbackUrl, launchGaps, loginNeedsWebUrl, loginOrigin, NEEDS_CONSENT, needsButtons, safeUrl, TONE, type Board, type StatusCode } from '../src/board.ts'
import { CATALOGS, createText } from '../src/copy.ts'
import { FLOW_STEPS, stepView } from '../src/wizardPlan.ts'

const board = JSON.parse(readFileSync(new URL('../../backend/tests/fixtures/board.example.json', import.meta.url), 'utf8')) as Board
/** The backend's 11 status codes (agent_tools.STAGE_OF), in the design's order. */
const STATUS_CODES: readonly StatusCode[] = ['handing_off', 'queued', 'running', 'retrying', 'stalled', 'needs_confirm', 'resumed', 'failed', 'cancelled', 'abandoned', 'unreachable']

test('the backend example is a board the page accepts', () => {
  assert.ok(isBoard(board))
  assert.equal(isBoard({ tasks: [] }), false)
  assert.equal(isBoard(null), false)
})

test('an empty description is pointed out once the form is ready, and never blocks the hand-off', () => {
  assert.deepEqual(launchGaps({ title: '', description: '', agentId: '' }), { missing: ['title', 'agent'], emptyDescription: false })
  assert.deepEqual(launchGaps({ title: 'Check it', description: ' \n', agentId: '' }), { missing: ['agent'], emptyDescription: false })
  assert.deepEqual(launchGaps({ title: 'Check it', description: ' \n', agentId: 'a1' }), { missing: [], emptyDescription: true })
  assert.deepEqual(launchGaps({ title: 'Check it', description: 'What to do', agentId: 'a1' }), { missing: [], emptyDescription: false })
  const form = readFileSync(new URL('../src/Launch.tsx', import.meta.url), 'utf8')
  assert.match(form, /disabled=\{busy \|\| waiting\}/)  // the button waits for missing fields and files only
  assert.match(form, /const waiting = missing\.length > 0 \|\| staging/)
  assert.match(form, /t\.launch\.descriptionEmpty/)
})

test('every status code has a label, a meaning and a next step in both languages, and a tone', () => {
  for (const lang of ['en', 'zh-CN'] as const) {
    for (const code of STATUS_CODES) {
      const words = CATALOGS[lang].status[code]
      assert.ok(words.label && words.meaning && words.next, `${lang} ${code}`)
      assert.ok(TONE[code], code)
    }
  }
  // the design's words, verbatim where the table gives them
  const zh = CATALOGS['zh-CN'].status
  assert.deepEqual(STATUS_CODES.map((code) => zh[code].label), ['正在交出', '排队中', '运行中', '自动重试中', '失联', '待你确认', '已接回', '失败', '已取消', '已放弃', '连不上'])
  // a code the backend adds later shows as itself, never as a guessed state
  assert.deepEqual(createText('en').statusWords('brand_new'), { label: 'brand_new', meaning: '', next: '' })
  // every code in the example board has words
  for (const task of board.tasks) assert.notEqual(createText('zh-CN').statusWords(task.status_code).meaning, '', task.status_code)
})

test('column names follow the design vocabulary, and the retired terms are gone from both catalogs', () => {
  const zh = CATALOGS['zh-CN'].stage
  assert.deepEqual(['handing_off', 'running', 'needs_confirm', 'resumed', 'ended'].map((stage) => zh[stage as keyof typeof zh]), ['交出中', '运行中', '待你确认', '已接回', '已结束'])
  const text = JSON.stringify(CATALOGS['zh-CN']) + JSON.stringify(CATALOGS.en)
  for (const retired of ['回到本地', '结论待核对']) assert.ok(!text.includes(retired), retired)
  assert.equal(CATALOGS['zh-CN'].needs.empty, '现在没有需要你做的事。')
})

test('the board has the five stage columns in flow order, plus "not visible" only when needed', () => {
  const cols = columns(board.tasks)
  assert.deepEqual(cols.map((column) => column.stage), ['handing_off', 'running', 'needs_confirm', 'resumed', 'ended'])
  assert.equal(cols.reduce((sum, column) => sum + column.tasks.length, 0), board.tasks.length)
  assert.deepEqual(columns([{ ...board.tasks[0], stage: 'unknown' }]).map((column) => column.stage).at(-1), 'unknown')
})

test('waiting-for-you rows: one leading button each, and confirming always goes through the result first', () => {
  const t = createText('zh-CN')
  const byKind = Object.fromEntries(board.needs_you.map((need) => [need.kind, needsButtons(need)]))
  // 0.4.3: the backend orders the buttons; a delivered result offers a new task and abandon, never a rerun, from the list
  // 0.4.10: 「提意见继续」 comes second, right after the result
  assert.deepEqual(byKind.confirm_result, [{ action: 'view_result', primary: true }, { action: 'add_feedback', primary: false }, { action: 'launch_again', primary: false }, { action: 'abandon', primary: false }])
  // Cancelling is never the green default: rerun leads, cancel and wait follow.
  assert.deepEqual(byKind.decide_stalled, [{ action: 'rerun', primary: true }, { action: 'cancel', primary: false }, { action: 'wait', primary: false }])
  assert.deepEqual(byKind.decide_failed, [{ action: 'rerun', primary: true }, { action: 'add_feedback', primary: false }, { action: 'dismiss', primary: false }])
  for (const need of board.needs_you) {
    assert.ok((t.needs.kinds[need.kind] ?? t.needs.other)(need.title ?? ''), need.kind)
    assert.notEqual(t.reasonText(need.reason_code), '', need.reason_code ?? '')
    for (const button of needsButtons(need)) assert.notEqual(t.actionLabel(button.action), button.action, button.action)
  }
  assert.deepEqual(needsButtons({ task_ref: null, task_id: null, title: null, kind: 'reconnect', reason_code: 'pat_unavailable', primary_action: 'sign_in', secondary_actions: ['sync_now'],
    buttons: [{ action: 'sign_in', primary: true }, { action: 'sync_now', primary: false }] }).map((b) => b.action), ['sign_in', 'sync_now'])
})

test('the flow line marks the step the work is at now', async () => {
  const { laneFlow, currentLaneNode } = await import('../src/lanes.ts')
  const at = (code: string) => currentLaneNode(laneFlow(board.tasks.find((task) => task.status_code === code)!).nodes)?.split(':')[0]
  assert.equal(at('handing_off'), 'issue')
  assert.equal(at('running'), 'run')
  assert.equal(at('stalled'), 'run')
  assert.equal(at('retrying'), 'run')
  assert.equal(at('needs_confirm'), 'resume')
  assert.equal(at('failed'), 'conclusion') // the flow the page draws (currentLaneNode): the last step that stopped
  assert.equal(at('resumed'), 'resume')
})

test('card buttons: results and decisions open the details; only http(s) becomes a link', () => {
  const action = (code: string) => board.tasks.find((task) => task.status_code === code)!.card_action
  assert.deepEqual(action('needs_confirm'), { action: 'view_result', primary: true })
  assert.deepEqual(action('stalled'), { action: 'decide', primary: true })
  assert.deepEqual(action('cancelled'), { action: 'rerun', primary: false })
  assert.deepEqual(action('running'), { action: 'view', primary: false })
  assert.deepEqual(action('abandoned'), { action: 'view', primary: false })
  assert.equal(safeUrl('javascript:alert(1)'), null)
  assert.equal(safeUrl('https://example.com/pr/1'), 'https://example.com/pr/1')
})

test('failure codes in the example read as plain words with a next action', () => {
  const zh = createText('zh-CN'); const en = createText('en')
  for (const task of board.tasks) {
    const code = task.result.failure?.reason_code
    if (code) assert.ok(!zh.failureText(code).why.includes(code), code) // known code: not the fallback
  }
  // The three failure_reason values seen live in w2 always read as plain words, in both languages.
  for (const code of ['runtime_offline', 'runtime_reconnect_timeout', 'runtime_recovery']) for (const text of [zh, en]) assert.ok(!text.failureText(code).why.includes(code), code)
  // BOT_INTEGRATION_0.4.0.md section 3.10: every Multica v0.11.0 failure_reason, and the app's own codes, read as words.
  // Read the table itself, so the test follows the contract: 30 values, the same set as the failure catalog in src/copy.ts.
  const doc = readFileSync(new URL('../../BOT_INTEGRATION_0.4.0.md', import.meta.url), 'utf8')
  const table = doc.slice(doc.indexOf('### 3.10'), doc.indexOf('**② App 自己的码**'))
  const multica = table.split('\n').filter((line) => line.startsWith('| ') && line.includes('`')).flatMap((line) => [...line.split('|')[2].matchAll(/`([a-z_.]+)`/g)].map((m) => m[1]))
  assert.equal(multica.length, 30)
  const app = ['runtime_offline_task_running', 'no_attempt_result', 'line_too_long', 'invalid_json', 'unknown_schema_version', 'missing_fields', 'invalid_field', 'no_sha', 'attempt_id_mismatch', 'create_outcome_unknown', 'launch_interrupted_before_issue', 'conclusion_no_sha']
  assert.ok(doc.slice(doc.indexOf('**② App 自己的码**')).includes('`launch_interrupted_before_issue`'))
  assert.deepEqual(new Set(Object.keys(CATALOGS.en.failure).filter((code) => !app.includes(code) && code !== 'launch_failed')), new Set(multica)) // table = code, no 31st value
  for (const code of [...multica, ...app]) for (const text of [zh, en]) assert.ok(!text.failureText(code).why.includes(code.replace(/^conclusion_/, '')), code)
  assert.match(zh.failureText('create_issue_duplicate_title').why, /./)
  assert.ok(!zh.failureText('create_issue_duplicate_title').why.includes('create_issue_'))
  assert.ok(!('max_attempts_exceeded' in CATALOGS.en.failure) && !('agent_error' in CATALOGS.en.failure)) // not real v0.11.0 values
  assert.match(en.failureText('brand_new').why, /brand_new/)
  assert.equal(zh.duration(42 * 60_000), '42 分钟')
  assert.equal(en.duration(125 * 60_000), '2 h 5 min')
})

test('new agent: capacity per kind, discovery since the wizard opened, and a Multica-native link only', async () => {
  const { discovered, newAgents, onlineCapacity, suggestedName, PATH_KIND } = await import('../src/board.ts')
  assert.equal(onlineCapacity(board, PATH_KIND.runner), board.capacity!.ec2_runner.online)
  assert.equal(onlineCapacity({ ...board, capacity: null }, 'ec2_runner'), board.runtimes.filter((r) => r.kind === 'ec2_runner' && r.status === 'online').length)
  const before = new Set(board.runtimes.map((r) => r.id))
  assert.ok(discovered(board, 'ec2_runner', before).every((item) => !item.isNew && item.runtime.kind === 'ec2_runner'))
  const grown = { ...board, runtimes: [...board.runtimes, { id: 'rt-new', name: 'Claude (device-demo-mbp)', device_name: 'device-demo-mbp', kind: 'personal_device', status: 'online', new_agent_url: 'javascript:alert(1)' }] }
  const found = discovered(grown, 'personal_device', before)
  assert.equal(found[0].isNew, true)
  assert.equal(found[0].href, board.links.new_agent) // an unsafe runtime link falls back to the plain new-agent page
  assert.equal(newAgents(board, new Set(board.agents.map((a) => a.id))).length, 0)
  assert.equal(newAgents({ ...board, agents: [...board.agents, { ...board.agents[0], id: 'ag-new' }] }, new Set(board.agents.map((a) => a.id)))[0].id, 'ag-new')
  // The agent name stays apart from the device-name format: the device name without its prefix, where it runs in words.
  assert.equal(suggestedName('personal_device', 'device-demo-macbook'), 'demo-macbook')
  assert.equal(suggestedName('ec2_runner', 'Claude (ec2-cloud-runner-1)'), 'cloud-runner-1')
  assert.equal(suggestedName('agentcore', 'Claude (agentcore-bridge)'), 'bridge')
  assert.equal(suggestedName('unknown', 'Claude (build-host)'), 'build-host')
  assert.equal(CATALOGS['zh-CN'].flowB.agentName('demo-macbook', CATALOGS['zh-CN'].agents.kinds.personal_device), 'demo-macbook（个人电脑）')
  assert.equal(CATALOGS.en.flowB.agentName('demo-macbook', CATALOGS.en.agents.kinds.personal_device), 'demo-macbook (personal computer)')
  assert.equal(CATALOGS['zh-CN'].flowB.agentName('build-host', null), 'build-host')
  for (const runtime of board.runtimes) assert.ok(!/ · |\)|^(ec2|device|agentcore)-/.test(suggestedName(runtime.kind, runtime.device_name || runtime.name)))
  // The device step tells you why the prefix matters.
  assert.match(CATALOGS['zh-CN'].flowA.deviceSteps[2].body, /一眼看出它跑在哪/)
})

test('a card shows its agent by name: its own, else the same agent in agents[], else a short id', async () => {
  const { agentName } = await import('../src/board.ts')
  const known = board.agents[0]
  assert.equal(agentName(board, { id: known.id, name: 'from-card' }), 'from-card')
  assert.equal(agentName(board, { id: known.id, name: null }), known.name)
  assert.equal(agentName(board, { id: 'abcdef0123456789', name: null }), 'abcdef01')
})

test('?task= deep links: the card link opens its task; a Multica task id or issue number also works; unknown finds nothing', async () => {
  const { findTask } = await import('../src/board.ts')
  const task = board.tasks.find((item) => item.result.raw_ref.task_id) ?? board.tasks[0]
  assert.equal(new URL(task.link!, 'http://host').searchParams.get('task'), task.ref)
  assert.equal(findTask(board, task.ref)?.ref, task.ref)
  if (task.result.raw_ref.task_id) assert.equal(findTask(board, task.result.raw_ref.task_id)?.ref, task.ref)
  assert.equal(findTask(board, 'no-such-task'), undefined)
  assert.equal(findTask(board, '  '), undefined)
})

test('first-run guide: lists the approvals in order, hides when all ok, and comes back only for something newly waiting on you', async () => {
  const { guideItems, guideMode, guideDismissKey, sameOriginPath } = await import('../src/board.ts')
  const guideVisible = (...args: Parameters<typeof guideMode>) => guideMode(...args) !== null
  const fresh = board.integrations!
  assert.deepEqual(guideItems(fresh).map((item) => item.key), ['bot_dashboard', 'notifications', 'bot_wake', 'crew_bots'])
  assert.equal(guideVisible(fresh, null), true) // first run: everything "unknown"
  const dismissedFresh = guideDismissKey(fresh)
  assert.equal(guideVisible(fresh, dismissedFresh), false)
  const allOkFor = (status: string) => ({ ...fresh, items: Object.fromEntries(Object.entries(fresh.items!).map(([key, item], index) => [key, { ...item, status: index === 0 ? status : 'ok' }])) })
  const setStatus = (key: string, status: string) => ({ ...fresh, items: { ...fresh.items, [key]: { ...fresh.items![key], status } } })
  const refused = setStatus('notifications', 'not_approved')
  assert.equal(guideVisible(refused, dismissedFresh), true) // a push came back 403 after "Got it"
  assert.equal(guideVisible(refused, guideDismissKey(refused)), false)
  // The desk only names what is missing; first run explains everything once; rate limits and errors never interrupt.
  const { guideList } = await import('../src/board.ts')
  assert.equal(guideMode(fresh, null), 'intro')
  assert.equal(guideList(fresh, 'intro').length, guideItems(fresh).length)
  assert.equal(guideMode(refused, null), 'missing')
  assert.deepEqual(guideList(refused, 'missing').map((item) => item.key), ['notifications'])
  const unticked = setStatus('bot_wake', 'bot_not_selected')
  assert.deepEqual(guideList(unticked, guideMode(unticked, dismissedFresh)).map((item) => item.key), ['bot_wake'])
  for (const quiet of ['rate_limited', 'error', 'unavailable']) assert.equal(guideMode({ ...allOkFor(quiet) }, []), null, quiet)
  for (const lang of ['en', 'zh-CN'] as const) assert.ok(CATALOGS[lang].guide.statusTitle && CATALOGS[lang].guide.botHint && CATALOGS[lang].guide.titleMissing)
  assert.equal(CATALOGS['zh-CN'].guide.statusTitle, '集成状态')
  const allOk = { ...fresh, items: Object.fromEntries(Object.entries(fresh.items!).map(([key, item]) => [key, { ...item, status: 'ok' }])) }
  assert.equal(guideVisible(allOk, null), false)
  assert.equal(guideVisible(null, null), false)
  for (const lang of ['en', 'zh-CN'] as const) for (const key of guideItems(fresh).map((item) => item.key)) assert.ok(CATALOGS[lang].guide.items[key]?.body, `${lang} ${key}`)
  assert.equal(sameOriginPath(fresh.approve_at, 'http://127.0.0.1:7777'), '/apps/detail/agent-space-multica')
  assert.equal(sameOriginPath('https://evil.example/x', 'http://127.0.0.1:7777'), null)
  assert.equal(sameOriginPath('//evil.example/x', 'http://127.0.0.1:7777'), null)
})

test('Agents page: every runtime kind in the example has a label, unlabelled ones get the naming hint, and every no-link reason reads as words', () => {
  for (const lang of ['en', 'zh-CN'] as const) {
    const c = CATALOGS[lang]
    for (const runtime of board.runtimes) assert.ok(c.agents.kinds[runtime.kind], `${lang} ${runtime.kind}`)
    assert.match(c.agents.unknownHint, /--device-name ec2-/)
    for (const reason of ['workspace_slug_unknown', 'web_url_unknown']) assert.ok(c.wiz.linkReasons[reason], `${lang} ${reason}`)
  }
  assert.equal(CATALOGS['zh-CN'].agents.kinds.unknown, '位置未知')
  assert.deepEqual([...new Set(board.runtimes.map((r) => r.kind))].sort(), ['agentcore', 'ec2_runner', 'unknown'])
  assert.ok(board.runtimes.every((r) => safeUrl(r.new_agent_url)?.includes(`?runtime=${encodeURIComponent(r.id)}`)))
})

test('A3b and the Agents page: model, call method and last call per runtime; "not checked" unless Multica reports it', async () => {
  const { modelSummary, AUTH_CHOICES, PATH_KIND } = await import('../src/board.ts')
  // The example: nothing checked yet. "default" means the executor decides; null means not known.
  for (const runtime of board.runtimes) {
    const info = modelSummary(runtime)
    assert.equal(info.invoke, 'unchecked'); assert.equal(info.auth, 'unknown'); assert.equal(info.at, null)
  }
  assert.equal(modelSummary(board.runtimes.find((r) => r.model?.model_id === 'default')!).isDefault, true)
  const failed = modelSummary({ ...board.runtimes[1], model: { model_id: 'jp.anthropic.claude-sonnet-4-6', auth: 'iam_role', last_invoke_ok: false, checked_at: '2026-11-24T08:00:00Z', last_failure_reason: 'provider_quota_limit' } })
  assert.deepEqual(failed, { model: 'jp.anthropic.claude-sonnet-4-6', isDefault: false, auth: 'iam_role', invoke: 'fail', failure: 'provider_quota_limit', at: '2026-11-24T08:00:00Z' })
  // Section 17.2: Bedrock + IAM first in the cloud, the execution role on AgentCore, the computer's own sign-in on a computer.
  assert.deepEqual(AUTH_CHOICES[PATH_KIND.runner], ['iam', 'key'])
  assert.deepEqual(AUTH_CHOICES[PATH_KIND.agentcore], ['agentcore'])
  assert.deepEqual(AUTH_CHOICES[PATH_KIND.device], ['local'])
  for (const lang of ['en', 'zh-CN'] as const) {
    const c = CATALOGS[lang]
    for (const kind of Object.values(PATH_KIND)) assert.ok(c.flowA.a3b.rows[kind]?.recommended && c.flowA.a3b.rows[kind]?.where, `${lang} ${kind}`)
    for (const auth of Object.values(AUTH_CHOICES).flat()) assert.ok(c.flowA.fields.auths[auth]?.title, `${lang} ${auth}`)
    for (const auth of ['iam_role', 'api_key_secret', 'local_login', 'unknown']) assert.ok(c.model.auth[auth], `${lang} ${auth}`)
    for (const code of ['agent_error.provider_auth_or_access', 'agent_error.missing_config', 'agent_error.model_not_found_or_unavailable', 'agent_error.provider_quota_limit']) assert.ok(c.model.failures[code], `${lang} ${code}`)
  }
  assert.equal(CATALOGS['zh-CN'].model.unchecked, '未检测')
})

test('chat entries: a Crew Bot opens its own member thread; anything else is not a Crew chat', async () => {
  const { crewChatSlot } = await import('../src/board.ts')
  assert.equal(crewChatSlot(board.crew_agents![0]), 'member-build-bot')
  assert.equal(crewChatSlot({ id: 'x', name: 'x', open_chat_ref: { kind: 'other', slot_key: 'member-x' } }), null)
  assert.equal(crewChatSlot({ id: 'x', name: 'x', open_chat_ref: { kind: 'member_thread', slot_key: '../evil' } }), null)
  assert.equal(crewChatSlot({ id: 'x', name: 'x' }), null)
  const { canLaunchChat } = await import('../src/board.ts')
  assert.equal(canLaunchChat(null), false) // host without the chat launcher: the button is hidden
  assert.equal(canLaunchChat({}), false)
  assert.equal(canLaunchChat({ openChat: () => undefined }), true)
  assert.equal(canLaunchChat({ createChat: async () => undefined }), false) // createChat can't open a Bot's own thread
  for (const lang of ['en', 'zh-CN'] as const) assert.ok(CATALOGS[lang].chat.unavailableAll)
  assert.ok(board.agents.every((agent) => !agent.chat_url || safeUrl(agent.chat_url)?.includes(`agent=${agent.id}`)))
})

test('不再处理: offered on a failed task (list and details); once dismissed the card says so and nothing waits on the user', async () => {
  const { isDismissed } = await import('../src/board.ts')
  const failed = board.tasks.find((task) => task.status_code === 'failed')!
  const need = board.needs_you.find((item) => item.kind === 'decide_failed')!
  assert.ok(needsButtons(need).some((button) => button.action === 'dismiss' && !button.primary))
  assert.ok(failed.actions.includes('dismiss'))
  assert.equal(isDismissed(failed), false)
  assert.equal(failed.card_action.action, 'decide')
  const dismissed = { ...failed, dismissed: true, actions: ['rerun'], needs_user: [] }
  assert.equal(isDismissed(dismissed), true)
  assert.equal(dismissed.stage, 'ended')
  assert.equal(isDismissed({ ...board.tasks.find((task) => task.status_code === 'cancelled')!, dismissed: true }), false)
  for (const lang of ['en', 'zh-CN'] as const) assert.ok(CATALOGS[lang].dismissedNext && CATALOGS[lang].confirm.dismiss.yes)
  assert.equal(CATALOGS['zh-CN'].actions.dismiss, '不再处理')
})

test('sync cadence: the four backend choices, the page never reads slower than the backend pulls (min(interval, 10 s))', async () => {
  const { syncChoices, DEFAULT_SYNC_S, syncInterval, pollMs, secondsSince } = await import('../src/board.ts')
  const SYNC_CHOICES = syncChoices(board.connection) // 0.4.4 (K-4): the backend sends the choices
  assert.deepEqual(SYNC_CHOICES, [10, 30, 60, 300])
  assert.deepEqual(syncChoices({ ...board.connection, sync_interval_s: 45 }), [10, 30, 60, 300, 45])
  assert.equal(syncInterval(board.connection), board.connection.sync_interval_s ?? DEFAULT_SYNC_S)
  assert.equal(syncInterval({ ...board.connection, sync_interval_s: null }), 30)
  assert.equal(pollMs({ ...board.connection, sync_interval_s: 10 }), 10_000)
  assert.equal(pollMs({ ...board.connection, sync_interval_s: 300 }), 10_000)
  assert.equal(pollMs({ ...board.connection, sync_interval_s: 5 }), 5_000)
  assert.equal(pollMs(null), 10_000)
  const now = Date.parse('2026-11-24T08:00:30Z')
  assert.equal(secondsSince('2026-11-24T08:00:18Z', now), 12)
  assert.equal(secondsSince('2026-11-24T08:01:00Z', now), 0) // clock skew never shows a negative age
  assert.equal(secondsSince(null, now), null)
  assert.equal(secondsSince('not a date', now), null)
  for (const lang of ['en', 'zh-CN'] as const) {
    const c = CATALOGS[lang]
    for (const seconds of SYNC_CHOICES) assert.ok(c.sync.choices[seconds], `${lang} ${seconds}`)
    assert.ok(c.sync.hint && c.sync.now && c.sync.syncing && c.errors.invalid_sync_interval)
  }
  const zh = CATALOGS['zh-CN'].sync
  assert.equal(`${zh.last(zh.secondsAgo(12))} · ${zh.every} ${zh.choices[30]}`, '上次同步 12 秒前 · 每 30 秒')
  assert.equal(zh.hint, '间隔越短越及时。后台在跑时，页面关着也按这个频次同步，任务需要你时响铃（要先批准通知）；后台没在跑时，每 3 分钟静默补同步一次，不响铃。')
})

test('handed off by: the app page or a Bot by name; unknown or missing shows nothing', async () => {
  const { launchedBy } = await import('../src/board.ts')
  const task = board.tasks[0]
  assert.equal(launchedBy({ ...task, launched_by: undefined }), null)
  assert.equal(launchedBy({ ...task, launched_by: { via: 'unknown', bot_slug: null, bot_name: null } }), null)
  assert.deepEqual(launchedBy({ ...task, launched_by: { via: 'app' } }), { via: 'app' })
  assert.deepEqual(launchedBy({ ...task, launched_by: { via: 'bot', bot_slug: 'build-bot', bot_name: 'Build Bot' } }), { via: 'bot', name: 'Build Bot' })
  assert.deepEqual(launchedBy({ ...task, launched_by: { via: 'bot', bot_slug: 'build-bot', bot_name: null } }), { via: 'bot', name: 'build-bot' })
  assert.equal(launchedBy({ ...task, launched_by: { via: 'bot', bot_slug: null, bot_name: null } }), null)
  // The backend example already carries it: every task maps to the mark its via says, unknown to none.
  for (const item of board.tasks) {
    const mark = launchedBy(item)
    assert.equal(mark?.via ?? 'unknown', item.launched_by?.via === 'bot' && !(item.launched_by.bot_name || item.launched_by.bot_slug) ? 'unknown' : item.launched_by?.via ?? 'unknown')
  }
  assert.ok(board.tasks.some((item) => item.launched_by?.via === 'unknown'))
  assert.equal(CATALOGS['zh-CN'].launchedBot('Build Bot'), '由 Bot「Build Bot」发起')
  assert.equal(CATALOGS['zh-CN'].launchedApp, '从 App 页面发起')
})

test('raw record: every attempt with its status, failure in words and cached messages; B5 links to the agent settings page', () => {
  const zh = createText('zh-CN')
  const withAttempts = board.tasks.filter((task) => task.attempts?.length)
  assert.ok(withAttempts.length > 0)
  for (const task of withAttempts) for (const attempt of task.attempts!) {
    assert.ok(typeof attempt.attempt === 'number' && attempt.status && Array.isArray(attempt.messages))
    if (attempt.failure_reason) assert.ok(!zh.failureText(attempt.failure_reason).why.includes(attempt.failure_reason), attempt.failure_reason)
  }
  assert.equal(CATALOGS['zh-CN'].result.attemptLine(2, 'failed'), '第 2 次 · failed')
  for (const agent of board.agents) assert.match(safeUrl(agent.settings_url) ?? '', new RegExp(`/agents/${encodeURIComponent(agent.id)}\\?view=general$`))
  for (const lang of ['en', 'zh-CN'] as const) assert.ok(CATALOGS[lang].flowB.b5Settings && CATALOGS[lang].result.messagesNote)
})

test('three-lane flow (0.3.0 design on 0.4.0 data): crew / multica / runtime, one runtime node per attempt, retry arc, broken link', async () => {
  const { laneFlow, currentLaneNode, loopsOnItself, runtimeOf, columnTracks, notReached, LANES } = await import('../src/lanes.ts')
  const byStatus = (code: string) => board.tasks.find((task) => task.status_code === code)!
  // Every step lands in its lane, in flow order, joined one after another.
  const running = laneFlow(byStatus('running'))
  assert.deepEqual(running.nodes.map((node) => `${node.lane}:${node.step}`), ['crew:local', 'multica:issue', 'multica:dispatch', 'runtime:run', 'multica:conclusion', 'crew:resume'])
  assert.deepEqual(running.edges.map((edge) => `${edge.from}>${edge.to}`), ['local>issue', 'issue>dispatch', 'dispatch>run:1', 'run:1>conclusion', 'conclusion>resume'])
  assert.equal(running.edges.find((edge) => edge.to === 'run:1')?.state, 'active')
  assert.equal(currentLaneNode(running.nodes), 'run:1')
  // Lost runtime: the run node is "stalled" and the link into it is broken.
  const stalled = laneFlow(byStatus('stalled'))
  assert.equal(stalled.nodes.find((node) => node.step === 'run')?.state, 'stalled')
  assert.equal(stalled.edges.find((edge) => edge.to.startsWith('run:'))?.state, 'broken')
  // Retrying with only one attempt listed: a loop over the run node.
  const retrying = byStatus('retrying')
  assert.equal(loopsOnItself(retrying, laneFlow(retrying).nodes), true)
  // Two attempts: two runtime nodes, the second reached by a retry arc.
  const task = byStatus('failed')
  const first = { task_id: 'a1', attempt: 1, status: 'failed', failure_reason: 'runtime_offline', started_at: '2026-11-24T05:00:00Z', completed_at: '2026-11-24T08:00:00Z', superseded_by: null, runtime_status: 'offline', messages: [] }
  const second = { ...first, task_id: 'a2', attempt: 2, failure_reason: 'runtime_reconnect_timeout' }
  const twice = laneFlow({ ...task, attempts: [second, first] })
  assert.deepEqual(twice.nodes.filter((node) => node.lane === 'runtime').map((node) => node.id), ['run:1', 'run:2'])
  assert.equal(twice.edges.find((edge) => edge.from === 'run:1')?.state, 'retry')
  assert.equal(loopsOnItself({ ...task, status_code: 'retrying', attempts: [first, second] }, twice.nodes), false)
  // Where it runs: the agent's runtime with its type and device name, e.g. "Claude (ec2-cloud-runner-1)".
  const agent = board.agents.find((item) => item.runtime?.kind === 'ec2_runner')!
  const env = runtimeOf(board, { ...task, agent: { ...task.agent, id: agent.id } })
  assert.equal(env?.name, 'Claude (ec2-cloud-runner-1)')
  assert.equal(env?.kind, 'ec2_runner')
  assert.equal(env?.device_name, 'ec2-cloud-runner-1')
  assert.equal(runtimeOf(board, { ...task, agent: { id: 'nobody', name: null } })?.name ?? null, null)
  // Time order left to right, one column each: local -> issue -> dispatch -> run (each attempt) -> conclusion -> resume.
  assert.deepEqual(twice.nodes.map((node) => node.id), ['local', 'issue', 'dispatch', 'run:1', 'run:2', 'conclusion', 'resume'])
  // Every column has the same fixed width, reached or not, so links get the same fixed channels whatever the drawer's width.
  assert.deepEqual(running.nodes.map(notReached), [false, false, false, false, true, true])
  assert.deepEqual(columnTracks(running.nodes).split(' '), running.nodes.map(() => 'var(--ms-col)'))
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
  assert.match(css, /\.ms-lanes__canvas \{ --ms-col: [\d.]+rem; --ms-join: [\d.]+rem;[^}]*column-gap: 2\.5rem;/)
  // A result waiting for your OK: the pick-up step is yours now, full size; nothing else is.
  const { yourTurnNode } = await import('../src/lanes.ts')
  const waiting = byStatus('needs_confirm'); const waitingNodes = laneFlow(waiting).nodes
  assert.equal(yourTurnNode(waiting, waitingNodes), 'resume')
  assert.equal(currentLaneNode(waitingNodes), 'resume')
  assert.equal(yourTurnNode(byStatus('running'), running.nodes), null)
  for (const lang of ['en', 'zh-CN'] as const) {
    const c = CATALOGS[lang].flow
    for (const lane of LANES) assert.ok(c.lanes[lane]?.label && c.lanes[lane]?.hint, `${lang} ${lane}`)
    for (const state of ['done', 'active', 'fail', 'pending', 'broken', 'retry']) assert.ok(c.edgeStates[state], `${lang} ${state}`)
  }
  assert.equal(CATALOGS['zh-CN'].flow.attemptNo(2), '运行 · 第 2 次')
})

test('flow A (prepare a runtime): the cloud goes straight to "how to set it up now" (⑧); a computer runs one command', async () => {
  const { capacitySteps, NEEDS_YOU_STEPS, defaultDeviceName, deviceNameProblem, secretArnOk } = await import('../src/board.ts')
  assert.deepEqual(capacitySteps('runner'), ['a1', 'now', 'a7', 'a8'])
  assert.deepEqual(capacitySteps('agentcore'), capacitySteps('runner'))
  assert.deepEqual(capacitySteps(null), capacitySteps('runner'))
  assert.deepEqual(capacitySteps('device'), ['a1', 'a3b', 'device', 'a7', 'a8'])
  // Nothing in flow A writes anywhere: no step waits on your OK in the app.
  assert.deepEqual([...capacitySteps('runner'), ...capacitySteps('device')].filter((step) => NEEDS_YOU_STEPS.has(step)), [])
  for (const lang of ['en', 'zh-CN'] as const) for (const step of [...capacitySteps('runner'), ...capacitySteps('device')]) {
    assert.ok(CATALOGS[lang].flowA.steps[step] && CATALOGS[lang].flowA.meta[step], `${lang} ${step}`)
  }
  // Device names follow section 15.5 and avoid what Multica splits runtime names on.
  assert.equal(defaultDeviceName(board, 'ec2_runner'), `ec2-${board.capacity!.ec2_runner.total + 1}`)
  assert.equal(defaultDeviceName({ ...board, connection: { ...board.connection, me_name: 'Demo User' } }, 'personal_device'), 'device-demo-user')
  assert.equal(deviceNameProblem('ec2-build-2', 'ec2-'), null)
  assert.equal(deviceNameProblem('  ', 'ec2-'), 'empty')
  assert.equal(deviceNameProblem('ec2-a)b', 'ec2-'), 'reserved')
  assert.equal(deviceNameProblem('ec2 · b', 'ec2-'), 'reserved')
  assert.equal(deviceNameProblem('build-2', 'ec2-'), 'prefix')
  // An API key is never typed in: only a Secrets Manager ARN passes.
  assert.equal(secretArnOk('arn:aws:secretsmanager:ap-northeast-1:123456789012:secret:anthropic-key-AbCd'), true)
  assert.equal(secretArnOk('sk-ant-api03-xxxx'), false)
})

test('flow B (new agent): online runtimes grouped by kind, offline ones apart, private-by-default suggestion; B3 and B5 are yours in Multica', async () => {
  const { AGENT_STEPS, NEEDS_YOU_STEPS, runtimeChoices, agentSuggestion } = await import('../src/board.ts')
  assert.deepEqual([...AGENT_STEPS], ['b1', 'b2', 'b3', 'b4', 'b5'])
  assert.deepEqual(AGENT_STEPS.filter((step) => NEEDS_YOU_STEPS.has(step)), ['b3', 'b5'])
  const { groups, offline } = runtimeChoices(board)
  assert.ok(groups.every((group) => group.runtimes.length > 0 && group.runtimes.every((r) => r.kind === group.kind && r.status === 'online')))
  assert.equal(groups[0].kind, 'ec2_runner')
  assert.deepEqual(offline.map((r) => r.id), board.runtimes.filter((r) => r.status !== 'online').map((r) => r.id))
  assert.equal(groups.flatMap((g) => g.runtimes).length + offline.length, board.runtimes.length)
  const ec2 = board.runtimes.find((r) => r.id === 'rt-ec2-0001')!
  assert.deepEqual(agentSuggestion(ec2), { name: 'cloud-runner-1', executor: 'claude', model: null, description: 'ec2-cloud-runner-1' })
})

test('every wizard step says who does it and whether it needs your OK, in both languages', () => {
  for (const lang of ['en', 'zh-CN'] as const) {
    const c = CATALOGS[lang]
    for (const step of ['a1', 'a3b', 'now', 'device', 'a7', 'a8']) {
      assert.ok(c.flowA.meta[step]?.who && c.flowA.meta[step]?.confirm, `${lang} flowA ${step}`)
      assert.ok(c.flowA.steps[step], `${lang} flowA label ${step}`)
    }
    for (const step of ['b1', 'b2', 'b3', 'b4', 'b5']) assert.ok(c.flowB.meta[step]?.who && c.flowB.meta[step]?.confirm && c.flowB.steps[step], `${lang} flowB ${step}`)
    assert.deepEqual(Object.keys(c.flowA.kinds), ['runner', 'device', 'agentcore'])
    for (const kind of Object.values(c.flowA.kinds)) assert.ok(kind.cost && kind.time)
    // B: both cloud paths are the deploy wizard's runtime flows, run by the platform owner; the picker's "how long"
    // line names the same number of steps the wizard shows
    for (const [kind, flow] of [['runner', 'ec2'], ['agentcore', 'agentcore']] as const) assert.match(c.flowA.kinds[kind].time, new RegExp(`\\b${FLOW_STEPS[flow].length} (steps|步)`), `${lang} ${kind}`)
    assert.ok(c.flowA.cloud.hint && c.flowA.cloud.open && c.flowA.cloud.go, lang)
  }
  assert.match(CATALOGS['zh-CN'].flowA.meta.now.confirm, /App 不调用 AWS/)
  assert.match(CATALOGS['zh-CN'].flowA.kinds.agentcore.time, /平台 owner/)
  assert.doesNotMatch(CATALOGS['zh-CN'].flowA.cloud.hint, /试点/) // the pilot callout right under it already says so
  assert.match(CATALOGS['zh-CN'].flowB.meta.b3.confirm, /在 Multica 里由你提交/)
})

test('the top bar names the workspace, never its UUID; who picked the result up is said in words', async () => {
  const { workspaceLabel, resumedBy } = await import('../src/board.ts')
  const connection = { ...board.connection, workspace_id: '00000018-0000-4000-8000-000000000018' }
  assert.equal(workspaceLabel({ connection }), 'demo') // 0.4.4 (K-3): the backend sends the slug
  assert.equal(workspaceLabel({ connection: { ...connection, workspace_slug: null } }), null)
  const zh = createText('zh-CN')
  assert.equal(zh.pill.connected(null, 2), '已连接 · 2 个 agent 在线')
  assert.doesNotMatch(zh.pill.connected(workspaceLabel({ connection }), 2), /00000018/)
  assert.deepEqual(resumedBy('manual:2026-11-24T06:40:36.000Z'), { via: 'manual', ref: null })
  assert.deepEqual(resumedBy('bot:msg-1'), { via: 'bot', ref: 'bot:msg-1' })
  assert.equal(resumedBy(null), null)
  assert.equal(zh.flow.resumedBy.manual, '你手动确认')
  assert.equal(zh.result.seeInMultica('LIVE-40'), '可以在 Multica 中打开 LIVE-40 查看完整记录。')
})

test('Agents page: owner groups as the backend says, online first, model line says what is unknown', async () => {
  const { agentGroups, modelSummary } = await import('../src/board.ts')
  const runtime = (status: string) => ({ id: 'r', name: 'Claude (x)', kind: 'unknown', status })
  const agents = [
    { id: 'a', name: 'off-mine', mine: true, runtime: runtime('offline') },
    { id: 'b', name: 'on-mine', mine: true, runtime: runtime('online') },
    { id: 'c', name: 'shared', mine: false, runtime: runtime('online') },
    { id: 'd', name: 'unknown-owner', mine: null, runtime: runtime('offline') },
  ] as unknown as Board['agents']
  const groups = agentGroups(agents)
  assert.deepEqual(groups.map((g) => [g.key, g.online.map((x) => x.name), g.offline.map((x) => x.name)]),
    [['mine', ['on-mine'], ['off-mine']], ['shared', ['shared'], []], ['unsorted', [], ['unknown-owner']]])
  // mine: null is never filed under "shared"; the group only appears when it has someone
  assert.deepEqual(agentGroups(agents.slice(0, 3)).map((g) => g.key), ['mine', 'shared'])
  // the fixture: one of mine, one shared
  assert.deepEqual(agentGroups(board.agents).map((g) => g.online.length + g.offline.length), [1, 1])
  for (const lang of ['en', 'zh-CN'] as const) {
    const c = CATALOGS[lang]
    for (const key of ['unsorted', 'unsortedHint', 'handTo', 'namingTitle', 'kindInfo'] as const) assert.ok(c.agents[key], `${lang} agents.${key}`)
    for (const kind of ['ec2_runner', 'personal_device', 'agentcore', 'unknown']) assert.ok(c.agents.kindIcons[kind], `${lang} icon ${kind}`)
  }
  const zh = createText('zh-CN')
  assert.equal(zh.agents.offlineMore(2), '另有 2 个离线')
  assert.equal(zh.agents.noneIn(zh.agents.mine), '我的：还没有。')
  // default and null both read "unknown (Multica has no record)"; unknown auth reads "not checked"
  for (const model_id of ['default', null]) assert.equal(modelSummary({ id: 'r', name: null, kind: 'unknown', status: 'online', model: { provider: 'claude', model_id, auth: 'unknown', last_invoke_ok: null, checked_at: null, last_failure_reason: null } } as never).model, null)
  assert.equal(zh.model.modelUnknown, '模型：未知（Multica 没有记录）')
  assert.equal(zh.model.authIs(zh.model.auth.unknown), '调用方式：未检测')
  assert.equal(createText('en').model.authIs(createText('en').model.auth.unknown), 'Call method: not checked')
  for (const lang of ['en', 'zh-CN'] as const) assert.doesNotMatch(JSON.stringify(CATALOGS[lang].model), /executor decides|由执行端决定/)
})

test('flow links are orthogonal: out of the right-middle, bend in the channel, arrow ARROW_GAP short of the left border', async () => {
  const { channelPath, columnPath, retryPath, retrySidePath, loopPath, ARROW_GAP, CORNER } = await import('../src/lanes.ts')
  const nums = (d: string) => d.split(/[^\d.-]+/).filter(Boolean).map(Number)
  const end = (d: string) => nums(d).slice(-1)[0]
  // Different lanes, next column across the fixed 40px channel (styles.css column-gap 2.5rem): starts at a's
  // right-middle, bends at the channel midline, ends ARROW_GAP before b's left.
  const a = { l: 0, t: 0, r: 100, b: 60 }; const b = { l: 140, t: 100, r: 240, b: 160 }
  const across = channelPath(a, b)
  assert.equal(across.d, `M 100 30 H ${120 - CORNER} Q 120 30 120 ${30 + CORNER} V ${130 - CORNER} Q 120 130 ${120 + CORNER} 130 H ${140 - ARROW_GAP}`)
  assert.equal(end(across.d), b.l - ARROW_GAP)
  assert.equal(across.lx, 120) // the bend is on the channel midline: 20px clear of each node, never on a border
  // the straight run into b is longer than the 10px arrowhead (LaneFlow's marker), so the head never sits on the bend
  assert.ok(140 - ARROW_GAP - (120 + CORNER) >= 10)
  // Going up a lane bends the other way, same rules.
  assert.equal(channelPath({ ...b, l: 0, r: 100 }, { ...a, l: 140, r: 240 }).d, `M 100 130 H ${120 - CORNER} Q 120 130 120 ${130 - CORNER} V ${30 + CORNER} Q 120 30 ${120 + CORNER} 30 H ${140 - ARROW_GAP}`)
  // Same lane: one short horizontal line.
  assert.equal(channelPath(a, { l: 140, t: 0, r: 240, b: 60 }).d, `M 100 30 H ${140 - ARROW_GAP}`)
  // Narrow single column: straight down, arrow ARROW_GAP above the next node.
  assert.equal(columnPath(a, { l: 0, t: 84, r: 100, b: 140 }).d, `M 50 60 V ${84 - ARROW_GAP}`)
  // Retry arcs keep their meaning and end ARROW_GAP short of the next attempt; rounded corners use CORNER.
  assert.equal(end(retryPath(a, { l: 124, t: 0, r: 224, b: 60 }).d), -ARROW_GAP)
  assert.ok(retryPath(a, { l: 124, t: 0, r: 224, b: 60 }).d.includes(`Q 50 -22 ${50 + CORNER} -22`))
  assert.equal(end(retrySidePath(a, { l: 0, t: 84, r: 100, b: 140 }).d), 100 + ARROW_GAP)
  assert.equal(end(loopPath(a).d), -ARROW_GAP)
  for (const lang of ['en', 'zh-CN'] as const) for (const step of ['local', 'issue', 'dispatch', 'conclusion', 'resume']) assert.ok(CATALOGS[lang].flow.kinds[step], `${lang} kind ${step}`)
  assert.deepEqual(['local', 'issue', 'conclusion', 'resume'].map((step) => CATALOGS['zh-CN'].flow.kinds[step]), ['本地', 'Multica', '结论', '接回'])
})

test('0.4.1 files: only the app\'s own artifacts route is followed, previews only for the allowlist, reasons in words', async () => {
  const { artifactHref, previewOf, fileSize, ARTIFACTS_PREFIX } = await import('../src/board.ts')
  const tasks = board.tasks.filter((task) => task.result.files?.length)
  const verified = tasks.find((task) => task.status_detail.reason_code === 'files_verified')!
  const rejected = tasks.find((task) => task.status_detail.reason_code === 'artifact_rejected')!
  const deck = verified.result.files![0]
  assert.equal(artifactHref(deck), deck.href) // downloaded, on the app's own route
  for (const file of rejected.result.files!) assert.equal(artifactHref(file), null) // rejected: no download
  const base = { ...deck }
  for (const href of ['https://evil.example/x', `${ARTIFACTS_PREFIX}../board`, `${ARTIFACTS_PREFIX}t/%2e%2e/x`, `${ARTIFACTS_PREFIX}t//x`, `${ARTIFACTS_PREFIX}t/a?b=1`])
    assert.equal(artifactHref({ ...base, href }), null, href)
  assert.equal(artifactHref({ ...base, status: 'pending' }), null)
  // preview allowlist: png jpg gif txt md csv json; never html/svg/pptx/pdf
  for (const name of ['a.png', 'a.JPG', 'a.gif', 'a.txt', 'a.md', 'a.csv', 'a.json']) assert.ok(previewOf(name), name)
  for (const name of ['a.html', 'a.htm', 'a.svg', 'deck.pptx', 'a.pdf', 'noext', 'a.png.html']) assert.equal(previewOf(name), null, name)
  assert.equal(previewOf('chart.png')?.mime, 'image/png')
  assert.equal(fileSize(8004), '7.8 KB'); assert.equal(fileSize(812), '812 B'); assert.equal(fileSize(null), null)
  // every rejection code in the fixture reads as a sentence, in both languages; unknown codes show themselves
  for (const lang of ['en', 'zh-CN'] as const) {
    const t = createText(lang)
    for (const file of rejected.result.files!) assert.doesNotMatch(t.fileReason(file.reason_code), /\(sha256_mismatch|attachment_not_declared\)|（/, `${lang} ${file.reason_code}`)
    assert.match(t.fileReason('download_http_503'), /503/)
    assert.match(t.fileReason('brand_new_code'), /brand_new_code/)
    for (const state of ['downloaded', 'rejected', 'pending']) assert.ok(t.result.fileStates[state])
    // the five new needs_confirm reasons each have a "what this means"
    for (const code of ['files_verified', 'artifact_pending', 'artifact_rejected', 'text_only', 'no_structured_result']) assert.ok(t.confirmMeaning[code], `${lang} ${code}`)
  }
  const zh = createText('zh-CN')
  assert.equal(zh.confirmMeaning.text_only, 'agent 交回了文字结论，没有文件或提交，请你看一下正文再决定。')
  assert.equal(zh.confirmMeaning.no_structured_result, 'agent 没有按格式交回结论，请你看一下正文再决定。')
  assert.equal(createText('en').confirmMeaning.text_only, 'The agent handed back a written result, with no files or commit. Read it, then decide.')
  assert.equal(zh.connect.meUnknown, '还没记下你的账号，下次同步会自动补上')
  // the fixture's new needs_confirm tasks all carry one of these codes
  for (const code of ['files_verified', 'artifact_rejected', 'text_only', 'no_structured_result']) assert.ok(board.tasks.some((task) => task.status_detail.reason_code === code), code)
})

test('run nodes: the device is the title, the executor joins the type line', async () => {
  const { splitRuntime } = await import('../src/lanes.ts')
  assert.deepEqual(splitRuntime({ name: 'Claude (build-host)', device_name: null }), { device: 'build-host', executor: 'Claude' })
  assert.deepEqual(splitRuntime({ name: 'Claude (ec2-cloud-runner-1)', device_name: 'ec2-cloud-runner-1' }), { device: 'ec2-cloud-runner-1', executor: 'Claude' })
  assert.deepEqual(splitRuntime({ name: 'my-box', device_name: null }), { device: 'my-box', executor: null })
  assert.deepEqual(splitRuntime(null), { device: null, executor: null })
  assert.equal(createText('zh-CN').flow.runKind(2, 'Claude'), '运行 · 第 2 次 · Claude')
  assert.equal(createText('en').flow.runKind(1, null), 'Run · attempt 1')
})

test('runtime label (④): one "machine · executor" form for every page', async () => {
  const { runtimeLabel } = await import('../src/lanes.ts')
  const rt = (name: string | null, device_name: string | null = null) => ({ id: 'rt-00000001-abcd', name, kind: 'unknown', status: 'online', device_name })
  assert.equal(runtimeLabel(rt('Claude (build-host)')), 'build-host · Claude')
  assert.equal(runtimeLabel(rt('Kiro (ec2-cloud-runner-1)', 'ec2-cloud-runner-1')), 'ec2-cloud-runner-1 · Kiro')
  assert.equal(runtimeLabel(rt('my-box')), 'my-box')
  assert.equal(runtimeLabel(rt(null)), 'rt-00000001-abcd')
})

test('auto-scroll: only as far as the current node needs, never past what keeps the first columns in view', async () => {
  const { scrollToShow } = await import('../src/lanes.ts')
  const view = { left: 0, right: 742 }
  // already clear of the right fade: no scroll
  assert.equal(scrollToShow(0, 74, view, { left: 400, right: 516 }), 0)
  // the last (waiting) node ends 74px past the edge: scroll to the end and no further (no right fade there)
  assert.equal(scrollToShow(0, 74, view, { left: 776, right: 816 }), 74)
  // a node mid-way past the right fade: just enough to clear the fade, not to the end
  assert.equal(scrollToShow(0, 152, view, { left: 620, right: 736 }), 34)
  // scrolled away, current node under the sticky lane names: back to the left edge
  assert.equal(scrollToShow(100, 152, view, { left: -24, right: 92 }), 0)
})

test('0.4.2/0.4.3 details: one failure reason everywhere, the backend orders the buttons, rejected files lead with a new task, counts come from the backend', async () => {
  const { deskCounts, fileProblems, localStepName, confirmTarget, NEEDS_CONSENT } = await import('../src/board.ts')
  const byStatus = (code: string) => board.tasks.find((task) => task.status_code === code)!
  const t = createText('zh-CN')
  // failed: the status block, the flow's result node and the result box all word the backend's one failure code
  const failed = byStatus('failed')
  assert.equal(failed.failure_code, 'runtime_reconnect_timeout')
  assert.equal(t.failureText(failed.failure_code).why, '跑这个 agent 的机器掉线后，没有及时连回来。')
  assert.equal(failed.decision_pending, true)
  assert.equal(byStatus('needs_confirm').decision_pending, false)
  assert.equal(t.decideEyebrow(t.statusWords('failed').label), '失败 · 等你决定')
  // stalled: rerun leads, cancel is a plain button; running with only cancel: nothing leads
  assert.deepEqual(byStatus('stalled').buttons, [{ action: 'rerun', primary: true }, { action: 'cancel', primary: false }])
  assert.deepEqual(byStatus('running').buttons, [{ action: 'cancel', primary: false }])
  // a result with rejected files: a new task leads, confirm follows; a clean one: confirm leads; rerun is last, details only
  const rejected = board.tasks.find((task) => task.status_detail.reason_code === 'artifact_rejected')!
  assert.deepEqual(fileProblems(rejected), { rejected: 2, pending: 0 })
  // 0.4.10: a rejected file still leads with a new task; 「提意见继续」 follows the confirm
  assert.deepEqual(rejected.buttons.map((b) => b.action), ['launch_again', 'confirm_result', 'add_feedback', 'abandon', 'rerun'])
  assert.equal(rejected.buttons[0].primary, true)
  const verified = board.tasks.find((task) => task.status_detail.reason_code === 'files_verified')!
  assert.deepEqual(verified.buttons.map((b) => b.action), ['confirm_result', 'add_feedback', 'launch_again', 'abandon', 'rerun'])
  assert.equal(confirmTarget(verified), verified.result.raw_ref.task_id)
  assert.ok(NEEDS_CONSENT.has('abandon'))
  assert.ok(t.result.rejectedHint(2).includes('2 个文件'))
  // the desk summary is the backend's per-column count
  assert.deepEqual(deskCounts(board.counts), { handing: 1, running: 7, unknown: 0 }) // 0.4.4: plus the auto-retried task; 0.4.6: plus flow step 3; 0.4.7: plus the collaborating task
  assert.equal(t.desk.summary(deskCounts({ ...board.counts, by_stage: { handing_off: 1, running: 0, unknown: 4 } }), 7), '交出中 1 · 运行中 0 · 暂时看不到 4 · 等你处理 7')
  // the ids the app writes itself never show as a step name
  assert.equal(localStepName(failed), null)
  assert.equal(localStepName(byStatus('running')), null)
  assert.equal(localStepName({ ...failed, local_step_id: 'e2e' }), 'e2e')
})

test('0.4.3 cancel or let go: every button the backend sends has words and, if it changes something, a confirm dialog', () => {
  for (const lang of ['en', 'zh-CN'] as const) {
    const t = createText(lang)
    for (const task of board.tasks) for (const { action } of task.buttons) {
      assert.notEqual(t.actionLabel(action), action, `${lang} ${action}`)
      if (['cancel', 'rerun', 'dismiss', 'abandon', 'confirm_result'].includes(action)) assert.ok((CATALOGS[lang].confirm as Record<string, unknown>)[action], `${lang} confirm.${action}`)
    }
    assert.ok(t.statusWords('abandoned').label && t.launch.againTitle('x') !== 'x')
  }
  const abandoned = board.tasks.find((task) => task.status_code === 'abandoned')!
  assert.deepEqual([abandoned.stage, abandoned.needs_user, abandoned.actions], ['ended', [], ['launch_again']])
  assert.equal(CATALOGS['zh-CN'].actions.abandon, '放弃（不接回）')
  assert.equal(CATALOGS['zh-CN'].actions.launch_again, '交新任务')
})

test('0.4.2 wrap-up: reruns that repeat attempt 1 get their own run nodes, each on its own runtime; node times are the attempt\'s; the local step is optional', async () => {
  const { laneFlow, runtimeOfNode } = await import('../src/lanes.ts')
  const task = board.tasks.find((item) => item.status_code === 'failed')!
  // live LIVE-41: the first run and two reruns, all attempt 1 in Multica; the last rerun ran on another runtime
  const first = { task_id: 't1', attempt: 1, status: 'completed', failure_reason: null, started_at: '2026-11-24T07:46:09Z', completed_at: '2026-11-24T07:46:37Z', superseded_by: null, runtime_status: 'online', runtime_id: 'rt-a', messages: [] }
  const second = { ...first, task_id: 't2', started_at: '2026-11-24T07:47:30Z', completed_at: '2026-11-24T07:47:57Z' }
  const third = { ...first, task_id: 't3', started_at: '2026-11-24T09:08:40Z', completed_at: '2026-11-24T09:08:53Z', runtime_id: 'rt-b' }
  const runs = laneFlow({ ...task, attempts: [first, second, third] }).nodes.filter((node) => node.step === 'run')
  assert.deepEqual(runs.map((node) => node.id), ['run:1', 'run:2', 'run:3'])
  assert.deepEqual(runs.map((node) => node.attemptNo), [1, 2, 3])
  assert.deepEqual(runs.map((node) => node.attempt?.task_id), ['t1', 't2', 't3'])
  assert.deepEqual(runs.map((node) => node.at), [first.started_at, second.started_at, third.started_at]) // P2-4: the attempt's own start
  const current = { id: 'rt-a', name: 'Claude (demo-rt-main)', kind: 'unknown', status: 'online' }
  const other = { id: 'rt-b', name: 'Claude (demo-rt-sweep)', kind: 'unknown', status: 'offline' }
  assert.equal(runtimeOfNode(runs[0], [current, other], current), current)
  assert.equal(runtimeOfNode(runs[2], [current, other], current), other) // not the agent's current runtime
  assert.deepEqual(runtimeOfNode(runs[2], [current], current), { id: 'rt-b', name: null, kind: 'unknown', status: 'online' }) // unknown runtime: its id, not the current one
  const old = laneFlow({ ...task, attempts: [{ ...first, runtime_id: undefined }] }).nodes.find((node) => node.step === 'run')!
  assert.equal(runtimeOfNode(old, [other], current), current) // older backend without runtime_id: the agent's runtime
  assert.equal(runtimeOfNode(laneFlow(task).nodes[0], [other], current), current) // non-run nodes keep the agent's runtime
  // P1-10: the form says the local step may be left empty, and never asks for it
  for (const lang of ['en', 'zh-CN'] as const) {
    const t = createText(lang)
    assert.match(t.launch.stepLabel, lang === 'en' ? /optional/ : /可以不填/)
    assert.doesNotMatch(t.friendly('missing_field'), lang === 'en' ? /local step/ : /本地步骤/)
  }
})

test('0.4.3 docs fixes: AgentCore is a pilot with its own device-name prefix; the Workspace ID hint is not the placeholder again', () => {
  for (const lang of ['en', 'zh-CN'] as const) {
    const c = CATALOGS[lang]
    // ⑧ the deploy wizard's runtime flows: each kind names its own guide, and nothing asks for a device name (the
    // deployment parameters make it: ec2-… / agentcore-…, checked with cfnDeviceName below)
    assert.match(c.dw.creates.agentcore.join(' '), /agentcore-bridge\/DEPLOY\.md/, lang)
    assert.match(c.dw.creates.ec2.join(' '), /ec2-runner\/README\.md/, lang)
    assert.doesNotMatch(JSON.stringify(c.dw), /SCRIPTS\.md|--device-name/, lang)
    assert.doesNotMatch(JSON.stringify(c.dw), /pilot\//, lang) // the files ship with the app: no repository path
    assert.match(c.flowA.agentcoreSoon, lang === 'en' ? /Verified live/ : /已实测验证/) // 0.4.5 (U-7): the evidence names moved to the docs
    assert.doesNotMatch(c.flowA.agentcoreSoon, lang === 'en' ? /isn’t available/ : /暂不支持/)
    assert.notEqual(c.connect.workspaceHint, c.connect.workspacePlaceholder)
    assert.match(c.connect.workspaceHint, /UUID/)
    assert.ok(c.wiz.pilot)
  }
})

// --- 0.4.4 (REVIEW_0.4.3 section 5) -------------------------------------------------------------------------------

test('U-1: a rerun and an automatic retry from the backend example draw each attempt once, with unique ids', async () => {
  const { laneFlow } = await import('../src/lanes.ts')
  // the agent's own attempts only: the 0.4.7 collaboration cases (another agent on the issue) have their own test
  const twoAttempts = board.tasks.filter((task) => (task.attempts?.length ?? 0) >= 2 && !task.attempts!.some((a) => a.role === 'collaborator'))
  // the example carries both shapes now (K-10): a rerun delivered again, and Multica's own retry still running
  assert.deepEqual(twoAttempts.map((task) => task.status_code).sort(), ['needs_confirm', 'running'])
  for (const task of twoAttempts) {
    assert.equal(task.timeline.filter((node) => node.node === 'run').length, 2, task.title) // the backend's shape: one run node per attempt
    const { nodes, edges } = laneFlow(task)
    const ids = nodes.map((node) => node.id)
    assert.equal(new Set(ids).size, ids.length, `${task.title}: ${ids.join(',')}`) // React keys
    assert.deepEqual(ids, ['local', 'issue', 'dispatch', 'run:1', 'run:2', 'conclusion', 'resume'])
    assert.equal(new Set(edges.map((edge) => `${edge.from}>${edge.to}`)).size, edges.length)
    assert.deepEqual(edges.filter((edge) => edge.state === 'retry').map((edge) => `${edge.from}>${edge.to}`), ['run:1>run:2'])
  }
  // no attempts listed (an older backend), two run nodes in the timeline: still numbered by place, never run:1 twice
  const rerun = twoAttempts.find((task) => task.status_code === 'needs_confirm')!
  assert.deepEqual(laneFlow({ ...rerun, attempts: [] }).nodes.filter((node) => node.step === 'run').map((node) => node.id), ['run:1', 'run:2'])
})

test('U-3: a Bot task confirmed on the page says the Bot is woken; any other task says only that it is recorded', async () => {
  const { resumedBy } = await import('../src/board.ts')
  const pending = board.tasks.find((task) => task.bot_pickup?.state === 'pending')!
  assert.equal(pending.status_code, 'resumed')
  assert.deepEqual(resumedBy('manual:x', pending.bot_pickup), { via: 'botPending', ref: null })
  assert.deepEqual(resumedBy('manual:x', { ...pending.bot_pickup!, state: 'done', bot_ref: 'bot:msg-7' }), { via: 'botDone', ref: 'bot:msg-7' })
  assert.deepEqual(resumedBy('manual:x', null), { via: 'manual', ref: null })
  for (const lang of ['en', 'zh-CN'] as const) {
    const c = CATALOGS[lang]
    for (const key of ['botPending', 'botDone']) assert.ok(c.flow.resumedBy[key], `${lang} ${key}`)
    assert.ok(c.resumedMeaning.botPending('Build Bot').includes('Build Bot') && c.confirm.confirmBot('Build Bot', null).includes('Build Bot'))
    assert.ok(c.toasts.confirmedBot('Build Bot').includes('Build Bot'))
  }
  const zh = CATALOGS['zh-CN']
  // the promise the page could not keep is gone: confirming on the page continues nothing by itself (F-1 / D-2)
  const said = [zh.confirm.confirm_result.body(null), zh.status.resumed.meaning, zh.toasts.confirmed, zh.flow.yourTurnDetail, zh.resumedMeaning.page].join(' ')
  assert.doesNotMatch(said, /本地流程(会|就)?从这里继续/)
  assert.match(zh.confirm.confirm_result.body(null), /不会替你继续任何步骤/)
  assert.match(zh.confirm.confirmBot('Build Bot', null), /叫醒 Build Bot.*只一次/)
  const en = JSON.stringify(CATALOGS.en.confirm.confirm_result.body(null)) + CATALOGS.en.status.resumed.meaning
  assert.doesNotMatch(en, /local flow continue/)
})

test('U-4: an assignment that keeps failing reads as failed with its own advice, never "keeps trying"', () => {
  for (const lang of ['en', 'zh-CN'] as const) {
    const t = createText(lang)
    const why = t.failureText('assign_forbidden')
    assert.equal(why.action, CATALOGS[lang].launchErrors.assignAction)
    assert.doesNotMatch(why.why, /keeps trying|会自动重试/)
    assert.doesNotMatch(t.reasonText('assign_forbidden'), /keeps trying|会自动重试/)
    assert.ok(t.assignRetrying('x').length > 1 && t.assignRetryingNext)
  }
})

test('U-6: "hand off a new task" is blocked, with a reason, whenever the app is not connected', async () => {
  const { launchBlocked } = await import('../src/board.ts')
  assert.equal(launchBlocked(board.connection), false)
  for (const status of ['not_connected', 'not_available'] as const) assert.equal(launchBlocked({ ...board.connection, status }), true)
  assert.equal(launchBlocked(null), true)
  for (const lang of ['en', 'zh-CN'] as const) assert.ok(CATALOGS[lang].launchBlocked)
})

test('F-3: the side path error has words for every step the backend records', () => {
  for (const lang of ['en', 'zh-CN'] as const) {
    const g = CATALOGS[lang].guide
    for (const step of ['push_all', 'follow_up', 'refresh_crew_bots', 'run', 'request_loop']) assert.ok(g.errorSteps[step], `${lang} ${step}`)
    assert.match(g.lastError('x', 'internal_ZeroDivisionError', 'now'), /internal_ZeroDivisionError/)
  }
  assert.equal(board.integrations?.last_error, null) // the example's side path ran cleanly
})

test('0.4.5: F-4 neutral confirm wording, U-7 no evidence names, U-8 preview-only wizard, PX-6 badge, PX-9 runtime words, PX-12 folding', async () => {
  const { badgeCount, splitNeeds, NEEDS_SHOWN } = await import('../src/board.ts')
  const { splitRuntime } = await import('../src/lanes.ts')
  for (const lang of ['en', 'zh-CN'] as const) {
    const c = CATALOGS[lang]
    // F-4: only a real commit claim talks about a commit; result_unverified keeps the neutral status sentence
    assert.doesNotMatch(c.status.needs_confirm.meaning, lang === 'en' ? /commit/i : /提交号/)
    assert.match(c.confirmMeaning.commit_unverified, lang === 'en' ? /commit/ : /提交号/)
    assert.ok(!('result_unverified' in c.confirmMeaning))
    // U-7: no internal evidence or window names in what users read
    assert.doesNotMatch(c.flowA.agentcoreSoon, /\bw2\b|REPORT-\d|LIVE-\d/)
    // U-8: the settings forms say up front that nothing is kept
    assert.match(c.wiz.previewOnly, lang === 'en' ? /nothing is saved/ : /不会保存/)
    // PX-6: one line under the connect step, with the count
    assert.match(c.guide.afterConnect(4), /4/)
    // PX-9: "Claude · on build-host", never "runs on Claude (build-host)"
    const { device, executor } = splitRuntime({ name: 'Claude (build-host)' })
    assert.equal(c.launch.runsOn(device!, executor), lang === 'en' ? 'Claude · on build-host' : 'Claude · 在 build-host 上')
    assert.doesNotMatch(c.launch.preview('ws', 'coder', c.launch.runsOn(device!, executor)), /\(build-host\)|（build-host）/)
    assert.equal(c.launch.runsOn('ec2-a', null), lang === 'en' ? 'runs on ec2-a' : '跑在 ec2-a 上')
    // PX-12
    assert.match(c.needs.more(3), /3/)
  }
  const need = (kind: string) => ({ kind, task_ref: kind === 'reconnect' ? null : kind, title: null, reason_code: '', primary_action: '', secondary_actions: [] }) as never
  assert.equal(badgeCount([need('reconnect')]), 0)
  assert.equal(badgeCount([need('reconnect'), need('confirm_result'), need('decide_failed')]), 2)
  const many = Array.from({ length: 7 }, (_, i) => i)
  assert.deepEqual(splitNeeds(many), { shown: many.slice(0, NEEDS_SHOWN), more: many.slice(NEEDS_SHOWN) })
  assert.deepEqual(splitNeeds([1, 2]), { shown: [1, 2], more: [] })
})

test('setup checklist (①): connect → an online runtime → an agent, and the first missing one leads', async () => {
  const { setupState } = await import('../src/board.ts')
  const off = { ...board.connection, status: 'not_connected' as const }
  const offline = board.runtimes.map((r) => ({ ...r, status: 'offline' }))
  assert.equal(setupState({ connection: off, runtimes: [], agents: [] }).next, 'connect')
  assert.equal(setupState({ connection: board.connection, runtimes: [], agents: [] }).next, 'runtime')
  assert.equal(setupState({ connection: board.connection, runtimes: offline, agents: board.agents }).next, 'runtime') // agents whose runtimes are all offline
  const noAgents = setupState({ connection: board.connection, runtimes: board.runtimes, agents: [] })
  assert.equal(noAgents.next, 'agent')
  assert.equal(noAgents.onlineRuntimes, board.runtimes.filter((r) => r.status === 'online').length)
  const online = board.agents.filter((a) => a.runtime?.status === 'online').length
  assert.ok(online > 0)
  assert.deepEqual(setupState(board), { done: { connect: true, runtime: true, agent: true }, next: 'launch', onlineRuntimes: noAgents.onlineRuntimes, onlineAgents: online })
})

// PR12_REVIEW.md 应修-1, the reviewer's repro: one runtime online with no agent on it, the only agent on an offline one.
test('setup checklist: agents that are all offline are not an agent to hand to (next stays on "agent", never "launch")', async () => {
  const { setupState } = await import('../src/board.ts')
  const on = { id: 'rt-on', name: 'Claude (device-a)', kind: 'personal_device', status: 'online' }
  const off = { id: 'rt-off', name: 'Claude (device-b)', kind: 'personal_device', status: 'offline' }
  const repro = { connection: { ...board.connection, status: 'connected' as const }, runtimes: [on, off], agents: [{ id: 'ag-1', name: 'a', runtime: off }] }
  assert.deepEqual(setupState(repro), { done: { connect: true, runtime: true, agent: false }, next: 'agent', onlineRuntimes: 1, onlineAgents: 0 })
  // and the same agent once its runtime is back
  assert.equal(setupState({ ...repro, agents: [{ id: 'ag-1', name: 'a', runtime: { ...off, status: 'online' } }] }).next, 'launch')
})

// PR12_REVIEW 应修-2, the reviewer's repro: the mock backend's noonline scenario (ui/dev/server.mjs), every runtime offline.
test('setup checklist: with every runtime offline the agent step never says "N you can hand work to"', async () => {
  const { setupDetails, setupState } = await import('../src/board.ts')
  const runtimes = board.runtimes.map((r) => ({ ...r, status: 'offline' }))
  const agents = board.agents.map((a) => ({ ...a, runtime: runtimes.find((r) => r.id === a.runtime?.id) ?? { ...a.runtime, status: 'offline' } }))
  const noonline = { ...board, runtimes, agents }
  assert.equal(setupState(noonline).done.agent, false)
  for (const lang of ['en', 'zh-CN'] as const) {
    const t = createText(lang)
    const details = setupDetails(t, noonline)
    assert.equal(details.agent, t.setup.agentsOffline(agents.length), lang)
    assert.notEqual(details.agent, t.setup.agentDone(agents.length), lang)
    assert.equal(details.runtime, t.setup.runtimeOffline(runtimes.length), lang)
  }
  assert.equal(setupDetails(createText('zh-CN'), noonline).agent, `已有 ${agents.length} 个，它们的运行时都不在线。`)
  // all online: the count is of agents that can take work now
  const live = board.agents.filter((a) => a.runtime?.status === 'online').length
  assert.equal(setupDetails(createText('zh-CN'), board).agent, `有 ${live} 个可以交活。`)
})

// ⑦ (AGENT_RUNTIME_P0_BATCH1_CHANGES.md, round 2): an empty state only says why; the checklist's current step is the only button.
test('Agents empty states carry no button, and they only show while the checklist (with its one button) does', async () => {
  const { setupState } = await import('../src/board.ts')
  const connected = { ...board.connection, status: 'connected' as const }
  // the two empty states: no runtime at all, and no agent at all (with or without an online runtime)
  for (const state of [{ runtimes: [], agents: [] }, { runtimes: board.runtimes, agents: [] }, { runtimes: board.runtimes.map((r) => ({ ...r, status: 'offline' })), agents: [] }]) {
    assert.notEqual(setupState({ connection: connected, ...state }).next, 'launch')
  }
  const source = readFileSync(new URL('../src/Agents.tsx', import.meta.url), 'utf8')
  const empties = [...source.matchAll(/className="ms-empty">([\s\S]*?)<\/div>/g)].map((match) => match[1])
  assert.equal(empties.length, 2)
  for (const body of empties) assert.doesNotMatch(body, /<button|onClick/)
})

test('V8 / B: the runtime flows of the deploy wizard: what, how to tell it worked and what if not on every step, the script steps in order', () => {
  for (const lang of ['en', 'zh-CN'] as const) {
    const c = CATALOGS[lang]
    for (const [flow, order] of [['agentcore', ['check', 'a', 'b3', 'b', 'c', 'net', 'verify']], ['ec2', ['check', 'a', 'b3', 'c', 'net', 'verify']]] as const) {
      for (const item of FLOW_STEPS[flow]) {
        const words = c.dw.steps[item.id]
        assert.ok(words.title && words.what && words.check && words.errors.length, `${lang} ${flow} ${item.id}`)
      }
      // the files step copies the deployment files out of the app folder (no repository); the runner needs ec2-runner too
      const files = stepView(flow, 'rFiles', {}).commands[0].command
      assert.match(files, /^mkdir -p ~\/agent-space-deploy && cp -R "\$\{KIROCREW_HOME:-\$HOME\/\.kiro\/crew\}\/apps\/agent-space-multica\/deploy\/agentcore-bridge"/)
      assert.equal(files.includes('/deploy/ec2-runner"'), flow === 'ec2', `${lang} ${flow}`)
      // Every step of provision.sh that needs running is its own step, in order; the runner has no step b.
      const runs = FLOW_STEPS[flow].flatMap((item) => stepView(flow, item.id, {}).commands.map((cmd) => cmd.command)).filter((cmd) => cmd.includes('provision.sh'))
      for (const cmd of runs) assert.match(cmd, /^bash agentcore-bridge\/deployment\/provision\.sh my-deploy\.json [a-z0-9]+$/)
      assert.deepEqual(runs.map((cmd) => cmd.split(' ').pop()), order, `${lang} ${flow}`)
    }
    assert.match(c.dw.agentcoreUnsupported, /MCP/)
    assert.match(c.dw.agentcoreUnsupported, /skills/)
    assert.match(c.dw.agentcoreUnsupported, /custom_env/)
    assert.match(c.dw.creates.agentcore.join(' '), /asx-addon/) // ruled 2026-11-26: path (a) needs asx-addon before stack C
    assert.doesNotMatch(c.flowA.cloud.hint + c.flowA.agentcoreSoon, lang === 'en' ? /doesn’t create it in AWS/ : /这一版 App 不在 AWS 里建它/)
    assert.match(c.dw.cmd.deployAll, /a, b3, b, c|a、b3、b、c/) // deploy in one go is a fold for experienced users
  }
  assert.match(CATALOGS['zh-CN'].dw.flows.agentcore.title, /运行时/)
  assert.match(CATALOGS.en.dw.flows.agentcore.title, /runtime/)
  assert.match(CATALOGS['zh-CN'].dw.agentcoreUnsupported, /只允许/)
})

test('0.4.6 flow grouping: the example flow, one mark per flow across columns, chip and chain words in both languages', async () => {
  const { flowMarks, flowName, FLOW_MARKS } = await import('../src/board.ts')
  const steps = board.tasks.filter((task) => task.flow)
  // the example's one flow: four steps (step 3 cancelled, then handed off again as step 4), each its own card,
  // in four different columns
  assert.equal(steps.length, 4)
  assert.equal(new Set(steps.map((task) => task.flow!.id)).size, 1)
  assert.deepEqual(steps.map((task) => [task.flow!.step, task.status_code]).sort(), [[1, 'resumed'], [2, 'needs_confirm'], [3, 'cancelled'], [4, 'running']])
  assert.equal(new Set(steps.map((task) => task.stage)).size, 4)
  const flow = steps[0].flow!
  assert.equal(flowName(flow), 'Agent Space intro pack')
  assert.equal(flowName({ ...flow, title: null }), flow.steps[0].title)
  assert.ok(flow.needs_user) // step 2 waits for your OK, so the whole chain says so
  assert.deepEqual(flow.steps.map((step) => step.status_code), ['resumed', 'needs_confirm', 'cancelled', 'running'])
  assert.deepEqual(steps.find((task) => task.flow!.step === 2)!.flow!.parent_ref, flow.steps[0].ref)
  // standalone tasks stay out of every flow, and one flow keeps one mark wherever its cards sit
  assert.ok(board.tasks.filter((task) => !task.flow).length > 0)
  const marks = flowMarks(board.tasks)
  assert.equal(marks.size, 1)
  assert.equal(marks.get(flow.id), 0)
  const many = Array.from({ length: FLOW_MARKS + 1 }, (_, i) => ({ ...steps[0], flow: { ...flow, id: `f${i}` } }))
  assert.deepEqual([...flowMarks(many).values()], [0, 1, 2, 3, 4, 5, 0])
  // the words: 「流程」 in Chinese, flow in English, same shape on both sides
  const zh = createText('zh-CN'), en = createText('en')
  assert.equal(zh.flowGroup.chip(2), '流程 · 第 2 步')
  assert.equal(en.flowGroup.chip(2), 'Flow · step 2')
  assert.equal(zh.flowGroup.named('介绍材料包'), '流程 · 介绍材料包')
  assert.match(zh.flowGroup.chipTitle('介绍材料包', 2, 3), /第 2 步.*已交出 3 步/)
  assert.deepEqual(Object.keys(CATALOGS['zh-CN'].flowGroup).sort(), Object.keys(CATALOGS.en.flowGroup).sort())
  // the card shows the chip and the details show the chain (rendering only: the backend says which flow)
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  assert.match(app, /<FlowChip task=\{task\}/)
  const detail = readFileSync(new URL('../src/Detail.tsx', import.meta.url), 'utf8')
  assert.match(detail, /<FlowSteps task=\{task\}/)
})

test('B: the CloudFormation guide writes the parameter file, the commands and the console links from the fields', async () => {
  const { CFN_DEFAULTS, CFN_PARAM_KEYS, cfnCommands, cfnConsoleLinks, cfnDeviceName, cfnJson, cfnParams, cfnProblems } = await import('../src/cfnGuide.ts')
  // an empty form: every required value stays a placeholder (the script stops on it) and is flagged here
  const empty = cfnParams('ec2', CFN_DEFAULTS)
  assert.deepEqual(Object.keys(empty), [...CFN_PARAM_KEYS])
  assert.equal(empty.PLATFORM, 'ec2')
  assert.match(empty.VPC_ID, /^<.+>$/)
  assert.equal(cfnProblems(CFN_DEFAULTS).vpcId, 'missing')
  // a bad value is caught with the template's own pattern; a good one passes
  assert.equal(cfnProblems({ ...CFN_DEFAULTS, subnetId: 'subnet-XYZ' }).subnetId, 'invalid')
  assert.equal(cfnProblems({ ...CFN_DEFAULTS, subnetId: 'subnet-0123456789abcdef0' }).subnetId, undefined)
  // a loopback Multica address (an SSM port forward) can never be reached from the runtime host: refused, with a reason
  for (const url of ['http://127.0.0.1:8080', 'http://localhost:8080', 'http://[::1]:8080', 'http://0.0.0.0']) {
    assert.equal(cfnProblems({ ...CFN_DEFAULTS, multicaServerUrl: url }).multicaServerUrl, 'loopback', url)
  }
  for (const url of ['https://multica.example.com', 'http://10.0.1.5:8080', 'http://internal-alb.example']) {
    assert.equal(cfnProblems({ ...CFN_DEFAULTS, multicaServerUrl: url }).multicaServerUrl, undefined, url)
  }
  for (const lang of ['en', 'zh-CN'] as const) assert.ok(createText(lang).dw.problems.loopback.length > 0)
  // no model-region field: the role allows the foundation model in every region, only through the profile
  assert.ok(!('FOUNDATION_MODEL_REGIONS' in empty))
  // the device name and the file name follow the deployment parameters
  assert.equal(cfnDeviceName('agentcore', { deploymentName: 'demo', purpose: 'main' }), 'agentcore-demo-rt-main')
  assert.equal(cfnDeviceName('ec2', { deploymentName: 'demo', purpose: 'main' }), 'ec2-demo-rt-main')
  assert.ok(JSON.parse(cfnJson('agentcore', { ...CFN_DEFAULTS, deploymentName: 'demo' })).PAT_SECRET_NAME.includes('demo-main'))
  // commands: the profile placeholder until it is typed, then the typed profile; every script step on the same file
  // first the copy out of the app folder, the same command the wizard's files step shows
  for (const platform of ['ec2', 'agentcore'] as const) {
    const first = cfnCommands(platform, CFN_DEFAULTS)[0]
    assert.equal(first.key, 'getFiles')
    assert.equal(first.command, stepView(platform, 'rFiles', {}).commands[0].command, platform)
  }
  assert.match(cfnCommands('ec2', CFN_DEFAULTS)[1].command, /--profile <aws-profile>$/)
  assert.match(cfnCommands('ec2', { awsProfile: 'test' })[1].command, /^aws sts get-caller-identity --profile test$/)
  assert.deepEqual(cfnCommands('ec2', CFN_DEFAULTS).slice(2).map((item) => item.command.split(' ').slice(-2).join(' ')),
    ['my-deploy.json check', 'my-deploy.json deploy', 'my-deploy.json a', 'my-deploy.json b3', 'my-deploy.json c', 'my-deploy.json net', 'my-deploy.json verify', 'my-deploy.json cleanup'])
  assert.ok(cfnCommands('agentcore', CFN_DEFAULTS).some((item) => item.key === 'b'))
  for (const lang of ['en', 'zh-CN'] as const) for (const item of cfnCommands('agentcore', CFN_DEFAULTS)) assert.ok(CATALOGS[lang].dw.cmd[item.key], `${lang} ${item.key}`)
  // console links only for a real region, and always https on the AWS console
  assert.deepEqual(cfnConsoleLinks({ region: 'nowhere' }), [])
  const links = cfnConsoleLinks({ region: 'us-east-1' })
  assert.deepEqual(links.map((link) => link.key), ['stacks', 'create', 'secrets', 'models', 'subnets'])
  for (const link of links) assert.match(link.url, /^https:\/\/us-east-1\.console\.aws\.amazon\.com\//)
  // the copy for every field exists in both languages (the wizard's names for the runtime fields), and the wizard
  // renders no device-name input and sends nothing anywhere
  const words: Record<string, string> = { awsProfile: 'profile', expectedAccount: 'rAccount', region: 'rRegion', deploymentName: 'rDeploymentName', instanceType: 'rInstanceType' }
  for (const lang of ['en', 'zh-CN'] as const) {
    for (const key of Object.keys(CFN_DEFAULTS)) assert.ok(CATALOGS[lang].dw.fields[words[key] ?? key]?.label, `${lang} ${key}`)
  }
  const panel = readFileSync(new URL('../src/DeployWizard.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(panel, /fetch\(|XMLHttpRequest|useAppApi|amazonaws\.com\/[a-z]/)
})

test('flow timeline: a step draws its whole flow in one lane chart, joined pick-up to hand-off; a lone task is unchanged', async () => {
  const { flowLanes, laneFlow, taskOfNode, flowTracks, columnOf, tabStop, currentLaneNode } = await import('../src/lanes.ts')
  const steps = board.tasks.filter((task) => task.flow).sort((a, b) => a.flow!.step! - b.flow!.step!)
  const deck = steps[1]
  const lanes = flowLanes(deck, board.tasks)
  // every handed-off step, in flow order, the cancelled one included; step 2 is the current one
  assert.deepEqual(lanes.segments!.map((seg) => [seg.step, seg.task.status_code, seg.current]),
    [[1, 'resumed', false], [2, 'needs_confirm', true], [3, 'cancelled', false], [4, 'running', false]])
  assert.deepEqual(lanes.missing, [])
  // each step is its own whole chain, ids prefixed so they stay unique, in one flat order for the arrow keys
  for (const seg of lanes.segments!) {
    const own = laneFlow(seg.task)
    assert.deepEqual(lanes.nodes.slice(seg.first, seg.first + seg.count).map((node) => node.id), own.nodes.map((node) => `s${seg.step}:${node.id}`))
    assert.equal(lanes.nodes[seg.first].step, 'local')
  }
  assert.equal(new Set(lanes.nodes.map((node) => node.id)).size, lanes.nodes.length)
  // the cancelled step is drawn as cancelled
  const dropped = lanes.segments![2]
  assert.equal(lanes.nodes.slice(dropped.first, dropped.first + dropped.count).find((node) => node.step === 'conclusion')!.state, 'cancelled')
  // joins (drawn thick and solid, labelled "continues step n"), each from the step it was handed off from: step 1's
  // pick-up is done, so 1 -> 2 is green; step 2 waits for your OK, so 2 -> 3 is not yet; step 4 continues step 2, so
  // its join comes from step 2's pick-up over the cancelled step 3 ("skip"), and nothing leaves step 3
  const joins = lanes.edges.filter((edge) => edge.from.split(':')[0] !== edge.to.split(':')[0])
  assert.ok(joins.every((edge) => edge.join))
  assert.deepEqual(joins.map((edge) => [edge.from, edge.to, edge.state, edge.continues, edge.skip ?? false]), [
    ['s1:resume', 's2:local', 'done', 1, false], ['s2:resume', 's3:local', 'pending', 2, false], ['s2:resume', 's4:local', 'pending', 2, true]])
  assert.ok(!lanes.edges.some((edge) => edge.from.startsWith('s3:') && !edge.to.startsWith('s3:')))
  // with step 2 no longer on the desk, step 4 falls back to the step drawn before it
  const noParent = flowLanes(steps[3], board.tasks.filter((task) => task.ref !== steps[1].ref))
  assert.deepEqual(noParent.edges.filter((edge) => edge.join).map((edge) => [edge.from, edge.to, edge.skip ?? false]), [['s1:resume', 's3:local', false], ['s3:resume', 's4:local', false]])
  assert.ok(lanes.edges.filter((edge) => !joins.includes(edge)).every((edge) => !edge.join))
  // a node belongs to its own step's card (its details show that task), and only step 2's pick-up is "your turn"
  assert.equal(taskOfNode(lanes, 's3:issue', deck).ref, dropped.ref)
  assert.deepEqual(lanes.segments!.map((seg) => seg.yours), [null, 's2:resume', null, null])
  // a step the desk no longer keeps is not drawn and is named instead
  const partial = flowLanes(deck, board.tasks.filter((task) => task.ref !== steps[0].ref))
  assert.deepEqual([partial.segments!.map((seg) => seg.step), partial.missing], [[2, 3, 4], [1]])
  // a task outside a flow: exactly laneFlow(task), no step groups
  const lone = board.tasks.find((task) => !task.flow)!
  assert.deepEqual(flowLanes(lone, board.tasks), { ...laneFlow(lone), segments: null, missing: [] })
  // nodes keep their fixed width (a long flow scrolls instead of squeezing); one wider join column between steps,
  // so every node after a step boundary moves one grid column right
  const tracks = flowTracks(lanes.nodes, lanes.segments!).split(' ')
  assert.deepEqual([tracks.filter((track) => track === 'var(--ms-col)').length, tracks.filter((track) => track === 'var(--ms-join)').length], [lanes.nodes.length, 3])
  const fourth = lanes.segments![3]
  assert.deepEqual([columnOf(0, lanes.segments), columnOf(fourth.first, lanes.segments), columnOf(4, null)], [2, fourth.first + 2 + 3, 6])
  assert.equal(tracks[columnOf(fourth.first, lanes.segments) - 2], 'var(--ms-col)') // the track the node lands in is a node column
  // the chart: one group per step, labelled by its "Step n · title" header; the container scrolls sideways
  const source = readFileSync(new URL('../src/LaneFlow.tsx', import.meta.url), 'utf8')
  assert.match(source, /role="group" aria-labelledby=\{`ms-flow-step-\$\{seg\.step\}`\}/)
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
  assert.match(css, /\.ms-lanes__scroll \{[^}]*overflow-x: auto/)
  assert.match(css, /\.ms-lanes__group \{ display: contents; \}/)
  for (const lang of ['en', 'zh-CN'] as const) {
    const t = createText(lang)
    assert.ok(t.flowGroup.laneStep(2, 'x').includes('2') && t.flowGroup.laneHint && t.flowGroup.laneLabel('x').includes('x') && t.flowGroup.laneMissing('1').includes('1'))
  }
  assert.equal(createText('zh-CN').flowGroup.laneStep(2, '做 PPT'), '第 2 步 · 做 PPT')
  assert.equal(createText('en').flowGroup.laneStep(2, 'Build the deck'), 'Step 2 · Build the deck')
  // P21-4: after switching from a flow step to a lone task, the focused id of the step before is not in the new chart,
  // so the Tab stop falls back to the new current node: exactly one node takes Tab
  const loneNodes = flowLanes(lone, board.tasks).nodes
  const stop = tabStop(loneNodes, 's2:resume', currentLaneNode(loneNodes))
  assert.equal(loneNodes.filter((node) => node.id === stop).length, 1)
  assert.equal(stop, currentLaneNode(loneNodes))
  assert.equal(tabStop(lanes.nodes, 's3:issue', 's2:resume'), 's3:issue') // a node still drawn keeps it
  assert.equal(tabStop(loneNodes, null, null), loneNodes[0].id)
  assert.match(source, /tabIndex=\{tab === node\.id \? 0 : -1\}/)
  assert.match(source, /if \(switched\) \{\s*setFocused\(now\)/)
})

test('lane chart: screen readers hear the nodes\' own words, never an internal id (P21-3)', async () => {
  const source = readFileSync(new URL('../src/LaneFlow.tsx', import.meta.url), 'utf8')
  // node labels and the link list are built from nodeName (the face's type and title), not from node ids
  assert.match(source, /aria-label=\{`\$\{nodeName\(node\)\} · /)
  assert.match(source, /t\.flow\.edge\(nodeName\(a\), nodeName\(b\), state\)/)
  assert.doesNotMatch(source, /t\.flow\.edge\(edge\.from/)
  assert.doesNotMatch(source, /aria-label=\{[^}]*node\.id/)
  for (const lang of ['en', 'zh-CN'] as const) {
    const said = createText(lang).flowGroup.laneJoin(2, 4, 'x')
    assert.ok(said.includes('2') && said.includes('4') && !said.includes('s2:'), said)
  }
  assert.equal(createText('zh-CN').flowGroup.laneJoin(2, 4, '还没到'), '第 2 步接回 → 第 4 步发起（还没到）')
})

test('auto-scroll never leaves a node cut at the left edge (P21-6)', async () => {
  const { snapLeft, LANE_NAMES_PX, EDGE_FADE_PX, SNAP_MARGIN } = await import('../src/lanes.ts')
  // nodes 120px wide with 40px channels, starting at 92 (after the lane names and the first channel)
  const boxes = Array.from({ length: 8 }, (_, i) => ({ l: 92 + i * 160, r: 212 + i * 160 }))
  const edge = (left: number) => left + LANE_NAMES_PX + Math.min(EDGE_FADE_PX, left) + SNAP_MARGIN
  const whole = (left: number) => boxes.every((box) => box.r <= left + LANE_NAMES_PX + SNAP_MARGIN || box.l >= edge(left))
  // scrolled so node 2 (l 412) is cut by the edge: the target (node 4) still fits, so node 2 is shown whole
  const target = boxes[4]
  const shown = snapLeft(380, 1000, 780, boxes, target)
  assert.equal(shown, 412 - LANE_NAMES_PX - EDGE_FADE_PX - SNAP_MARGIN)
  assert.ok(boxes[2].l >= edge(shown) && target.r <= shown + 780 - EDGE_FADE_PX)
  // the target only just fits: showing the cut node would push it out, so the view moves on to the next node
  const far = boxes[7]
  const moved = snapLeft(far.r - 780 + EDGE_FADE_PX, 1000, 780, boxes, far)
  assert.ok(whole(moved), `left ${moved}`)
  assert.ok(far.r <= moved + 780 - (moved >= 1000 ? 0 : EDGE_FADE_PX) || moved === 1000)
  // at the start, or with no node cut, nothing moves
  assert.equal(snapLeft(0, 1000, 780, boxes, target), 0)
  const clean = boxes[3].l - LANE_NAMES_PX - EDGE_FADE_PX - SNAP_MARGIN
  assert.equal(snapLeft(clean, 1000, 780, boxes, target), clean)
})

test('0.4.7 agent to agent: another agent\'s runs get their own lane, numbered within that agent, linked from who called them', async () => {
  const { laneFlow, lanesOf, LANES, currentLaneNode, dropPath, ARROW_GAP } = await import('../src/lanes.ts')
  const collaborating = board.tasks.find((task) => task.status_detail.reason_code === 'collaborating')!
  const roundTrip = board.tasks.find((task) => task.title === 'Draft the API migration note')!
  // the agent delivered and asked the reviewer in; the reviewer still runs: the card says so, by name
  assert.equal(collaborating.status_code, 'running')
  assert.equal(collaborating.status_detail.task_status, 'running')
  assert.equal(collaborating.status_detail.collaborator?.name, 'team-reviewer')
  const t = createText('zh-CN')
  assert.equal(t.collab.meaning('coder', 'team-reviewer'), 'coder 已交付一轮，team-reviewer 正在处理，等它结束再定结论。')
  // review X-1: never cancel (it used to void the delivered round); the words say how to stop the other agent.
  // 0.5.1: the one button is rerun, greyed (not primary) with why: a rerun would replace the round the reviewer works on
  assert.deepEqual([collaborating.actions, collaborating.buttons, collaborating.card_action.action], [['rerun'], [{ action: 'rerun', primary: false }], 'view'])
  assert.equal(collaborating.rerun_blocked, 'rerun_while_collaborating')
  assert.match(t.collab.next('coder', 'team-reviewer'), /要停下 team-reviewer，等它结束，或在 Multica 里停掉它/)
  for (const lang of ['en', 'zh-CN'] as const) assert.ok(CATALOGS[lang].errors.task_finished, lang)
  // one more lane, only when another agent ran; its run is round 1 of that agent, called from the agent's own run
  const live = laneFlow(collaborating)
  assert.deepEqual(lanesOf(live.nodes), [...LANES, 'collab'])
  assert.deepEqual(live.nodes.filter((n) => n.step === 'run').map((n) => [n.lane, n.role, n.attemptNo]), [['runtime', 'assignee', 1], ['collab', 'collaborator', 1]])
  assert.equal(currentLaneNode(live.nodes), 'run:2') // the run the step waits on
  const into = live.edges.find((e) => e.to === 'run:2')!
  assert.deepEqual([into.from, into.call, into.state], ['run:1', true, 'active'])
  // the agent's own chain goes on past the collaborator: its result comes from its own run, never the reviewer's
  assert.equal(live.edges.find((e) => e.to === 'conclusion')!.from, 'run:1')
  assert.ok(!live.edges.some((e) => e.state === 'retry'))
  // round trip: the reviewer asked the agent back; the agent's round 2 is linked from the reviewer, and is "its" round 2
  const back = laneFlow(roundTrip)
  assert.deepEqual(back.nodes.filter((n) => n.step === 'run').map((n) => [n.lane, n.attemptNo, n.attempt?.trigger?.kind, n.attempt?.trigger?.by_name]),
    [['runtime', 1, 'assign', null], ['collab', 1, 'mention', 'coder'], ['runtime', 2, 'mention', 'team-reviewer']])
  assert.deepEqual(back.edges.filter((e) => e.call).map((e) => `${e.from}>${e.to}`), ['run:1>run:2', 'run:2>run:3'])
  assert.equal(back.edges.find((e) => e.to === 'conclusion')!.from, 'run:3')
  // a task without collaborators keeps its three lanes and its old links
  const lone = laneFlow(board.tasks.find((task) => task.status_code === 'running' && !task.status_detail.reason_code)!)
  assert.deepEqual(lanesOf(lone.nodes), LANES)
  assert.ok(!lone.edges.some((e) => e.call))
  // a call into the lane below leaves from the caller's bottom and turns once, clear of both nodes
  const drop = dropPath({ l: 0, t: 0, r: 120, b: 80 }, { l: 160, t: 120, r: 280, b: 200 })
  assert.match(drop.d, /^M 60 80 V \d+ Q 60 160 \d+ 160 H (\d+)$/)
  assert.equal(Number(drop.d.split(' ').at(-1)), 160 - ARROW_GAP)
  // words in both languages, and the error the cancel/rerun of another agent's run answers
  for (const lang of ['en', 'zh-CN'] as const) {
    const c = createText(lang)
    for (const kind of ['mention', 'reassign', 'wakeup', 'other']) assert.ok(c.flow.trigger(kind, 'x'), `${lang} ${kind}`)
    assert.ok(c.flow.lanes.collab.label && c.flow.collabKind(1) && c.flow.collabNote && c.collab.next('x'))
    assert.ok(CATALOGS[lang].errors.not_assignee_task, lang)
  }
  assert.equal(createText('zh-CN').flow.trigger('mention', 'coder'), '被 coder 的评论 @ 叫起')
  // review N-1: a step header's name keeps "Step n" apart from its title, so a narrow name never loses which step it is
  const source = readFileSync(new URL('../src/LaneFlow.tsx', import.meta.url), 'utf8')
  assert.match(source, /<strong><span>\{t\.flowGroup\.step\(seg\.step\)\}<\/span>/)
  assert.match(source, /--ms-step-room/)
})

test('0.4.7: a loopback server address opens the web address field; the board carries the web address and its hint', () => {
  for (const url of ['http://127.0.0.1:18080', 'http://localhost:8080', 'http://[::1]:8080', ' http://127.0.0.2:8080 ']) assert.equal(isLoopbackUrl(url), true, url)
  for (const url of ['https://multica.example.com', 'http://10.0.0.5:8080', 'http://127.0.0.1.example.com', '', 'not a url', null, undefined]) assert.equal(isLoopbackUrl(url), false, String(url))
  // the backend's example is a loopback port-forward saved without a separate web address: not set (null), and the page hints
  assert.equal(board.connection.web_url, null)
  assert.equal(board.connection.web_url_hint, true)
  for (const lang of ['en', 'zh-CN'] as const) {
    const c = CATALOGS[lang].connect
    for (const key of ['webUrl', 'webUrlNotSet', 'webUrlEdit', 'webUrlSave', 'webUrlCancel', 'webUrlHelp', 'webUrlHint', 'webUrlLinkHint', 'webUrlFix'] as const) assert.ok(c[key].trim(), `${lang}: ${key}`)
    assert.match(c.webUrlHint, /3000/)
    assert.match(CATALOGS[lang].toasts.webUrlSaved('http://127.0.0.1:3000'), /127\.0\.0\.1:3000/)
  }
})

test('0.4.7: both ways of connecting send the web address (the paste form used to drop it)', () => {
  const fields = { url: 'http://127.0.0.1:18080', workspace: 'ws-1', pat: 'x', storage: 'file' as const, webUrl: 'http://127.0.0.1:3000', locale: 'en' }
  const paste = connectRequest('paste', fields)
  assert.equal(paste.path, '/connection')
  assert.equal(paste.body.web_url, 'http://127.0.0.1:3000')
  assert.deepEqual(Object.keys(paste.body).sort(), ['multica_url', 'pat', 'storage', 'web_url', 'workspace_id'])
  const browser = connectRequest('browser', fields)
  assert.equal(browser.path, '/login/start')
  assert.equal(browser.body.app_url, 'http://127.0.0.1:3000')
  assert.equal('pat' in browser.body, false) // the browser sign-in never carries a token from the page
})

test('PR26 recheck S-1: change the web address on the card, then reconnect in the same drawer: the new one is sent', () => {
  const API = 'http://127.0.0.1:18080', WEB = 'http://127.0.0.1:3000'
  const fields = { url: API, workspace: 'ws-1', pat: 'x', storage: 'file' as const, locale: 'en' }
  // the drawer opened while no web address was saved: the form's field starts empty
  let field = ''
  // the card saves 3000; the board's connection.web_url goes null -> 3000 and the mounted form follows it
  field = formWebUrl(field, null, WEB)
  assert.equal(field, WEB)
  for (const mode of ['paste', 'browser'] as const) {
    const body = connectRequest(mode, { ...fields, webUrl: field }).body
    assert.equal(mode === 'paste' ? body.web_url : body.app_url, WEB, `${mode} keeps the address just saved`)
  }
  // cleared on the card: the field follows back to empty (links use the server address)
  assert.equal(formWebUrl(WEB, WEB, null), '')
  // the user already typed something else into the form's field: a save elsewhere does not overwrite it
  assert.equal(formWebUrl('http://127.0.0.1:4000', null, WEB), 'http://127.0.0.1:4000')
  assert.equal(formWebUrl('http://127.0.0.1:4000', WEB, 'http://127.0.0.1:3001'), 'http://127.0.0.1:4000')
  // nothing changed: the field stays as it is
  assert.equal(formWebUrl(WEB, WEB, WEB), WEB)
})

test('0.4.8: browser sign-in on a port-forward needs the web address (it opened <server>/login, a 404)', () => {
  const API = 'http://127.0.0.1:18080'
  for (const web of ['', '   ', API, `${API}/`]) assert.equal(loginNeedsWebUrl(API, web), true, JSON.stringify(web))
  assert.equal(loginNeedsWebUrl('http://localhost:8080', ''), true)
  assert.equal(loginNeedsWebUrl(API, 'http://127.0.0.1:3000'), false)
  // a public https one-origin deployment keeps the fallback on the server address
  assert.equal(loginNeedsWebUrl('https://multica.example.com', ''), false)
  assert.equal(loginNeedsWebUrl('https://multica.example.com', 'https://multica.example.com'), false)
  // the waiting card names the origin the sign-in page opens on
  assert.equal(loginOrigin('http://127.0.0.1:3000/login?cli_callback=x&cli_state=y'), 'http://127.0.0.1:3000')
  assert.equal(loginOrigin(null), null)
  assert.equal(loginOrigin('not a url'), null)
  for (const lang of ['en', 'zh-CN'] as const) {
    const text = createText(lang)
    assert.match(text.friendly('web_url_required'), /3000/)
    assert.match(CATALOGS[lang].login.opens('http://127.0.0.1:3000'), /127\.0\.0\.1:3000/)
    // placeholders read as examples, never like a value someone typed
    assert.match(CATALOGS[lang].login.webUrlPlaceholder, /^(e\.g\.|例如) /)
    assert.match(CATALOGS[lang].connect.urlPlaceholder, /^(e\.g\.|例如) /)
  }
})

test('0.4.10 continue with feedback: the same text rules as the backend, a consent action, your feedback drawn in your lane', async () => {
  assert.equal(feedbackTextProblem('Shorten it to three lines.'), null)
  assert.equal(feedbackTextProblem('  '), 'feedback_empty')
  assert.equal(feedbackTextProblem('ask @reviewer too'), 'mention_not_allowed')
  assert.equal(feedbackTextProblem('see [b](mention://agent/x)'), 'mention_not_allowed')
  assert.equal(feedbackTextProblem('mail dev@example.com'), null)
  assert.equal(feedbackTextProblem(' /NOTE later'), 'feedback_note_prefix')
  assert.equal(feedbackTextProblem('x'.repeat(4001)), 'feedback_too_long')
  assert.ok(NEEDS_CONSENT.has('add_feedback'))
  const { laneFlow } = await import('../src/lanes.ts')
  const task = board.tasks.find((item) => item.status_code === 'needs_confirm' && (item.attempts ?? []).length)
  assert.ok(task?.attempts?.length, 'the sample board has a result waiting for confirmation, with its runs')
  const first = task.attempts[0]
  const fed = { ...task, attempts: [first, { ...first, task_id: 'next', attempt: 2, trigger: { kind: 'feedback', by_agent_id: null, by_name: null } }] }
  const { nodes, edges } = laneFlow(fed)
  const feedback = nodes.find((node) => node.step === 'feedback')
  assert.ok(feedback, 'a "your feedback" node')
  assert.equal(feedback.lane, 'crew')
  assert.equal(feedback.taskId, 'next') // 0.5.1: the run whose trigger comment the node reads its words from
  const next = nodes[nodes.indexOf(feedback) + 1]
  assert.equal(next?.step, 'run')
  assert.deepEqual(edges.find((edge) => edge.to === next.id), { from: feedback.id, to: next.id, state: 'done', call: true })
  // the round the feedback continued from is marked as replaced (#43 recheck suggestion 3)
  const { retiredByFeedback } = await import('../src/board.ts')
  const retired = { ...fed, feedback: { ...(task.feedback ?? { rounds_used: 1, available: false, final_task_id: null, reason: null, task_count: 2, many_tasks: false }), retired_task_ids: [first.task_id] } }
  assert.equal(retiredByFeedback(retired, first.task_id), true)
  assert.equal(retiredByFeedback(retired, 'next'), false)
  assert.equal(retiredByFeedback(task, first.task_id), Boolean(task.feedback?.retired_task_ids?.includes(first.task_id)))
  for (const lang of ['en', 'zh-CN'] as const) {
    const f = CATALOGS[lang].feedback
    assert.equal(f.consequences.length, 4, lang)
    assert.ok(CATALOGS[lang].actions.add_feedback && CATALOGS[lang].flow.kinds.feedback && CATALOGS[lang].reasons.feedback_waiting && CATALOGS[lang].reasons.feedback_given_up, lang)
    assert.ok(f.agentcore.includes('0.1.5') && CATALOGS[lang].confirm.dismissFeedbackWaiting, lang)
    // 0.5.1 (LIVE-50): a feedback round says which round it is, and a copied attempt id waits for you instead of failing
    assert.ok(CATALOGS[lang].reasons.feedback_round_running && CATALOGS[lang].confirmMeaning.feedback_round_stale_attempt_id, lang)
    assert.ok(f.roundRunning(2).includes('2') && f.roundConfirm(3).includes('3') && f.round(4).includes('4'), lang)
  }
  assert.equal(CATALOGS['zh-CN'].feedback.roundRunning(2), '第 2 轮 · 按你的意见继续中')
  assert.equal(CATALOGS['zh-CN'].feedback.roundConfirm(2), '第 2 轮 · 待你确认')
  for (const lang of ['en', 'zh-CN'] as const) {
    for (const code of ['feedback_empty', 'feedback_too_long', 'feedback_note_prefix', 'feedback_off', 'feedback_rounds_used', 'feedback_not_now', 'feedback_agent_busy', 'feedback_already_sent', 'feedback_already_pending', 'feedback_stale', 'feedback_blocked', 'resumption_feedback_continued', 'invalid_feedback_rounds']) assert.ok(CATALOGS[lang].errors[code], `${lang} ${code}`)
  }
})

test('continue with feedback is on or off, with no limit on the rounds, whichever version the backend is', async () => {
  const { feedbackOn, FEEDBACK_ON, nextRound } = await import('../src/board.ts')
  // this backend sends 0 or 10; an older one the number of rounds it was set to; one before 0.5.0 nothing (no setting shown)
  assert.deepEqual([0, 1, 3, 10].map((feedback_rounds) => feedbackOn({ feedback_rounds })), [false, true, true, true])
  assert.equal(feedbackOn({}), null)
  assert.equal(feedbackOn(board.connection), true)
  assert.ok(FEEDBACK_ON >= 1 && FEEDBACK_ON <= 10)  // what an older backend accepts for "on"
  // the page never judges the rounds itself: with an older backend's "3 of 3 used" it is `available` that decides
  const used = { rounds_used: 3, rounds_max: 3, available: false, reason: 'feedback_rounds_used', final_task_id: null, task_count: 4, many_tasks: false }
  assert.equal(nextRound(used), 5)
  for (const file of ['App.tsx', 'Connect.tsx', 'Shared.tsx', 'Detail.tsx', 'LaneFlow.tsx', 'Flow.tsx']) {
    assert.doesNotMatch(readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'), /rounds_max|max_feedback_rounds/, file)
  }
  // the setting and the dialog, in both languages: on / off and the round's number, never a total
  const zh = CATALOGS['zh-CN'].feedback; const en = CATALOGS.en.feedback
  assert.deepEqual([zh.title, zh.on, zh.off, en.title, en.on, en.off], ['提意见继续', '开', '关', 'Continue with feedback', 'On', 'Off'])
  // the number the dialog gives is the one the card then shows (round 1 is the hand-off)
  assert.equal(nextRound({ rounds_used: 0 }), 2)
  assert.equal(zh.starts(nextRound({ rounds_used: 11 })), '发出后开始第 13 轮。')
  assert.equal(en.starts(13), 'This starts round 13.')
})

test('a task with 12 rounds: every round drawn once with its feedback, and the node to look at is yours, not an old failure', async () => {
  const { laneFlow, currentLaneNode, columnTracks } = await import('../src/lanes.ts')
  const task = board.tasks.find((item) => item.status_code === 'needs_confirm' && (item.attempts ?? []).length === 1)!
  const first = task.attempts![0]
  const rounds = Array.from({ length: 12 }, (_, index) => (index === 0 ? first : { ...first, task_id: `r${index + 1}`, attempt: index + 1, feedback_round: index + 1,
    status: [3, 7].includes(index + 1) ? 'failed' : 'completed', trigger: { kind: 'feedback', by_agent_id: null, by_name: null } }))
  const { nodes, edges } = laneFlow({ ...task, attempts: rounds })
  assert.deepEqual(nodes.filter((node) => node.step === 'run').map((node) => node.attempt?.task_id), rounds.map((round) => round.task_id))
  assert.deepEqual(nodes.filter((node) => node.step === 'feedback').map((node) => node.taskId), rounds.slice(1).map((round) => round.task_id))
  assert.equal(new Set(nodes.map((node) => node.id)).size, nodes.length)
  assert.equal(edges.length, nodes.length - 1)
  assert.equal(columnTracks(nodes).split(' ').length, nodes.length)
  assert.equal(currentLaneNode(nodes), 'resume')  // was run:7, a round your feedback went on from
  // the newest round failed: that is where it stopped
  const failed = laneFlow({ ...task, attempts: rounds.slice(0, 7) }).nodes.filter((node) => node.step !== 'conclusion')
  assert.equal(currentLaneNode(failed), 'run:7')
})

test('0.5.1 no rerun while another agent still works on the issue: greyed with why, in both languages', async () => {
  const { actionBlocked } = await import('../src/board.ts')
  const collaborating = board.tasks.find((task) => task.status_detail.reason_code === 'collaborating')!
  assert.equal(actionBlocked(collaborating, 'rerun'), 'rerun_while_collaborating')
  assert.equal(actionBlocked(collaborating, 'launch_again'), null)
  // every other card of the sample board allows its rerun
  for (const task of board.tasks.filter((item) => item !== collaborating)) assert.equal(actionBlocked(task, 'rerun'), null, task.status_code)
  assert.equal(actionBlocked({ ...collaborating, rerun_blocked: undefined }, 'rerun'), null) // an older backend: no key
  for (const lang of ['en', 'zh-CN'] as const) {
    const c = CATALOGS[lang]
    assert.ok(c.rerunBlocked && c.errors.rerun_while_collaborating && c.errors.not_feedback_round, lang)
  }
  assert.match(CATALOGS['zh-CN'].rerunBlocked, /先等协作结束，或者交一个新任务/)
  assert.match(CATALOGS.en.rerunBlocked, /Wait until it finishes, or hand off a new task/)
})

test('0.5.1 the "your feedback" node shows the words read from Multica, or a pointer to the issue', async () => {
  const { feedbackWordsOf } = await import('../src/board.ts')
  assert.deepEqual(feedbackWordsOf({ task_id: 't', text: '<b>Shorten</b> it', truncated: false, reason: null }), { text: '<b>Shorten</b> it', truncated: false })
  assert.deepEqual(feedbackWordsOf({ text: 'x', truncated: true }), { text: 'x', truncated: true })
  for (const gone of [{ text: null, reason: 'comment_not_found' }, { text: '  ' }, null, 'oops', { error: 'multica_rest_unreachable' }]) assert.equal(feedbackWordsOf(gone), null)
  for (const lang of ['en', 'zh-CN'] as const) {
    const f = CATALOGS[lang].feedback
    assert.ok(f.textLabel && f.textLoading && f.textTruncated && f.openIssue('MUL-1').includes('MUL-1'), lang)
  }
  assert.equal(CATALOGS['zh-CN'].feedback.textUnavailable, '在 Multica 的 issue 评论里查看。')
})

test('0.5.2 a feedback round\'s box shows the opening words: ~40 characters, read once per run, page memory only', async () => {
  const { EXCERPT_CHARS, clearFeedbackWords, cachedFeedbackWords, feedbackExcerpt, loadFeedbackWords } = await import('../src/feedbackWords.ts')
  // the cut: about 40 characters, then "...", line breaks folded; Chinese counted as characters, a short text untouched
  assert.equal(EXCERPT_CHARS, 40)
  assert.equal(feedbackExcerpt('Shorten it.'), 'Shorten it.')
  assert.equal(feedbackExcerpt('a'.repeat(41)), `${'a'.repeat(40)}...`)
  assert.equal(feedbackExcerpt('a'.repeat(40)), 'a'.repeat(40))
  assert.equal(feedbackExcerpt('内容再丰富一些'.repeat(8)), `${'内容再丰富一些'.repeat(8).slice(0, 40)}...`)
  assert.equal(feedbackExcerpt('line one\n\n  line two\tend'), 'line one line two end')
  assert.equal(Array.from(feedbackExcerpt('😀'.repeat(50))).length, 43)  // 40 emoji + "...", never half a character
  // one request per run: the box and its details share it, an answer is kept for the page
  clearFeedbackWords()
  const calls: string[] = []
  const get = async (url: string) => { calls.push(url); return { task_id: 't-2', text: 'Make the slides richer.', truncated: false, reason: null } }
  const [a, b] = await Promise.all([loadFeedbackWords(get, '/api', 't-2'), loadFeedbackWords(get, '/api', 't-2')])
  assert.deepEqual(a, { text: 'Make the slides richer.', truncated: false })
  assert.deepEqual(b, a)
  assert.deepEqual(await loadFeedbackWords(get, '/api', 't-2'), a)
  assert.deepEqual(calls, ['/api/tasks/t-2/feedback'])  // the #51 endpoint, once
  assert.deepEqual(cachedFeedbackWords('t-2'), a)
  // 0.5.4: "not readable" is a failed read (see the 0.5.4 test below), shown as a pointer to the issue
  const gone = async (url: string) => { calls.push(url); return { task_id: 't-3', text: null, truncated: false, reason: 'comment_not_found' } }
  assert.equal(await loadFeedbackWords(gone, '/api', 't-3'), null)
  assert.equal(cachedFeedbackWords('t-3'), null)
  // page memory only: the module never touches web storage
  const source = readFileSync(new URL('../src/feedbackWords.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(source.replace(/\/\/.*$/gm, ''), /localStorage|sessionStorage|indexedDB/)
  clearFeedbackWords()
  // copy, both languages
  for (const lang of ['en', 'zh-CN'] as const) {
    const f = CATALOGS[lang].feedback
    assert.ok(f.excerptLoading && f.excerptUnavailable, lang)
  }
  assert.equal(CATALOGS['zh-CN'].feedback.excerptUnavailable, '意见：在 Multica 的 issue 里查看')
})

test('0.5.4 only words read are kept: a failed read waits (back-off, then a successful sync) and Multica coming back reads it again', async () => {
  const { RETRY_BASE_MS, RETRY_MAX_MS, cachedFeedbackWords, clearFeedbackWords, feedbackWordsEpoch, loadFeedbackWords, noteSync, subscribeFeedbackWords } = await import('../src/feedbackWords.ts')
  clearFeedbackWords()
  const words = { text: 'Make the slides richer.', truncated: false }
  let answer: () => Promise<unknown> = async () => ({ task_id: 't-5', text: null, truncated: false, reason: 'comment_not_found' })
  let calls = 0
  const get = (url: string) => { calls += 1; assert.match(url, /^\/api\/tasks\/t-\d\/feedback$/); return answer() }
  let wakes = 0
  const unsubscribe = subscribeFeedbackWords(() => { wakes += 1 })
  // every failure kind is a failed read: not kept as an answer, and not asked again before its back-off
  const failures: Array<() => Promise<unknown>> = [
    async () => ({ task_id: 't-5', text: null, truncated: false, reason: 'comment_not_found' }),
    async () => { throw Object.assign(new Error('multica_rest_unreachable'), { status: 502 }) },
    async () => { throw new Error('timeout') },
    async () => ({ error: 'unknown_task' }),
  ]
  let now = 1_000_000
  for (const [i, failure] of failures.entries()) {
    answer = failure
    assert.equal(await loadFeedbackWords(get, '/api', 't-5', now), null)
    assert.equal(cachedFeedbackWords('t-5'), null)  // "the last read failed", never words
    assert.equal(calls, i + 1)
    assert.equal(await loadFeedbackWords(get, '/api', 't-5', now + 1), null)  // still backing off: no request
    assert.equal(calls, i + 1)
    now += Math.min(RETRY_BASE_MS * 2 ** i, RETRY_MAX_MS)  // the back-off doubles: 30 s, 60 s, 120 s, 240 s
  }
  // no storm: one request in flight per round, however many places ask at once
  answer = () => new Promise((resolve) => setTimeout(() => resolve({ text: words.text, truncated: false }), 5))
  const asks = await Promise.all([0, 1, 2, 3].map(() => loadFeedbackWords(get, '/api', 't-5', now)))
  assert.equal(calls, failures.length + 1)
  for (const got of asks) assert.deepEqual(got, words)
  assert.deepEqual(cachedFeedbackWords('t-5'), words)  // words read are kept for the page
  answer = async () => { throw new Error('must not ask again') }
  assert.deepEqual(await loadFeedbackWords(get, '/api', 't-5', now), words)
  assert.equal(calls, failures.length + 1)

  // Multica unreachable, then back: the round is read again without waiting out its back-off
  answer = async () => { throw Object.assign(new Error('multica_rest_unreachable'), { status: 502 }) }
  assert.equal(await loadFeedbackWords(get, '/api', 't-6', now), null)
  noteSync(true, 'sync-1', now)  // connected and in back-off: nobody is woken
  assert.equal(wakes, 0)
  const before = feedbackWordsEpoch()
  noteSync(false, 'sync-1', now + 1)  // "Multica unreachable"
  noteSync(true, 'sync-2', now + 2)   // the sync succeeded again
  assert.equal(wakes, 1)
  assert.equal(feedbackWordsEpoch(), before + 1)  // every reader's effect runs again
  answer = async () => ({ text: 'Now it reads.', truncated: false })
  assert.deepEqual(await loadFeedbackWords(get, '/api', 't-6', now + 2), { text: 'Now it reads.', truncated: false })
  // a failure while connected waits for its back-off AND a sync after it; the same sync twice wakes nobody
  answer = async () => ({ text: null, reason: 'comment_not_found' })
  assert.equal(await loadFeedbackWords(get, '/api', 't-7', now), null)
  noteSync(true, 'sync-3', now + RETRY_BASE_MS - 1)
  assert.equal(wakes, 1)
  noteSync(true, 'sync-3', now + RETRY_BASE_MS)
  assert.equal(wakes, 1)
  noteSync(true, 'sync-4', now + RETRY_BASE_MS)
  assert.equal(wakes, 2)
  unsubscribe()
  clearFeedbackWords()
})

test('0.5.4 the status card and the flow step show feedback only for a round your feedback started; no request otherwise', async () => {
  const { feedbackRoundTaskId } = await import('../src/board.ts')
  // no task in the backend example is a feedback round: no line, no mark, nothing requested (the hook gets no id)
  for (const task of board.tasks) assert.equal(feedbackRoundTaskId(task), null, task.ref)
  const base = board.tasks[0]
  const attempt = (task_id: string, feedback_round: number | null, role: 'assignee' | 'collaborator' = 'assignee') =>
    ({ task_id, attempt: 1, status: 'completed', failure_reason: null, started_at: null, completed_at: null, superseded_by: null, runtime_status: null, messages: [], role, feedback_round })
  const round = { ...base, feedback: { rounds_used: 2, available: true, final_task_id: null, reason: null, task_count: 3, many_tasks: false, current_round: 3 },
    attempts: [attempt('r1', null), attempt('r2', 2), attempt('r3', 3), attempt('c3', 3, 'collaborator'), attempt('r3-rerun', 3)] }
  assert.equal(feedbackRoundTaskId(round), 'r3-rerun')  // the round's newest run of the assigned agent, a rerun included
  assert.equal(feedbackRoundTaskId({ ...round, feedback: { ...round.feedback, current_round: null } }), null)
  assert.equal(feedbackRoundTaskId({ ...round, attempts: [] }), null)  // not live (Multica unreachable) or not started yet
  assert.equal(feedbackRoundTaskId({ ...round, attempts: [attempt('r1', null), attempt('r2', 2)] }), null)
  // the line under "Round 3 · needs your OK", and the step's mark, in both languages
  for (const lang of ['en', 'zh-CN'] as const) {
    const f = CATALOGS[lang].feedback
    assert.ok(f.lineLabel && f.lineLoading && f.lineUnavailable && f.mark && f.markTitle('“x”').includes('“x”'), lang)
  }
  const zh = CATALOGS['zh-CN'].feedback
  assert.equal(`${zh.lineLabel}${zh.lineUnavailable}`, '按你的意见：在 Multica 的 issue 里查看')
  assert.equal(zh.mark, '含意见')
  assert.equal(zh.markTitle('“内容再丰富一些”'), '按你的意见：“内容再丰富一些”')
  // the line and the mark use the shared read: plain text through React, nothing stored
  for (const file of ['Detail.tsx', 'Flow.tsx']) {
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
    assert.match(source, /useFeedbackWords\(/, file)
    assert.doesNotMatch(source, /dangerouslySetInnerHTML|localStorage|sessionStorage/, file)
  }
})

test('0.5.4 "can\'t reach Multica" on a local address says to check the port forward; the lane chart says its runs are hidden', async () => {
  const { portForwardHint, runsHidden } = await import('../src/board.ts')
  // LIVE-52: the address was http://127.0.0.1:18080, an SSM port forward that had stopped
  for (const url of ['http://127.0.0.1:18080', 'http://localhost:8080', 'http://[::1]:18080']) assert.equal(portForwardHint('multica_rest_unreachable', { multica_url: url }), true, url)
  assert.equal(portForwardHint('multica_rest_unreachable', { multica_url: 'https://multica.example.com' }), false)  // a remote address keeps the generic words
  for (const code of ['unauthorized', 'not_connected', 'sync_stale', null]) assert.equal(portForwardHint(code, { multica_url: 'http://127.0.0.1:18080' }), false, String(code))
  for (const lang of ['en', 'zh-CN'] as const) assert.ok(CATALOGS[lang].needs.portForward && CATALOGS[lang].flow.runsHidden, lang)
  assert.match(CATALOGS['zh-CN'].needs.portForward, /检查端口转发.*是否还在运行/)
  assert.match(CATALOGS.en.needs.portForward, /port forward .*still running/)
  assert.equal(CATALOGS['zh-CN'].flow.runsHidden, 'Multica 连不上，运行记录暂时不显示')
  // the note follows the card's own truth: local_record only (Multica not readable), never on a live card or an older backend
  assert.equal(runsHidden({ truth: 'local_record' }), true)
  assert.equal(runsHidden({ truth: 'live' }), false)
  assert.equal(runsHidden({}), false)
  for (const task of board.tasks) assert.equal(runsHidden(task), task.truth === 'local_record', task.ref)
})

test('0.5.4 the task drawer goes full screen and back: Esc leaves full screen first, the selected node and the scroll stay', async () => {
  const { escapeStep, fullscreenButton, restoreScroll, scrollSnapshot } = await import('../src/drawerView.ts')
  // it toggles: the button says what a press does, aria-pressed says whether full screen is on, both languages
  for (const lang of ['en', 'zh-CN'] as const) {
    const words = CATALOGS[lang].launch
    let full = false
    assert.deepEqual(fullscreenButton(words, full), { label: words.fullscreen, pressed: false }, lang)
    full = !full
    assert.deepEqual(fullscreenButton(words, full), { label: words.exitFullscreen, pressed: true }, lang)
    full = !full
    assert.deepEqual(fullscreenButton(words, full), { label: words.fullscreen, pressed: false }, lang)
  }
  assert.deepEqual([CATALOGS['zh-CN'].launch.fullscreen, CATALOGS['zh-CN'].launch.exitFullscreen], ['全屏', '退出全屏'])
  // Esc, in order: what is on top first (a dialog, the wizard, an open node detail), then full screen, then the drawer
  let full = true
  const presses: string[] = []
  for (let i = 0; i < 2; i += 1) {
    const step = escapeStep(full, false)
    presses.push(step)
    if (step === 'exit_full') full = false
  }
  assert.deepEqual(presses, ['exit_full', 'close'])
  assert.equal(escapeStep(true, true), 'not_mine')
  assert.equal(escapeStep(false, true), 'not_mine')
  // the scroll: the half view's positions are put back after the width changes (the browser may clamp them meanwhile)
  const lanes = { scrollLeft: 640, scrollTop: 0 }
  const body = { scrollLeft: 0, scrollTop: 900 }
  const half = scrollSnapshot([lanes, body])
  lanes.scrollLeft = 0; body.scrollTop = 120  // full screen: wider, so the browser clamps
  restoreScroll(half)
  assert.deepEqual([lanes.scrollLeft, body.scrollTop], [640, 900])
  // the selected node: the drawer re-renders the same children in the same place (no key, no second tree), so the lane
  // chart's state (its open node) is not remounted; full screen is one data attribute; page memory only, no Fullscreen API
  const shared = readFileSync(new URL('../src/Shared.tsx', import.meta.url), 'utf8')
  const drawer = shared.slice(shared.indexOf('export function Drawer('), shared.indexOf('export function ConfirmDialog('))
  assert.equal(drawer.match(/\{children\}/g)?.length, 1)
  assert.match(drawer, /data-full=\{expandable && full \? 'true' : undefined\}/)
  assert.match(drawer, /aria-pressed=\{button\.pressed\}/)
  assert.match(drawer, /aria-label=\{button\.label\}/)
  assert.doesNotMatch(drawer, /key=\{|localStorage|sessionStorage|requestFullscreen|webkitRequestFullscreen/)
  assert.match(drawer, /if \(hidden\) setFull\(false\)/)  // closing (hidden) brings back the half view
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  assert.equal(app.match(/<Drawer [^>]*\bexpandable\b/g)?.length, 1)  // only the task drawer
  assert.match(app, /<Drawer labelId="ms-detail-title"[^>]*\bexpandable\b/)
})
