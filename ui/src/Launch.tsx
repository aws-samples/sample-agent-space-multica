// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import { useState, type FormEvent } from 'react'
import { useAppApi } from '@kirocrew/app-sdk'
import { agentGroups, initialOf, launchGaps, workspaceLabel, type Board, type BoardTask, type RuntimeRef } from './board'
import type { Text } from './copy'
import { useText } from './i18n'
import { splitRuntime } from './lanes'
import { agentOfflineWhy, API, AttachmentPicker, filesBusy, friendlyError, isOnline, readyStageIds, RuntimeChip, type PickedFile } from './Shared'

// 0.4.5 (K-7): the hand-off form, split out of App.tsx.

/** Where the agent runs, as "Claude · 在 build-host 上" (0.4.5, PX-9), from Multica's "<executor> (<device>)". */
const runtimePlace = (t: Text, runtime: RuntimeRef | null | undefined): string => {
  const { device, executor } = splitRuntime(runtime ?? null)
  return device ? t.launch.runsOn(device, executor) : t.flow.envUnknown
}

const newLaunchKey = () => `page-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`

export function LaunchForm({ board, initialAgentId, from, onSetup, onDone }: { board: Board; initialAgentId?: string | null; from?: BoardTask | null; onSetup?: () => void; onDone: (text: string, ref: string | null) => void }) {
  const api = useAppApi()
  const t = useText()
  const [step, setStep] = useState('')
  // 「交新任务」: a new title (Multica refuses an issue with the same title), the earlier description to edit
  const [title, setTitle] = useState(from ? t.launch.againTitle(from.title).slice(0, 200) : '') // nosemgrep: react-props-in-state -- prefills a new task once; the user edits it
  const [description, setDescription] = useState(from?.description ?? '') // nosemgrep: react-props-in-state -- prefills a new task once; the user edits it
  const [agentId, setAgentId] = useState(initialAgentId ?? '')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [files, setFiles] = useState<PickedFile[]>([])  // attachments phase 1: staged here, sent with "Hand it off"
  // One key per hand-off: a double press or a retry after a dropped connection is the same hand-off. 0.4.2: no longer
  // `${step}#${title}`, since the step may be empty now and two hand-offs with the same title must stay two.
  const [key, setKey] = useState(newLaunchKey)
  const agent = board.agents.find((item) => item.id === agentId)
  const labels: Record<string, string> = { mine: t.launch.mine, shared: t.launch.shared, unsorted: t.agents.unsorted }
  const groups = agentGroups(board.agents).map((group) => ({ key: group.key, label: labels[group.key], agents: [...group.online, ...group.offline] })).filter((group) => group.agents.length)
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setProblem('')
    try {
      // The user has just read the preview above and pressed "Hand off": that press is the confirmation.
      const stageIds = readyStageIds(files)
      const result = await api.post<{ duplicate?: boolean; state?: string; error?: string; ref?: string }>(`${API}/launch`, { idempotency_key: key, local_step_id: step.trim(), title, description, agent_id: agentId, user_confirmed: true, ...(stageIds.length ? { stage_ids: stageIds } : {}) })
      if (result.state === 'failed') { setProblem(t.friendly(result.error)); setKey(newLaunchKey()) } // that one is closed; trying again is a new hand-off
      else onDone(result.duplicate ? t.launch.duplicate(title) : t.launch.launched(title), result.ref ?? null)
    } catch (error) { setProblem(friendlyError(t, error)) } finally { setBusy(false) }
  }
  // What still keeps "Hand it off" grey, said under the button instead of left to guess.
  const gaps = launchGaps({ title, description, agentId })
  const missing = gaps.missing.map((field) => (field === 'title' ? t.launch.titleLabel : t.launch.agentLabel))
  const staging = filesBusy(files)
  const waiting = missing.length > 0 || staging
  return <form onSubmit={submit} className="ms-form">
    <label>{t.launch.titleLabel}<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t.launch.titlePlaceholder} required maxLength={200} /><small>{t.launch.titleHint}</small></label>
    <label>{t.launch.descriptionLabel}<textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={8000} rows={4} placeholder={t.launch.descriptionPlaceholder} /><small data-warn={/@\S/.test(description) || /@\S/.test(title)}>{t.launch.descriptionHint}</small></label>
    <fieldset className="ms-agents-pick"><legend>{t.launch.agentLabel}</legend>
      {/* ① No agent to pick: say why and give the way to get one, instead of a form that can't be finished. */}
      {groups.length === 0 && <div className="ms-callout"><p>{t.launch.noAgents}</p>
        {onSetup && <div className="ms-actions"><button type="button" className="ms-button ms-button--primary ms-button--small" onClick={onSetup}>{t.launch.noAgentsCta}</button></div>}</div>}
      {groups.map((group) => <div key={group.key} className="ms-agents-pick__group">
        <p className="ms-result__label">{group.label}</p>
        {group.agents.map((item) => <label key={item.id} className="ms-agent-option" data-checked={agentId === item.id} data-tone={isOnline(item) ? 'ok' : 'off'}>
          <input type="radio" name="agent" value={item.id} checked={agentId === item.id} onChange={() => setAgentId(item.id)} required />
          <span className="ms-avatar" aria-hidden="true">{initialOf(item.name)}</span>
          <span className="ms-agent-option__text"><strong>{item.name || item.id.slice(0, 8)}</strong><small><RuntimeChip runtime={item.runtime} /></small>
            {agentOfflineWhy(t, item) && <small className="ms-agent__why">{agentOfflineWhy(t, item)}</small>}</span>
          <span className="ms-status" data-tone={isOnline(item) ? 'ok' : 'off'}><span className="ms-dot" aria-hidden="true" />{isOnline(item) ? t.agents.online : item.runtime?.status === 'offline' ? t.agents.offline : t.agents.statusUnknown}</span>
        </label>)}
      </div>)}
      {agent && !isOnline(agent) && <p className="ms-callout ms-callout--warn">{t.launch.offlineHint}</p>}
    </fieldset>
    <AttachmentPicker files={files} onChange={setFiles} agentcore={agent?.runtime?.kind === 'agentcore'} />
    {/* Optional (0.4.2): a name for the user's own next step; the result comes back by its ref either way. */}
    <label>{t.launch.stepLabel}<input value={step} onChange={(event) => setStep(event.target.value)} placeholder={t.launch.stepPlaceholder} maxLength={200} /><small>{t.launch.stepHint}</small></label>
    <section className="ms-preview-box" aria-live="polite">
      <p className="ms-result__label">{t.launch.previewTitle}</p>
      <p>{agent ? t.launch.preview(workspaceLabel(board) || board.connection.workspace_id || '—', agent.name || agent.id.slice(0, 8), runtimePlace(t, agent.runtime)) : t.launch.previewNoAgent}</p>
    </section>
    <div className="ms-actions"><button type="submit" className="ms-button ms-button--primary ms-button--large" disabled={busy || waiting} aria-describedby={waiting || gaps.emptyDescription ? 'ms-launch-missing' : undefined}>{busy ? t.launch.sending : t.launch.submit}</button></div>
    {/* An empty description is only pointed out, never refused (live test T8: a hand-off sent by mistake had none). */}
    {(waiting || gaps.emptyDescription) && <p id="ms-launch-missing" className="ms-muted ms-launch__missing">{missing.length > 0 ? t.launch.missing(missing) : staging ? t.attachments.busy : t.launch.descriptionEmpty}</p>}
    {problem && <p className="ms-callout ms-callout--fail" role="alert">{problem}</p>}
  </form>
}
