// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// Subset of the host SDK typings (static/dist/vendor/kirocrew-app-sdk.d.ts) this app uses.
declare module '@kirocrew/app-sdk' {
  export interface AppApi {
    get<T = unknown>(path: string, init?: RequestInit): Promise<T>
    post<T = unknown>(path: string, body?: unknown, init?: RequestInit): Promise<T>
    /** Unparsed response for downloads (host SDK); HTTP failures throw AppApiError. Feature-detected: older hosts lack it. */
    raw?(path: string, init?: RequestInit): Promise<Response>
    /** JSON response; the body is passed through unchanged (attachments phase 1 sends a File). Feature-detected. */
    request?<T = unknown>(path: string, init?: RequestInit): Promise<T>
  }
  export interface AppApiError extends Error { readonly status: number; readonly body: string }
  export function useAppApi(): AppApi
  export function useAppInfo(): { name: string; version: string; active?: boolean }
  // Host i18n seams (present on Kiro Crew 0.13.x). Feature-detected in i18n.ts, so an older host still loads.
  export function activeLocale(): string
  export function useLanguageGeneration(): number
  export function fmtDateTime(value: Date | string | number | null | undefined): string
  // Chat launcher. Feature-detected in AiSetup.tsx: absent on hosts that don't implement it. The app calls only openChat,
  // which needs no grant; createChat (which needs permissions.chatLaunch) is never called, so none is declared.
  export interface ChatLauncher {
    createChat(options: { slotKey: string; agent?: string; title?: string }): Promise<unknown>
    /** 0.13.1: agent names the agent of a NEW chat (no slotKey); autoSend false only stages the message. */
    openChat(options: { agent?: string; slotKey?: string; message?: string; autoSend?: boolean }): Promise<unknown> | void
  }
  export function useChatLauncher(): ChatLauncher
}

declare module '@kirocrew/app-sdk/ui' {
  import type { ComponentType, ReactNode } from 'react'
  export const Card: ComponentType<{ children?: ReactNode; className?: string }>
  export const CardTitle: ComponentType<{ children?: ReactNode }>
  export const PageHeader: ComponentType<{ title: string; subtitle?: string }>
}

declare module '*.css?inline' {
  const content: string
  export default content
}
