// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import { useState } from 'react'
import type { ChatLauncher } from '@kirocrew/app-sdk'
import { useChatLauncher } from './AiSetup'
import { agentGroups, canLaunchChat, crewChatSlot, initialOf, safeUrl, setupState, type Board, type BoardAgent, type CrewAgent } from './board'
import { useText } from './i18n'
import { agentOfflineWhy, ConnectFirst, isOnline, ModelLine, NoLinkNote, notConnected, RuntimeCheck, RuntimeChip, SetupChecklist, WebUrlNote } from './Shared'
import { runtimeLabel } from './lanes'

// 0.4.5 (K-7): the Agents tab, split out of App.tsx.

/** "Open chat" for a Bot in this Kiro Crew: the host opens its chat thread; the app never sends anything. */
/** Shown only when the host has openChat: opens the Bot's existing thread (conductor ruling: openChat, not createChat).
 *  If the host still refuses at click time, the user is told where to find it. */
function CrewChatButton({ agent, launcher, onFallback }: { agent: CrewAgent; launcher: ChatLauncher; onFallback: (text: string) => void }) {
  const t = useText()
  const slot = crewChatSlot(agent)
  if (!slot) return null
  const open = async () => {
    try {
      await launcher.openChat({ slotKey: slot })
    } catch { onFallback(t.chat.unavailable(agent.name)) }
  }
  return <button type="button" className="ms-button ms-button--small" onClick={() => void open()}>{t.chat.open}</button>
}

/** One Multica agent: name, where it runs (the runtime's type is said once, on the runtime), whether it's online,
 *  and the two things you do with it. The latest task is a small link under the name, never louder than it. */
function AgentRow({ agent, board, canLaunch, onLaunch, onOpenTask }: { agent: BoardAgent; board: Board; canLaunch: boolean; onLaunch: (agentId: string, origin: HTMLElement) => void; onOpenTask: (ref: string, origin: HTMLElement) => void }) {
  const t = useText()
  const task = board.tasks.find((item) => item.ref === agent.recent_task_ref)
  const chat = safeUrl(agent.chat_url)
  const online = isOnline(agent)
  const name = agent.name || agent.id.slice(0, 8)
  const why = agentOfflineWhy(t, agent)
  return <li className="ms-agent" data-online={online}>
    <span className="ms-avatar" aria-hidden="true">{initialOf(agent.name)}</span>
    <span className="ms-agent__body"><strong>{name}</strong><small className="ms-agent__rt">{agent.runtime && <>{t.agents.runsOnLabel} </>}<RuntimeChip runtime={agent.runtime} /></small>
      {why && <small className="ms-agent__why">{why}</small>}
      {task && <button type="button" className="ms-link ms-agent__recent" onClick={(event) => onOpenTask(task.ref, event.currentTarget)}>{t.agents.recentTask(task.title)}</button>}</span>
    <span className="ms-agent__end">
      <span className="ms-status" data-tone={online ? 'ok' : 'off'}><span className="ms-dot" aria-hidden="true" />{online ? t.agents.online : agent.runtime?.status === 'offline' ? t.agents.offline : t.agents.statusUnknown}</span>
      <span className="ms-agent__actions">
        {canLaunch && <button type="button" className={`ms-button ms-button--small${online ? ' ms-button--primary' : ''}`} aria-label={t.agents.handToLabel(name)} onClick={(event) => onLaunch(agent.id, event.currentTarget)}>{t.agents.handTo}</button>}
        {chat && <a className="ms-link" href={chat} target="_blank" rel="noopener noreferrer">{t.chat.inMultica}</a>}
      </span>
    </span>
  </li>
}

const onlineFirst = <T extends { status?: string | null }>(items: readonly T[]) => [...items].sort((a, b) => Number(b.status === 'online') - Number(a.status === 'online'))

/** Agents tab: two columns. Main: the agents (mine / shared with the team; empty groups are one line). Side, narrow:
 *  where they run, then the Bots in this Kiro Crew. One column when narrow, in that same order. */
export function AgentsView({ board, busy, onOpenTask, onNew, onPrepare, onSync, onConnect, onNote, onLaunch }: {
  board: Board; busy: boolean; onOpenTask: (ref: string, origin: HTMLElement) => void; onNew: (origin: HTMLElement) => void; onPrepare: (origin: HTMLElement) => void
  onSync: () => void; onConnect: () => void; onNote: (text: string) => void; onLaunch: (agentId: string, origin: HTMLElement) => void
}) {
  const t = useText()
  const launcher = useChatLauncher()
  const [naming, setNaming] = useState(false)
  const labels: Record<string, string> = { mine: t.agents.mine, shared: t.agents.shared, unsorted: t.agents.unsorted }
  const multica = safeUrl(board.links.multica_agents)
  const canLaunch = board.connection.status === 'connected'
  const unlabeled = board.runtimes.some((runtime) => runtime.kind === 'unknown')
  const row = (agent: BoardAgent) => <AgentRow key={agent.id} agent={agent} board={board} canLaunch={canLaunch} onLaunch={onLaunch} onOpenTask={onOpenTask} />
  // ⑥ Not connected: the page says only "connect first"; no wizard buttons, no empty lists, no link reasons.
  if (notConnected(board)) return <div className="ms-agents-view">
    <header className="ms-section-head"><div><h2 id="ms-agents-title" tabIndex={-1}>{t.agents.title}</h2><p className="ms-muted">{t.agents.intro}</p></div></header>
    <ConnectFirst onConnect={onConnect} />
  </div>
  // ① In dependency order (prepare a runtime → new agent → Multica). While a step is missing, the checklist's button
  // is the only primary one; once everything is there, "new agent" leads as before.
  const setup = setupState(board)
  const ready = setup.next === 'launch'
  return <div className="ms-agents-view">
    {/* While the checklist shows, its step is the way in: the header keeps only the Multica link (PR12_REVIEW 建议-1). */}
    <header className="ms-section-head"><div><h2 id="ms-agents-title" tabIndex={-1}>{t.agents.title}</h2><p className="ms-muted">{t.agents.intro}</p></div>
      <div className="ms-actions">{ready && <><button type="button" className="ms-button" onClick={(event) => onPrepare(event.currentTarget)}>{t.flowA.cta}</button><button type="button" className="ms-button ms-button--primary" onClick={(event) => onNew(event.currentTarget)}>{t.flowB.cta}</button></>}{multica && <a className="ms-button" href={multica} target="_blank" rel="noopener noreferrer">{t.agents.openMultica}</a>}</div>
      {multica && <WebUrlNote show={board.connection.web_url_hint} onFix={onConnect} />}</header>
    {!ready && <SetupChecklist board={board} onConnect={() => onConnect()} onPrepare={onPrepare} onNew={onNew} />}
    <div className="ms-agents-cols">
      <section className="ms-card ms-agents-main" aria-label={t.agents.title}>
        {/* ⑦ No agent at all: say why, instead of "Mine: none yet" twice. No button here: an empty list only shows
            while the checklist does, and its current step is the one way in (AGENT_RUNTIME_P0_BATCH1_CHANGES.md ⑦). */}
        {board.agents.length === 0 && <div className="ms-empty">
          <p>{setup.onlineRuntimes > 0 ? t.agents.noAgentsHasRuntime(setup.onlineRuntimes) : t.agents.noAgentsNoRuntime}</p>
        </div>}
        {board.agents.length > 0 && agentGroups(board.agents).map((group) => {
          const count = group.online.length + group.offline.length
          if (!count) return <p key={group.key} className="ms-agents__empty">{t.agents.noneIn(labels[group.key])}</p>
          return <div key={group.key} className="ms-agents__group" role="group" aria-labelledby={`ms-ag-${group.key}`}>
            <h3 id={`ms-ag-${group.key}`} className="ms-agents__title">{labels[group.key]}<span className="ms-count">{count}</span></h3>
            {group.key === 'unsorted' && <p className="ms-muted ms-agents__note">{t.agents.unsortedHint}</p>}
            {group.online.length > 0 && <ul className="ms-agent-list">{group.online.map(row)}</ul>}
            {group.offline.length > 0 && (group.online.length
              ? <details className="ms-agents__offline"><summary>{t.agents.offlineMore(group.offline.length)}</summary><ul className="ms-agent-list">{group.offline.map(row)}</ul></details>
              : <ul className="ms-agent-list">{group.offline.map(row)}</ul>)}
          </div>
        })}
      </section>
      <div className="ms-agents-side">
        <section className="ms-card" aria-labelledby="ms-rt-title">
          <h3 id="ms-rt-title" className="ms-card__title">{t.agents.runtimesTitle}</h3>
          {/* ⑦ No runtime at all: why the list is empty and how one gets here (the checklist above has the button). */}
          {board.runtimes.length === 0 && <div className="ms-empty"><p>{t.agents.noRuntimes}</p></div>}
          <ul className="ms-agent-list">{onlineFirst(board.runtimes).map((runtime) => {
            const href = safeUrl(runtime.new_agent_url)
            const kind = t.agents.kinds[runtime.kind] ?? runtime.kind
            return <li key={runtime.id} data-online={runtime.status === 'online'}>
              <span className="ms-kind" data-kind={runtime.kind} aria-hidden="true">{t.agents.kindIcons[runtime.kind] ?? '?'}</span>
              <span><strong>{runtimeLabel(runtime)}</strong>
                <small>{runtime.kind === 'unknown'
                  ? <>{kind} <button type="button" className="ms-info" aria-label={t.agents.kindInfo} aria-controls="ms-naming" aria-expanded={naming} onClick={() => setNaming(true)}>ⓘ</button></>
                  : kind}{runtime.last_seen_at && <span className="ms-nowrap"> · {t.agents.seen(t.ago(runtime.last_seen_at))}</span>}</small>
                <ModelLine runtime={runtime} />
                <RuntimeCheck runtime={runtime} />
                {href && runtime.status === 'online' && <a className="ms-link" href={href} target="_blank" rel="noopener noreferrer">{t.agents.newHere}</a>}</span>
              <span className="ms-status" data-tone={runtime.status === 'online' ? 'ok' : 'off'}><span className="ms-dot" aria-hidden="true" />{runtime.status === 'online' ? t.agents.online : runtime.status === 'offline' ? t.agents.offline : t.agents.statusUnknown}</span>
            </li>
          })}</ul>
          {/* The --device-name note: once, under the list, only when some runtime's type isn't labeled. */}
          {unlabeled && <details id="ms-naming" className="ms-agents__naming" open={naming} onToggle={(event) => setNaming((event.currentTarget as HTMLDetailsElement).open)}>
            <summary>{t.agents.namingTitle}</summary><p>{t.agents.unknownHint}</p></details>}
          {!safeUrl(board.links.new_agent) && <NoLinkNote board={board} busy={busy} onSync={onSync} onConnect={onConnect} />}
        </section>
        {/* Section 17.1: a Bot in this Kiro Crew chats in Crew; the app only opens the chat. */}
        <section className="ms-card" aria-labelledby="ms-crew-title">
          <h3 id="ms-crew-title" className="ms-card__title">{t.chat.crewTitle}</h3>
          {board.crew_agents?.length ? <>
            <p className="ms-muted">{t.chat.crewHint}</p>
            {!canLaunchChat(launcher) && <p className="ms-callout">{t.chat.unavailableAll}</p>}
            <ul className="ms-agent-list">{board.crew_agents.map((agent) => <li key={agent.id}>
              <span className="ms-avatar" aria-hidden="true">{initialOf(agent.name)}</span>
              <span><strong>{agent.name}</strong>{agent.status && <small>{t.chat.botStatus[agent.status] ?? agent.status}</small>}</span>
              {canLaunchChat(launcher) && <CrewChatButton agent={agent} launcher={launcher} onFallback={onNote} />}
            </li>)}</ul></> : <p className="ms-muted">{t.chat.crewEmpty}</p>}
        </section>
      </div>
    </div>
  </div>
}
