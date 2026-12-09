// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
import { useState } from 'react'
import { aiSetupLaunch } from './setupChat'
import { useChatLauncher } from './AiSetup'
import { canLaunchChat, crewChatSlot, type Board } from './board'
import { CopyButton } from './Detail'
import { useText } from './i18n'

/** "Let AI set up another environment": one entry for every recipe in setup-recipes/. The page knows no recipe: the
 *  message asks the agent to read that folder and list what is there, so adding or removing a recipe needs no UI
 *  change and no rebuild. Opens a new chat (or a Bot's own thread) with the message filled in and not sent; without a
 *  chat launcher, or when it fails, shows the message to copy. Same launch rules as AiSetup.tsx (v1, kept as is).
 *  from="runtime" (0.5.5, the "Prepare a runtime" drawer): the hint says how it differs from picking a runtime type
 *  above, and the message says where it came from and asks the agent to list first the recipes that make a runtime
 *  (a request to the agent, not something the page enforces); it still names no recipe. */
export function RecipeSetup({ board, from = 'connect' }: { board: Board; from?: 'connect' | 'runtime' }) {
  const t = useText()
  const launcher = useChatLauncher()
  const [copy, setCopy] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const [slot, setSlot] = useState<string | null>(null)
  const canOpen = canLaunchChat(launcher)
  const bots = canOpen ? (board.crew_agents ?? []).flatMap((agent) => { const key = crewChatSlot(agent); return key ? [{ name: agent.name, slot: key }] : [] }) : []
  const chosen = bots.find((bot) => bot.slot === slot) ?? bots[0]
  const message = from === 'runtime' ? t.recipeSetup.runtimeMessage : t.recipeSetup.message
  const hint = from === 'runtime' ? t.recipeSetup.runtimeHint : t.recipeSetup.hint
  const open = (slotKey?: string) => {
    if (!launcher || !canLaunchChat(launcher)) { setCopy(message); return }
    try {
      const done = launcher.openChat(aiSetupLaunch(message, slotKey))
      if (done && typeof (done as Promise<unknown>).catch === 'function') (done as Promise<unknown>).catch(() => setCopy(message))
    } catch { setCopy(message) }
  }
  return <div className="ms-aisetup">
    <p className="ms-muted">{hint}</p>
    <div className="ms-actions">
      <button type="button" className="ms-button" onClick={() => open()}>{t.recipeSetup.button}</button>
      {bots.length > 0 && <button type="button" className="ms-button" aria-expanded={picking} onClick={() => setPicking(!picking)}>{t.aiSetup.toBot}</button>}
    </div>
    {picking && chosen && <div className="ms-actions">
      <label>{t.aiSetup.botLabel}<select value={chosen.slot} onChange={(event) => setSlot(event.target.value)}>
        {bots.map((bot) => <option key={bot.slot} value={bot.slot}>{bot.name}</option>)}</select></label>
      <button type="button" className="ms-button" onClick={() => open(chosen.slot)}>{t.aiSetup.openInBot()}</button>
    </div>}
    {copy && <div className="ms-callout" role="status">
      <p>{t.aiSetup.copyIntro}</p>
      <pre className="ms-file__text">{copy}</pre>
      <CopyButton value={copy} />
    </div>}
  </div>
}
