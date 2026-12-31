// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// Runs on Node's built-in test runner with type stripping (Node >= 22.18): `npm test`.
// The type checker already refuses a zh-CN catalog missing an English key; this checks the same at
// runtime, plus language resolution and the code -> text fallbacks.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CATALOGS, createText, resolveLanguage } from '../src/copy.ts'

function shape(value: unknown, path = ''): string[] {
  if (typeof value === 'function') return [`${path}()`]
  if (Array.isArray(value)) return value.flatMap((item, index) => shape(item, `${path}[${index}]`))
  if (value && typeof value === 'object') return Object.keys(value).sort().flatMap((key) => shape((value as Record<string, unknown>)[key], path ? `${path}.${key}` : key))
  return [path]
}

test('zh-CN and en catalogs have the same keys, functions and list lengths', () => {
  assert.deepEqual(shape(CATALOGS['zh-CN']), shape(CATALOGS.en))
})

test('no catalog string is empty', () => {
  for (const [lang, catalog] of Object.entries(CATALOGS)) {
    const walk = (value: unknown, path: string): void => {
      if (typeof value === 'string') assert.ok(value.trim(), `${lang} ${path} is empty`)
      else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) walk(item, `${path}.${key}`)
    }
    walk(catalog, '')
  }
})

// One word for Multica's runtime: 运行时 in Chinese, runtime in English (AGENT_RUNTIME_P0_BATCH1_CHANGES.md ③).
test('zh-CN says 运行时 for a runtime, never 运行环境 / 执行环境 / runner 环境 or the English word', () => {
  const walk = (value: unknown, path: string): void => {
    // Text built by a function is checked with plain arguments; one that needs other shapes (a list, a number) is skipped.
    if (typeof value === 'function') { try { value = (value as (...args: string[]) => unknown)('x', 'y', 'z') } catch { return } }
    if (typeof value === 'string') {
      assert.doesNotMatch(value, /运行环境|执行环境|runner\s*环境/, path)
      assert.doesNotMatch(value.replace(/AgentCore Runtime/g, ''), /\bruntime\b/i, path) // the AWS product name stays
    } else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) walk(item, `${path}.${key}`)
  }
  walk(CATALOGS['zh-CN'], 'zh-CN')
  // English, function-built text included (PR12_REVIEW 建议-7: JSON.stringify drops functions)
  const walkEn = (value: unknown, path: string): void => {
    if (typeof value === 'function') { try { value = (value as (...args: string[]) => unknown)('x', 'y', 'z') } catch { return } }
    if (typeof value === 'string') assert.doesNotMatch(value, /run(ning)? environment|execution environment/i, path)
    else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) walkEn(item, `${path}.${key}`)
  }
  walkEn(CATALOGS.en, 'en')
})

test('Simplified Chinese tags pick zh-CN; everything else falls back to English', () => {
  for (const tag of ['zh-CN', 'zh', 'zh-Hans', 'zh-Hans-CN', 'zh_CN', 'ZH-cn', 'zh-SG']) assert.equal(resolveLanguage(tag), 'zh-CN', tag)
  for (const tag of ['en', 'en-US', 'de', 'ja', 'zh-TW', 'zh-Hant', '', null, undefined]) assert.equal(resolveLanguage(tag), 'en', String(tag))
})

test('backend codes translate per language, with a generic fallback for unknown codes', () => {
  const en = createText('en'); const zh = createText('zh-CN')
  assert.equal(en.friendly('invalid_multica_url'), CATALOGS.en.errors.invalid_multica_url)
  assert.equal(zh.friendly('invalid_multica_url'), CATALOGS['zh-CN'].errors.invalid_multica_url)
  assert.equal(en.friendly('internal_KeyError'), CATALOGS.en.internalError)
  assert.equal(zh.friendly('something_new'), CATALOGS['zh-CN'].genericError)
  assert.equal(en.friendly('toString'), CATALOGS.en.genericError) // prototype keys are not codes
  assert.equal(zh.loginError('nope'), CATALOGS['zh-CN'].login.fallbackError)
  assert.match(zh.reasonText('create_issue_duplicate_title'), /^没能在 Multica 建任务。Multica 里已经有同名的任务/)
  assert.equal(en.reasonText('conclusion_no_sha'), CATALOGS.en.failure.no_sha.why)
  assert.equal(en.reasonText('brand_new_reason'), CATALOGS.en.failureOther('brand_new_reason'))
  assert.equal(zh.actionLabel('confirm_result'), '确认并接回')
  assert.equal(en.actionLabel('brand_new_action'), 'brand_new_action')
})

test('an interrupted hand-off says that no issue was created, in the form and on the card', () => {  // PR #65 review N-1
  for (const [lang, word] of [['en', /no issue|before the issue was created/i], ['zh-CN', /没有建 issue/]] as const) {
    const text = createText(lang)
    assert.match(text.friendly('launch_interrupted_before_issue'), word)
    assert.match(text.failureText('launch_interrupted_before_issue').why, word)
    assert.notEqual(text.failureText('launch_interrupted_before_issue').why, text.failureText('create_outcome_unknown').why)
  }
})

test('relative times use the language and the injected date formatter', () => {
  const now = Date.parse('2026-11-24T03:00:00Z')
  const en = createText('en', () => 'FULL'); const zh = createText('zh-CN', () => 'FULL')
  assert.equal(en.ago(null, now), 'not yet')
  assert.equal(zh.ago('2026-11-24T02:59:55Z', now), '刚刚')
  assert.equal(en.ago('2026-11-24T02:59:30Z', now), '30s ago')
  assert.equal(zh.ago('2026-11-24T02:55:00Z', now), '5 分钟前')
  // older than an hour: a short date with a 24-hour clock, so it never wraps into "Nov 19, / 04:05 PM"
  assert.match(en.ago('2026-11-23T00:00:00Z', now), /^Nov 2[23], \d\d:\d\d$/)
  assert.match(zh.ago('2026-11-23T00:00:00Z', now), /^11月2[23]日 \d\d:\d\d$/)
  assert.equal(en.dateTime(''), '—')
  assert.equal(en.dateTime(1_700_000_000), 'FULL')
})

// Live finding #4 (LIVE-47): after a cancel the Multica issue still shows todo. That is Multica's own behaviour (a cancel
// changes the task, never the issue) and the app never writes issue status, so the app says so where you cancel and
// where a cancelled task is explained, instead of leaving the user to wonder why Multica disagrees with the card.
test('the cancel dialog and the cancelled status say the Multica issue still shows todo', () => {
  for (const [lang, word] of [['en', /still shows todo/], ['zh-CN', /仍显示 todo/]] as const) {
    const text = createText(lang)
    assert.match(text.statusWords('cancelled').meaning, word, `${lang} status.cancelled.meaning`)
    assert.match(CATALOGS[lang].confirm.cancel.body(null), word, `${lang} confirm.cancel.body`)
  }
})
