// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// Attachments phase 1: the page's own early check of picked files. The backend (backend/attachments.py) is the one that
// decides: it checks the same limits and types again, and the content too. These only say "no" before a byte is sent.

export const MAX_FILE_BYTES = 20 * 1024 * 1024
export const MAX_FILES = 5
export const MAX_TOTAL_BYTES = 50 * 1024 * 1024
/** The same extensions as backend/attachments.py ALLOWED: documents, images, text and data files. */
export const ALLOWED_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'docx', 'xlsx', 'pptx', 'txt', 'md', 'csv', 'tsv', 'json', 'yaml', 'yml', 'log'] as const
/** For the file picker's accept attribute: the browser shows these types first (the user can still pick others). */
export const ACCEPT = ALLOWED_EXTENSIONS.map((ext) => `.${ext}`).join(',')

/** One file the backend staged: what POST /api/files/stage answers (never a path). */
export interface StagedFile { stage_id: string; name: string; size: number; sha256: string }

export type PickProblem = 'attachment_type_not_allowed' | 'attachment_too_large' | 'attachment_empty' | 'attachment_too_many' | 'attachment_total_too_large'

export const extensionOf = (name: string): string => (name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '')

/** Why one picked file can't go, given the files already attached; null when it may be staged. */
export function pickProblem(file: { name: string; size: number }, attached: readonly { size: number }[]): PickProblem | null {
  if (!(ALLOWED_EXTENSIONS as readonly string[]).includes(extensionOf(file.name))) return 'attachment_type_not_allowed'
  if (file.size === 0) return 'attachment_empty'
  if (file.size > MAX_FILE_BYTES) return 'attachment_too_large'
  if (attached.length >= MAX_FILES) return 'attachment_too_many'
  if (attached.reduce((sum, item) => sum + item.size, 0) + file.size > MAX_TOTAL_BYTES) return 'attachment_total_too_large'
  return null
}

/** A file you sent with the task, as the backend lists it on the card (attached_files): bound to the issue (via launch)
 *  or to one of your feedback comments (via feedback, task_id = the round it continued). */
export interface AttachedFile { via: string; task_id?: string | null; name: string; size: number | null; sha256?: string | null; attachment_id?: string | null }
export type AttachedVia = 'launch' | 'feedback'

/** The card's attached files for the details: the hand-off's first, then your feedback's, in the backend's order; an
 *  entry without a name or with an unknown via is left out. Empty groups are dropped. */
export function attachedGroups(files: readonly AttachedFile[] | null | undefined): { via: AttachedVia; files: AttachedFile[] }[] {
  const valid = (files ?? []).filter((file) => file && typeof file.name === 'string' && file.name !== '')
  return (['launch', 'feedback'] as const)
    .map((via) => ({ via, files: valid.filter((file) => file.via === via) }))
    .filter((group) => group.files.length > 0)
}

/** 1.2 MB / 340 KB / 12 B, in the units people read (1 MB = 1024 KB here, like the limits). */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}
