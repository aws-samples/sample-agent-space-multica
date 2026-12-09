// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import { useState } from 'react'
import * as sdk from '@kirocrew/app-sdk'
import type { ChatLauncher } from '@kirocrew/app-sdk'
import { aiSetupLaunch } from './setupChat'
import { canLaunchChat, crewChatSlot, type Board } from './board'
import { CopyButton } from './Detail'
import { useText } from './i18n'
import type { FlowId } from './wizardPlan'

// Resolved once per module load, so the hook call order never changes. Absent on hosts without the chat launcher.
const host: Partial<typeof sdk> = sdk
export const useChatLauncher: () => ChatLauncher | null = typeof host.useChatLauncher === 'function' ? host.useChatLauncher : () => null

/** "Let AI set it up" next to a deploy wizard entry: a new chat with the ordinary Kiro Crew agent, with the request
 *  filled in and not sent. One "Hand it to my Bot…" per card opens a picker of the Bots the app may reach (their own
 *  threads). Without a chat launcher, or when it fails, the request is shown to copy. */
export function AiSetup({ board, flows }: { board: Board; flows: readonly FlowId[] }) {
  const t = useText()
  const launcher = useChatLauncher()
  const [copy, setCopy] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const canOpen = canLaunchChat(launcher)
  const bots = canOpen ? (board.crew_agents ?? []).flatMap((agent) => { const slot = crewChatSlot(agent); return slot ? [{ name: agent.name, slot }] : [] }) : []
  const [slot, setSlot] = useState<string | null>(null)
  const chosen = bots.find((bot) => bot.slot === slot) ?? bots[0]
  const many = flows.length > 1
  const open = (flow: FlowId, slot?: string) => {
    const message = t.aiSetup.message(t.dw.flows[flow].title, flow)
    if (!launcher || !canLaunchChat(launcher)) { setCopy(message); return }
    try {
      const done = launcher.openChat(aiSetupLaunch(message, slot))
      if (done && typeof (done as Promise<unknown>).catch === 'function') (done as Promise<unknown>).catch(() => setCopy(message))
    } catch { setCopy(message) }
  }
  return <div className="ms-aisetup">
    <p className="ms-muted">{t.aiSetup.hint}</p>
    <div className="ms-actions">
      {flows.map((flow) => <button key={flow} type="button" className="ms-button" onClick={() => open(flow)}>
        {many ? t.aiSetup.buttonFor(t.dw.flows[flow].short) : t.aiSetup.button}</button>)}
      {bots.length > 0 && <button type="button" className="ms-button" aria-expanded={picking} onClick={() => setPicking(!picking)}>{t.aiSetup.toBot}</button>}
    </div>
    {picking && chosen && <div className="ms-actions">
      <label>{t.aiSetup.botLabel}<select value={chosen.slot} onChange={(event) => setSlot(event.target.value)}>
        {bots.map((bot) => <option key={bot.slot} value={bot.slot}>{bot.name}</option>)}</select></label>
      {flows.map((flow) => <button key={flow} type="button" className="ms-button" onClick={() => open(flow, chosen.slot)}>
        {t.aiSetup.openInBot(many ? t.dw.flows[flow].short : undefined)}</button>)}
    </div>}
    {copy && <div className="ms-callout" role="status">
      <p>{t.aiSetup.copyIntro}</p>
      <pre className="ms-file__text">{copy}</pre>
      <CopyButton value={copy} />
    </div>}
  </div>
}
