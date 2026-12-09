// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// Which language the page speaks, taken from Kiro Crew's own UI language.
//
// The App Kit exposes the dashboard language to apps as `activeLocale()` (read at call time),
// `useLanguageGeneration()` (re-renders a component when the user switches language) and
// `fmtDateTime()` (dates in that language). A switch therefore repaints the page at once, no reload.
// They are read through a namespace import and feature-detected: on an older host without them the
// app still loads and falls back to `navigator.language`, which only changes on the next open.
import * as sdk from '@kirocrew/app-sdk'
import { createText, resolveLanguage, type Lang, type Text } from './copy'

const host: Partial<typeof sdk> = sdk

export function currentLanguage(): Lang {
  try {
    if (typeof host.activeLocale === 'function') return resolveLanguage(host.activeLocale())
  } catch { /* host i18n not ready: fall through */ }
  return resolveLanguage(typeof navigator === 'undefined' ? undefined : navigator.language)
}

function formatDateTime(date: Date): string {
  try {
    if (typeof host.fmtDateTime === 'function') return host.fmtDateTime(date)
  } catch { /* fall through */ }
  return date.toLocaleString(currentLanguage())
}

// Resolved once per module load, so the hook call order never changes between renders.
const useGeneration: () => number = typeof host.useLanguageGeneration === 'function' ? host.useLanguageGeneration : () => 0

// One stable object per language, so it is safe in hook dependency lists.
const cache = new Map<Lang, Text>()

/** The copy for Kiro Crew's current language; the calling component re-renders when it changes. */
export function useText(): Text {
  useGeneration()
  const lang = currentLanguage()
  let text = cache.get(lang)
  if (!text) { text = createText(lang, formatDateTime); cache.set(lang, text) }
  return text
}
