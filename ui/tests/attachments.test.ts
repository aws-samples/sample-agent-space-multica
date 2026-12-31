// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// Attachments phase 1: the page's early check matches the backend's limits and allowlist (backend/attachments.py), and
// every refusal code it can show has words in both languages.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { ACCEPT, ALLOWED_EXTENSIONS, attachedGroups, formatBytes, MAX_FILE_BYTES, MAX_FILES, MAX_TOTAL_BYTES, pickProblem } from '../src/attachments.ts'
import { CATALOGS } from '../src/copy.ts'

const MB = 1024 * 1024

test('limits and allowlist are the backend’s', () => {
  const source = readFileSync(new URL('../../backend/attachments.py', import.meta.url), 'utf8')
  assert.match(source, /MAX_FILE_BYTES = 20 \* 1024 \* 1024/)
  assert.match(source, /MAX_TOTAL_BYTES = 50 \* 1024 \* 1024/)
  assert.match(readFileSync(new URL('../../backend/multica_client.py', import.meta.url), 'utf8'), /ATTACHMENT_IDS_MAX = 5\b/)
  assert.deepEqual([MAX_FILE_BYTES, MAX_FILES, MAX_TOTAL_BYTES], [20 * MB, 5, 50 * MB])
  const backend = [...source.matchAll(/^ {4}"([a-z]+)": \("/gm)].map((m) => m[1]).sort()
  assert.deepEqual([...ALLOWED_EXTENSIONS].sort(), backend)
  assert.equal(ACCEPT.split(',').length, ALLOWED_EXTENSIONS.length)
})

test('a picked file is refused before anything is sent', () => {
  assert.equal(pickProblem({ name: 'Report.PDF', size: 10 }, []), null)
  for (const name of ['page.html', 'logo.svg', 'run.sh', 'app.exe', 'all.zip', 'noext']) assert.equal(pickProblem({ name, size: 10 }, []), 'attachment_type_not_allowed', name)
  assert.equal(pickProblem({ name: 'a.txt', size: 0 }, []), 'attachment_empty')
  assert.equal(pickProblem({ name: 'a.txt', size: 20 * MB + 1 }, []), 'attachment_too_large')
  assert.equal(pickProblem({ name: 'a.txt', size: 20 * MB }, []), null)
  assert.equal(pickProblem({ name: 'a.txt', size: 1 }, Array(5).fill({ size: 1 })), 'attachment_too_many')
  assert.equal(pickProblem({ name: 'a.txt', size: 11 * MB }, [{ size: 20 * MB }, { size: 20 * MB }]), 'attachment_total_too_large')
})

test('every refusal code has words, and the picker says where to delete', () => {
  for (const catalog of Object.values(CATALOGS)) {
    for (const code of ['attachment_type_not_allowed', 'attachment_empty', 'attachment_too_large', 'attachment_too_many', 'attachment_total_too_large',
      'attachment_content_mismatch', 'attachment_unknown', 'attachment_expired', 'attachment_already_used', 'attachment_changed', 'attachment_upload_failed']) {
      assert.ok((catalog.errors as Record<string, string>)[code], code)
    }
    assert.match(catalog.attachments.noDelete, /Multica/)
    assert.match(catalog.attachments.agentcore, /AgentCore/)
  }
  assert.match(CATALOGS['zh-CN'].attachments.noDelete, /需到 Multica 网页删除/)
})

test('a task’s details list the files you sent: the hand-off’s first, then your feedback’s', () => {
  assert.deepEqual(attachedGroups(undefined), [])
  assert.deepEqual(attachedGroups([]), [])
  const groups = attachedGroups([
    { via: 'feedback', task_id: 't-2', name: 'numbers.csv', size: 8 },
    { via: 'launch', name: 'spec.pdf', size: 2048 },
    { via: 'launch', name: '', size: 1 },
    { via: 'other', name: 'x.txt', size: 1 },
    { via: 'launch', name: 'chart.png', size: null },
  ])
  assert.deepEqual(groups.map((group) => [group.via, group.files.map((file) => file.name)]),
    [['launch', ['spec.pdf', 'chart.png']], ['feedback', ['numbers.csv']]])
  // the backend lists the same fields (bridge.snapshot, attached_files)
  const bridge = readFileSync(new URL('../../backend/bridge.py', import.meta.url), 'utf8')
  assert.match(bridge, /\{"via": via, "task_id": task_id or None, "name": row\["name"\], "size": row\["size"\],/)
  for (const catalog of Object.values(CATALOGS)) {
    assert.ok(catalog.attachments.sentTitle)
    assert.ok(catalog.attachments.sentVia.launch && catalog.attachments.sentVia.feedback)
  }
  assert.deepEqual(CATALOGS['zh-CN'].attachments.sentVia, { launch: '随任务发出', feedback: '随意见发出' })
})

test('sizes read the way the limits are written', () => {
  assert.deepEqual([formatBytes(12), formatBytes(340 * 1024), formatBytes(Math.round(1.25 * MB))], ['12 B', '340 KB', '1.3 MB'])
})
