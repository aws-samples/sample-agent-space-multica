// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// 0.5.2: the words of the feedback that started a round, for the flow's "round N" box (its opening words) and its details
// (the whole text). Read live from Multica through the backend's GET /api/tasks/<id>/feedback (0.5.1, #51), which answers
// only for feedback this app sent. Kept in this page's memory only: never localStorage, never sessionStorage, never sent
// anywhere else. Shown as plain text by the caller.
// 0.5.4: only words actually read are kept. Anything else (comment_not_found, Multica unreachable, a timeout, any error)
// is a failed read: shown as "see the issue" now and read again later, after a back-off and only once a sync succeeded,
// so a round that failed while Multica was unreachable reads its words once the connection is back (LIVE-52).
import { feedbackWordsOf } from './board.ts'

export type FeedbackWords = { text: string; truncated: boolean }
/** null: not readable (not ours, deleted in Multica, or the request failed): the page points to the issue instead. */
export type FeedbackWordsResult = FeedbackWords | null

/** How many characters of the words the round's box shows before "...". */
export const EXCERPT_CHARS = 40
/** After the n-th failed read of a round, the next one waits RETRY_BASE_MS * 2^(n-1), at most RETRY_MAX_MS, and then
 *  still waits for a successful sync (noteSync). A reconnect lifts the wait. */
export const RETRY_BASE_MS = 30_000
export const RETRY_MAX_MS = 10 * 60_000

type Get = (url: string) => Promise<unknown>

const settled = new Map<string, FeedbackWords>()
const pending = new Map<string, Promise<FeedbackWordsResult>>()
const failed = new Map<string, { count: number; retryAt: number }>()
const listeners = new Set<() => void>()
let epoch = 0
let wasConnected: boolean | null = null
let lastSyncAt: string | null = null

/** The words already read for this run; null when the last read failed (read again later); undefined when never read. */
export function cachedFeedbackWords(taskId: string): FeedbackWordsResult | undefined {
  return settled.get(taskId) ?? (failed.has(taskId) ? null : undefined)
}

/** Read once per run per page: every place that shows a round's words shares one request, and words read are kept for
 *  the page's lifetime. A failed read is not kept: until its back-off has passed it answers null without asking again. */
export function loadFeedbackWords(get: Get, apiBase: string, taskId: string, now = Date.now()): Promise<FeedbackWordsResult> {
  const known = settled.get(taskId)
  if (known) return Promise.resolve(known)
  const inFlight = pending.get(taskId)
  if (inFlight) return inFlight
  const failure = failed.get(taskId)
  if (failure && now < failure.retryAt) return Promise.resolve(null)
  const fail = (): null => {
    const count = (failure?.count ?? 0) + 1
    failed.set(taskId, { count, retryAt: now + Math.min(RETRY_BASE_MS * 2 ** (count - 1), RETRY_MAX_MS) })
    return null
  }
  const request = get(`${apiBase}/tasks/${encodeURIComponent(taskId)}/feedback`)
    .then((body) => {
      const words = feedbackWordsOf(body)
      if (!words) return fail()  // comment_not_found or an answer without words: not kept
      settled.set(taskId, words); failed.delete(taskId)
      return words
    }, fail)  // unreachable, timeout, any HTTP error
    .finally(() => { pending.delete(taskId) })
  pending.set(taskId, request)
  return request
}

/** Called with each board the page reads. A sync that succeeded (connected, a new last_sync_at) wakes the readers of the
 *  rounds whose back-off has passed; coming back from "not connected" lifts every back-off first. */
export function noteSync(connected: boolean, syncAt: string | null | undefined, now = Date.now()): void {
  const reconnected = connected && wasConnected === false
  wasConnected = connected
  if (!connected || (!reconnected && (syncAt ?? null) === lastSyncAt)) return
  lastSyncAt = syncAt ?? null
  if (reconnected) for (const failure of failed.values()) failure.retryAt = 0
  if ([...failed.values()].some((failure) => failure.retryAt <= now)) {
    epoch += 1
    for (const listener of listeners) listener()
  }
}

/** For useSyncExternalStore: changes when failed rounds may be read again. */
export function subscribeFeedbackWords(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export const feedbackWordsEpoch = (): number => epoch

/** The opening words on one line: whitespace and line breaks folded to single spaces, at most EXCERPT_CHARS characters
 *  (counted as characters, so Chinese and emoji are not split), then "...". */
export function feedbackExcerpt(text: string, max = EXCERPT_CHARS): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  const chars = Array.from(flat)
  return chars.length > max ? `${chars.slice(0, max).join('').trimEnd()}...` : flat
}

/** Tests only: forget everything read so far. */
export function clearFeedbackWords(): void {
  settled.clear()
  pending.clear()
  failed.clear()
  epoch = 0
  wasConnected = null
  lastSyncAt = null
}
