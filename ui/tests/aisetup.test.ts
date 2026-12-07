// "Let AI set it up": the button opens a chat with the request filled in and never sends it; the request names the
// skill that ships with the app and the flow; a Bot gets its own thread.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { AI_SETUP_AGENT, AI_SETUP_SKILL, aiSetupLaunch } from '../src/setupChat.ts'
import { canLaunchChat } from '../src/board.ts'
import { CATALOGS } from '../src/copy.ts'
import { FLOWS } from '../src/wizardPlan.ts'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('a new chat runs the ordinary agent; a Bot gets its own thread; nothing is sent', () => {
  assert.deepEqual(aiSetupLaunch('hi'), { agent: AI_SETUP_AGENT, message: 'hi', autoSend: false })
  assert.deepEqual(aiSetupLaunch('hi', null), { agent: AI_SETUP_AGENT, message: 'hi', autoSend: false })
  assert.deepEqual(aiSetupLaunch('hi', 'member-build-bot'), { slotKey: 'member-build-bot', message: 'hi', autoSend: false })
  // the agent is one the app declares for chats it opens
  const manifest = JSON.parse(read('../../app.json'))
  assert.ok(manifest.permissions.chatLaunch.agents.includes(AI_SETUP_AGENT))
})

test('the request names the shipped skill, the flow and its wizard title, in both languages', () => {
  const manifest = JSON.parse(read('../../app.json'))
  assert.ok(manifest.skills.includes(`skills/${AI_SETUP_SKILL}`))
  assert.match(read(`../../skills/${AI_SETUP_SKILL}/SKILL.md`), new RegExp(`^---\\nname: ${AI_SETUP_SKILL}\\n`))
  for (const lang of ['en', 'zh-CN'] as const) {
    const t = CATALOGS[lang]
    for (const flow of FLOWS) {
      const message = t.aiSetup.message(t.dw.flows[flow].title, flow)
      assert.ok(message.includes(AI_SETUP_SKILL), `${lang} ${flow}`)
      assert.ok(message.includes(`flow=${flow}`), `${lang} ${flow}`)
      assert.ok(message.includes(t.dw.flows[flow].title), `${lang} ${flow}`)
    }
    // the user still runs every command, and the hint says the agent never calls AWS or Multica
    assert.match(t.aiSetup.message('x', 'private'), lang === 'en' ? /I run them myself/ : /由我自己运行/)
    assert.match(t.aiSetup.hint, /AWS/)
    assert.ok(t.aiSetup.openInBot('Private').includes('Private'))
    // the copy fallback also covers a launcher that failed, so it doesn't claim the host can't open chats
    assert.doesNotMatch(t.aiSetup.copyIntro, /can’t open a chat from an app|还不能从 App 打开/)
  }
})

test('one "Hand it to my Bot…" per card, then the Bot is picked (no button per Bot and flow)', () => {
  const component = read('../src/AiSetup.tsx')
  assert.equal(component.match(/t\.aiSetup\.toBot\b/g)?.length, 1)
  assert.match(component, /bots\.length > 0 && <button[^>]*aria-expanded=\{picking\}/)
  assert.match(component, /<select value=\{chosen\.slot\}/)
  assert.doesNotMatch(component, /bots\.flatMap\(\(bot\) => flows\.map/)
})

test('without a chat launcher the button falls back to copying the request', () => {
  assert.equal(canLaunchChat(null), false)
  assert.equal(canLaunchChat({}), false)
  assert.equal(canLaunchChat({ openChat: () => undefined }), true)
  const component = read('../src/AiSetup.tsx')
  assert.match(component, /if \(!launcher \|\| !canLaunchChat\(launcher\)\) \{ setCopy\(message\); return \}/)
  assert.match(component, /catch \{ setCopy\(message\) \}/)
  // both wizard entries carry it: the Connect page's "No Multica yet?" card and the runtime step of "Prepare a runtime"
  assert.match(read('../src/Connect.tsx'), /<AiSetup board=\{board\} flows=\{\['private', 'public'\]\} \/>/)
  assert.match(read('../src/Wizards.tsx'), /<AiSetup board=\{board\} flows=\{\[path === 'agentcore' \? 'agentcore' : 'ec2'\]\} \/>/)
})
