// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// Mock of the @kirocrew/app-sdk surface the app uses. Scenario + theme + lang come from the page URL.
import { useMemo } from 'react'

const params = new URLSearchParams(location.search)
const scenario = params.get('s') || 'busy'

class ApiError extends Error {
  status: number; body: string
  constructor(status: number, body: string) { super(`HTTP ${status}`); this.status = status; this.body = body }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, { method, headers: { 'content-type': 'application/json', 'x-scenario': scenario }, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await response.text()
  if (!response.ok) throw new ApiError(response.status, text)
  return JSON.parse(text) as T
}

export function useAppApi() {
  return useMemo(() => ({
    get: <T,>(path: string) => call<T>('GET', path),
    post: <T,>(path: string, body?: unknown) => call<T>('POST', path, body ?? {}),
    // Like the host's raw(): the unparsed response for a download; an HTTP failure throws.
    raw: async (path: string) => {
      const response = await fetch(path, { headers: { 'x-scenario': scenario } })
      if (!response.ok) throw new ApiError(response.status, await response.text())
      return response
    },
  }), [])
}
export function useAppInfo() { return { name: 'agent-space-multica', version: 'dev', active: true } }
export function activeLocale() { return params.get('lang') || 'zh-CN' }
export function useLanguageGeneration() { return 0 }
export function fmtDateTime(value: Date | string | number | null | undefined) {
  if (value === null || value === undefined) return '—'
  return new Date(value).toLocaleString(activeLocale(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}
// ?chat=1 gives the page a chat launcher (as a host with the chat launcher hook would); without it the hook is absent,
// like on Kiro Crew 0.13.1. openChat only records what it was asked to open.
export const useChatLauncher = params.get('chat')
  ? () => ({ createChat: async () => undefined, openChat: (options: { slotKey?: string }) => { document.title = `openChat:${options.slotKey}` } })
  : undefined
