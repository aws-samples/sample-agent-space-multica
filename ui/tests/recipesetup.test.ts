// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
// "Let AI set up another environment": one entry for all of setup-recipes/. The request names the skill and the
// folder, never a recipe, so adding or removing a recipe needs no UI change; the chat opens with it filled in, unsent.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { AI_SETUP_AGENT, AI_SETUP_SKILL, aiSetupLaunch } from '../src/setupChat.ts'
import { CATALOGS } from '../src/copy.ts'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const recipesDir = new URL('../../setup-recipes/', import.meta.url)
const recipeIds = () => (existsSync(recipesDir) ? readdirSync(recipesDir, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name) : [])

test('the request names the shipped skill and the recipes folder, in both languages, and is never sent', () => {
  assert.match(read(`../../skills/${AI_SETUP_SKILL}/SKILL.md`), /setup-recipes\//)
  for (const lang of ['en', 'zh-CN'] as const) {
    const { message, hint, button } = CATALOGS[lang].recipeSetup
    assert.ok(message.includes(AI_SETUP_SKILL) && message.includes('setup-recipes/'), lang)
    assert.ok(hint && button, lang)
    assert.deepEqual(aiSetupLaunch(message), { agent: AI_SETUP_AGENT, message, autoSend: false })
    assert.deepEqual(aiSetupLaunch(message, 'member-build-bot'), { slotKey: 'member-build-bot', message, autoSend: false })
  }
})

test('0.5.5 the "Prepare a runtime" drawer has the entry too, with a message that says where it came from', () => {
  const wizards = read('../src/Wizards.tsx')
  assert.match(wizards, /^import \{ RecipeSetup \} from '\.\/RecipeSetup'$/m)
  // inside CapacityWizard, on its first step (the runtime type choice), so a user who is already connected finds it
  const capacity = wizards.slice(wizards.indexOf('export function CapacityWizard'), wizards.indexOf('export function AgentWizard'))
  const firstStep = capacity.slice(capacity.indexOf("{step === 'a1' && <>"), capacity.indexOf('</>}', capacity.indexOf("{step === 'a1' && <>")))
  assert.ok(firstStep.includes('<RecipeSetup board={board} from="runtime" />'))
  assert.equal(wizards.match(/<RecipeSetup /g)?.length, 1)
  // the Connect page keeps the default
  assert.ok(read('../src/Connect.tsx').includes('<RecipeSetup board={board} />'))
  assert.match(read('../src/RecipeSetup.tsx'), /from === 'runtime' \? t\.recipeSetup\.runtimeMessage : t\.recipeSetup\.message/)
  // the drawer's own hint: "above" there is the runtime types, so it says how the guided way differs
  assert.match(read('../src/RecipeSetup.tsx'), /from === 'runtime' \? t\.recipeSetup\.runtimeHint : t\.recipeSetup\.hint/)
  for (const lang of ['en', 'zh-CN'] as const) {
    const { message, runtimeMessage, hint, runtimeHint } = CATALOGS[lang].recipeSetup
    assert.ok(runtimeMessage.includes(AI_SETUP_SKILL) && runtimeMessage.includes('setup-recipes/'), lang)
    assert.notEqual(runtimeMessage, message, lang)
    assert.ok(runtimeHint && runtimeHint !== hint, lang)
    assert.deepEqual(aiSetupLaunch(runtimeMessage), { agent: AI_SETUP_AGENT, message: runtimeMessage, autoSend: false })
  }
})

test('the page names no recipe, so a recipe folder can be added or removed alone', () => {
  const page = read('../src/RecipeSetup.tsx') + read('../src/copy.ts') + read('../src/Connect.tsx') + read('../src/Wizards.tsx')
  for (const id of recipeIds()) assert.ok(!new RegExp(`(?<![A-Za-z0-9_-])${id}(?![A-Za-z0-9_-])`).test(page), id)
  assert.ok(!read('../src/RecipeSetup.tsx').includes('flow='))
})
