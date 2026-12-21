// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// "Let AI set it up": what the button hands the host's chat launcher. Pure, so tests check it. The app only opens the
// chat and fills in the request; the user presses Send, and the agent follows skills/agent-space-setup (it writes the
// scripts, the user runs them). Nothing here calls AWS or Multica. (setupChat.ts, not aiSetup.ts: the component is
// AiSetup.tsx, and the two names would clash on a case-insensitive disk.)

/** The skill the message names (skills/agent-space-setup/SKILL.md, shipped with the app). */
export const AI_SETUP_SKILL = 'agent-space-setup'
/** The ordinary Kiro Crew agent a new chat runs. openChat needs no manifest grant, so app.json declares no
 *  permissions.chatLaunch (0.6.0: that grant only covers chats an app creates under its own key prefix, and this app creates none). */
export const AI_SETUP_AGENT = 'kirocrew'

export type AiSetupLaunch = { agent?: string; slotKey?: string; message: string; autoSend: false }

/** A new chat with the ordinary agent, or a Bot's own thread (its member-<slug> slot): the message is staged, never sent. */
export function aiSetupLaunch(message: string, slotKey?: string | null): AiSetupLaunch {
  return slotKey ? { slotKey, message, autoSend: false } : { agent: AI_SETUP_AGENT, message, autoSend: false }
}
