# Agent Farm

> **Agent Farm** is the new name of this app (formerly Agent Space). Only the displayed name changed: for
> compatibility, the app id and route (`agent-space-multica`), the skills (`agent-space-tasks`, `agent-space-setup`),
> the MCP server (`agent-space`) and the repository keep the old name.
>
> **Agent Farm** 是本 App 的新名字（原名 Agent Space）。只改了显示的名字：为保持兼容，App id 和路由（`agent-space-multica`）、skill（`agent-space-tasks`、`agent-space-setup`）、MCP 服务器（`agent-space`）和仓库沿用旧名。

Hand one step of your Kiro Crew work to a cloud or teammate agent on your own
[Multica](https://github.com/multica-ai/multica), and get the verified result back into your flow, exactly once.

> **Sample code for demonstration and evaluation only, not for production use.** The app, the CloudFormation
> templates and the scripts in `deploy/` are examples: review, test and adapt them before you rely on them. What you
> deploy in your own AWS account is your responsibility under the
> [AWS Shared Responsibility Model](https://aws.amazon.com/compliance/shared-responsibility-model/), and it is billed
> to that account.
>
> **仅用于演示和评估，不适用于生产环境。** 本 App、`deploy/` 下的 CloudFormation 模板和脚本都是示例代码，使用前请自行审阅、测试并按需修改。你在自己 AWS 账号里部署的资源由你负责（见 [AWS 责任共担模型](https://aws.amazon.com/compliance/shared-responsibility-model/)），费用也计入这个账号。

![Agent Farm: hand off a step, get the verified result back, exactly once](assets/hero.png)

> 中文简介：Agent Farm 是一个 Kiro Crew App。你在本机流程里挑出一步，交给你自己部署的 Multica 上的 agent
> （云上的机器或同事的电脑）去跑。任务真正结束、结论核对过，并且你确认之后，结果才回到你的流程，而且只回来一次。
> App 不托管任何服务，令牌只留在你本机。界面支持简体中文和英文，跟随 Kiro Crew 的语言设置。

## What it does

- **Hand off a step.** The app records the step locally before anything is sent, so the same step is never handed
  off twice, then creates a Multica issue assigned to one agent you pick.
- **See where every hand-off stands.** The task desk shows what came back, whether it is done, and what waits on
  you. A task's details show the result first, then the flow of each attempt.
- **Pick the result up once.** A result comes back only when the task really finished. Output files are downloaded
  and checked against the name, size and sha256 the agent declared; files that do not match are refused. You confirm,
  and the step continues once.
- **Work from a chat.** Ordinary chats on Kiro Crew's default agent can hand off and follow tasks through the app's
  MCP tools: Kiro Crew adds the app's MCP server to that agent. A Bot's own chat does not have the tools; a Bot hands
  off through its worker once you add the app's `agent-space` server to that Bot. Confirming, cancelling and
  rerunning go through Kiro Crew's tool approval in that chat, plus a `user_confirmed` flag the agent sets itself
  (see Known limitations).
- **Continue with feedback.** When a result is not right yet, tell the same agent what to change and it runs another
  round on the same issue. This is on by default and has no limit on the rounds; the sync bar only turns it on or off.
- **Attach files.** A hand-off and "Continue with feedback" can carry up to 5 files (20 MiB each, 50 MiB together;
  documents, images, text and data files, never HTML, SVG, scripts, executables or archives). They stay on this
  computer until you confirm, then go to Multica as your attachments, with the command the agent uses to download
  them. Agents on a device or an EC2 runner can read them; AgentCore agents cannot yet.
- **Follow a flow handed off in steps.** Steps that continue each other are shown as one flow, and a task's lane
  chart draws every step of it, each one joined to the step it continues.
- **See other agents on the same issue.** When an agent in Multica @mentions, reassigns or is woken onto the issue,
  their runs get their own lane, counted per agent. Only the agent you picked gives the result, and cancel and rerun
  apply only to it.
- **Set up Multica and runtimes on your own AWS (optional).** "No Multica yet?" on the Connect page walks you through
  deploying a Multica control plane with CloudFormation; "Prepare a runtime" does the same for an EC2 runner or an
  AgentCore runtime. The templates and scripts ship in the app's `deploy/` folder, and you run every command yourself.

| Task desk | Task details |
|---|---|
| ![Task desk with demo data](assets/screenshots/01-task-desk.png) | ![A task waiting for your confirmation](assets/screenshots/02-task-detail.png) |
| **Checked output files** | **Chinese UI, dark theme** |
| ![Output files checked by size and sha256](assets/screenshots/03-verified-files.png) | ![The task desk in Simplified Chinese](assets/screenshots/04-task-desk-zh-dark.png) |

All screenshots use demo data from the app's own mock backend (`ui/dev/`), a development tool that is not part of
the installed app.

## Requirements

- Kiro Crew **0.13.0 or later** (`minKiroCrewVersion` in `app.json`). Developed and tested on macOS; Windows is not tested.
- A **self-hosted Multica v0.11.0** you can reach, with an account, a workspace, and at least one agent whose runtime
  is online. The app works with what Multica already has; it does not create agents or start machines.
- **There is no built-in demo mode.** To try the app you need a Multica it can reach. If you don't have one, the
  Connect page's "No Multica yet?" guide walks you through deploying one in your own AWS account, or you can run
  Multica locally with Multica's official install script, pinned to v0.11.0 (user guide §3.2).
- No AWS account is needed unless you use the optional CloudFormation guides. The app itself makes no AWS calls.

## Install

From the Kiro Crew App Store (once listed), or from git:

```sh
kirocrew app install https://github.com/aws-samples/sample-agent-space-multica --ref v0.7.0
```

Then open **/apps**, find **Agent Farm** and enable it.

### Trust the app when you enable it

Agent Farm is a third-party app, and Kiro Crew does not run third-party code until you trust it. When you enable
it, Kiro Crew shows a consent dialog: choose to trust this app. Until you do, enabling fails with
`app_execution_denied`, and none of its backend, cron, MCP server or skill is registered. (You can instead turn on
*Settings → Security → Third-party apps → Trust every third-party app*, which trusts all of them.)

Review the code before you trust it: a Kiro Crew app runs with the same rights as Kiro Crew itself.

### Approve the optional items once

After enabling, the app's page shows a card listing what is still unapproved. Approve these on the app's detail page
(`/apps/detail/agent-space-multica`); the app cannot approve them itself. Without them the app page still works:
connecting, handing off, reading results and confirming do not depend on them.

| Item | What you lose without it |
|---|---|
| Notifications ("Needs you") | No bell when a task needs you; the "Waiting for you" list still shows it |
| Member records (`/api/member-records/*`) | Tasks do not appear on a Bot's Dashboard |
| Read your Bots (`bots: read`, `/api/members`) | The app cannot list your Bots |
| Wake Bots (`bots: wake`, plus ticking each Bot under "Bots this app can reach") | A Bot is not woken when its task comes back |

### First use

1. Open **Agent Farm** from the sidebar. The first screen asks you to connect your Multica.
2. Enter your Multica address and workspace ID, then sign in once in your browser; the app requests a 30-day token
   for you. Or paste a short-lived personal access token you made yourself.
3. Either way the token is checked with `GET /api/me` before it is saved, and only the app backend reads it. It is
   never returned to the browser or shown to a Bot.
4. Choose where the token lives: **Keep in memory only**, or **Save on this computer** (a file in the app's data
   directory, directory mode 0700, file mode 0600). If agents also run on this computer, keep it in memory only.

## What the app does once enabled

Everything below is declared in `app.json`; the consent dialog lists it too.

| Declared | Used for |
|---|---|
| `backend` (Python, `backend/server.py`, port assigned by Kiro Crew) | The app's own API; it syncs with Multica every 30 s by default (10 s, 30 s, 1 min or 5 min) |
| `crons`: `reconcile-backstop` every 180 s | A silent catch-up sync when the backend is not running; it runs a script, not a model |
| `permissions.network` | Calls the Multica address you enter. Besides Multica, the backend calls only the local Kiro Crew gateway (Bot Dashboard records, notifications and Bot wake-ups) and, when Multica answers a file download with a redirect (for example to S3 or CloudFront), that one https address, without the token |
| `permissions.storage` | Local records (SQLite), connection settings, the token file if you chose it, downloaded output files, files you attach until Multica has them (unused ones are removed after 24 hours) |
| `credentialMasks`: `secrets/` | Hides the token directory from a Bot's sandbox (see limitations) |
| `mcpServers`: `agent-space` (`backend/mcp_server.py`) | 10 tools a chat on the default agent, or a Bot through its worker, uses to hand off, follow, confirm, continue with feedback, cancel, rerun and dismiss |
| `skills`: `agent-space-tasks` | Tells the agent (a default-agent chat or a Bot's worker) how to use those tools; see [SKILL.md](skills/agent-space-tasks/SKILL.md) |
| `skills`: `agent-space-setup` | Lets a Kiro Crew agent help you, by conversation, set up Multica or a runtime in your own AWS. It writes the scripts; you run them. It never calls AWS or Multica. The "Let AI set it up" buttons next to the deploy wizards open a chat with this request filled in. See [README](skills/agent-space-setup/README.en.md) |
| `notifications`: "Needs you" | Rings the bell when a task needs you (after you approve it) |
| `permissions.api`: `/apps/agent-space-multica/api` | The app page calls its own backend. The gateway would accept these calls without the entry, but the page's App SDK client checks every path against `permissions.api` before it sends, so the entry stays. It is a prefix, so it also covers `/apps/agent-space-multica/api/...`; 0.6.0 dropped the redundant `.../api/*` entry |
| `permissions.api`: `/api/member-records/*`, `/api/members`; `permissions.bots`: `read`, `wake` | Writes a Bot's tasks to its Dashboard; lists your Bots (`GET /api/members`) and wakes the Bot that launched a task (`POST /api/members/<bot>/wake`), after you approve them. Until you approve `read`, the backend asks for the list once and then waits until you open the app page. `/api/members` stays a prefix because the one-segment `*` form (`/api/members/*/wake`) needs Kiro Crew 0.15; 0.14.x reads it literally and refuses the wake-up |

The app opens chats ("Let AI set it up", a Bot's chat) only with the host's `openChat`, which needs no grant, so it
declares no `permissions.chatLaunch`.

## Setup recipes

`setup-recipes/` holds one folder per environment that "Let AI set up another environment" (Connect page) can help
with. A Kiro Crew agent reads the recipe, asks its questions and writes the scripts; you run every script yourself,
and each step that writes anything asks for `yes` first. Today there are two:

- a Multica control plane on this computer;
- the device runtime recipe, which **makes this computer a Multica runtime**: it signs this computer's Multica CLI in
  to your Multica and starts a daemon, so agents assigned to that runtime run their tasks on this computer. Use it
  only on a computer where you accept that.

See [setup-recipes/README.en.md](setup-recipes/README.en.md).

## Known limitations

- **Verification status.** The core path (connect with a pasted token, hand off, follow, cancel, rerun, pick the
  result up once, file checks) has run against a real Multica v0.11.0. These have unit tests but have **not** been
  verified on a live Kiro Crew gateway: the browser sign-in round trip, the bell, waking a Bot, the Bot Dashboard
  panel, the language switch once installed, and how the task desk looks inside a real host (reviewed only on the
  mock backend).
- **Opening a chat from the app is not verified on a live host.** The buttons use the host's
  `useChatLauncher().openChat` when it is there. Whether the chat opens with the message only filled in has not been
  tried on a real host yet. If no chat opens, "Let AI set it up" shows the message to copy.
- **The bell speaks the app page's language.** The backend has no language of its own, so it uses the language the
  app page last reported, and English until you open the page once.
- **Commits are not checked.** A commit or branch the agent names is shown as unverified; check it yourself before
  you confirm.
- **You confirm results yourself.** The app cannot wake your own Kiro Crew session. A Bot that launched a task is
  woken (once approved); the Bot identity a task claims is self-reported and not verified.
- **Keep Kiro Crew's per-call approval on for the app's MCP tools.** Handing off, confirming, cancelling, rerunning,
  sending feedback and dismissing need `user_confirmed: true`, which the Bot sets itself; the app cannot check that
  you really agreed. Kiro Crew's approval prompt for each call is the human check, so don't auto-approve the
  `agent-space` MCP server. See [SECURITY_NOTES.md](SECURITY_NOTES.md) 1.2.
- **Agents on cloud runtimes can reach the internet.** On AgentCore, Claude Code runs in `bypassPermissions` mode in
  a Runtime with public network access; the EC2 runner has outbound HTTPS too, and Claude Code there can read the
  runtime owner's PAT. Hand them only work and data you accept on those terms.
- **Which chats have the tools.** Ordinary chats on Kiro Crew's default agent have the app's tools. A Bot's own chat
  does not: it mounts only Kiro Crew's own MCP servers. A worker a Bot dispatches has them once you add the app's
  `agent-space` server to that Bot in its advanced settings, so a Bot hands off through its worker. A Bot has a
  worker only in its own thread on the Bots page; run from the agent picker or a channel, it has none. Each
  `launch_task` call must carry the Bot's `bot_slug`, which the Bot gives its worker; without it (for example from an
  ordinary chat) the task wakes no Bot and is on no Dashboard.
- **Token storage.** The token lives in the backend's memory or in a 0600 file, not in the system keychain: an
  unsigned app backend on a shared interpreter cannot get a keychain item other processes of the same user cannot
  read. `credentialMasks` does not apply on macOS with the kiro-cli built-in sandbox on, or on native Windows, and has
  not been checked on a real host.
- **Attachments.** The app cannot delete a file once Multica has it; delete it on the Multica web page. AgentCore
  agents cannot see attachments yet (the app warns before you send). A Bot attaches files by local path; symlinks and
  hidden or sensitive paths are refused (`~/.ssh`, `~/.aws`, `~/.kiro`, keychains, the app's own data), whatever their
  letter case. If such a file really must go, you put it in a folder that is not hidden yourself and give the Bot that
  path; the Bot is told never to copy files out of hidden or sensitive folders itself. The preview shows each file's full
  path, size and sha256. If the app gives up on a hand-off whose outcome it cannot know, files Multica may already hold
  stay in Multica (the app cannot delete them). Upload, binding and the agent's download ran once against a live
  Multica v0.11.0 with an EC2 runner agent (December 2026, before 0.7.0's last fixes); other runtimes have not been
  tried.
- **A queued task with no Multica task yet cannot be cancelled.** Cancelling a task leaves its Multica issue in
  `todo` (Multica's own behaviour).
- **An agent going offline is reported, not migrated.** You choose to rerun, cancel or wait.
- **The AWS guides are reference templates, run by you.** "No Multica yet?" on the Connect page and "Prepare a
  runtime" (EC2 runner, AgentCore) generate a parameter file, the commands and console links; you run every command in
  your own terminal with your own AWS profile. The templates ship in the app's `deploy/` folder and pass the offline
  checks (cfn-lint, cfn-guard, shellcheck), but have not been run end to end in an AWS account. The app itself never
  calls AWS.

## Data, disabling and uninstalling

- All state is in the app's data directory (`data/` under the installed app); nothing is sent anywhere except your
  Multica and the local Kiro Crew gateway (Bot Dashboard records, notifications, Bot wake-ups). A file download
  Multica redirects (for example to S3 or CloudFront) is fetched from that one https address, without the token.
- To stop: in the app, choose **Disconnect and delete the token**, disable the app in **/apps**, then revoke the token in
  Multica's token list.
- `kirocrew app uninstall agent-space-multica` keeps the app's data by default. Disconnect first if you want the
  token file gone.

## More

- What changed in each version: [CHANGELOG.md](CHANGELOG.md)
- Deploying on your own AWS (reference templates, in this app's `deploy/` folder): Multica control plane
  [deploy/multica-control-plane/README.md](deploy/multica-control-plane/README.md); EC2 runner
  [deploy/ec2-runner/README.en.md](deploy/ec2-runner/README.en.md); AgentCore
  [deploy/agentcore-bridge/DEPLOY.en.md](deploy/agentcore-bridge/DEPLOY.en.md). Chinese versions sit next to the EC2
  runner and AgentCore notes (`README.md`, `DEPLOY.md`).
- License: [MIT-0](LICENSE), see also [NOTICE](NOTICE)
- Third-party software this app works with but does not include: [Multica](https://github.com/multica-ai/multica)
  is under the Multica License (Apache-2.0 with additional conditions, see its `LICENSE`); the Claude Code CLI that the
  EC2 runner and AgentCore templates download (bundled in the `claude-agent-sdk` wheel from PyPI) is under
  Anthropic's own terms. Both are downloaded from their official sources at deploy time; see [NOTICE](NOTICE).
