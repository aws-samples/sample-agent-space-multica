# Agent Farm 更新说明 / Release notes

这一份写给用 Agent Farm（原名 Agent Space）的人：每一版你能看到、用到的变化。从 0.4.3 起滚动更新，新版本写在最上面。开发者看的逐条记录（为什么改、改了哪些文件、怎么测的）留在开发仓库，不随这个副本发布：0.5.0 起写在各版本的 PR 描述里，更早的版本是单独的记录文件。0.5.3 的安全处理另见本目录的 `SECURITY_NOTES.md`。

These notes are for people who use Agent Farm (formerly Agent Space): what you can see and use in each version. They start at 0.4.3 and the newest version is on top. Detailed records for developers (why something changed, which files changed, how it was tested) stay in the development repository and are not part of this copy: from 0.5.0 on they are in each version's pull request description, and older versions have separate record files. For the 0.5.3 security fixes, see also `SECURITY_NOTES.md` in this directory.

## 0.7.0

**中文**

这一版有四个主要变化：App 改名为 Agent Farm；交出任务和提意见时可以带附件；「提意见继续」不再限制轮数；任务多、轮次多时，Bot 也能看到全部任务。就地升级即可，连接、任务和定时任务都保留。

- **App 改名为 Agent Farm（原名 Agent Space）。** 商店、侧栏、页面、通知、Bot 仪表盘模板和 agent 的提示里都显示新名字，中英文界面都是 Agent Farm。只改显示的名字：App id、路由、skill 名、MCP 服务器名（`agent-space`）、数据和仓库地址都不变，可以就地升级，连接、任务和定时任务都保留。对 agent 说旧名字「Agent Space」应该也认得：两个 skill 的说明里新旧名字都写了，在真实对话里试过一次，能用。写进 Multica 的「（Agent Space）」标记暂时不改：评论里的标记，App 要靠它认出自己发过的评论；issue 里的标记只是为了和评论保持一致。所以新建的 issue 里还会看到旧名字。商店的主图和 4 张截图都换成了新名字。Bot 仪表盘模板升到第 5 版；已经复制到 Kiro Crew 或挂到 Bot 仪表盘上的旧模板不会自动换名，要重新复制、重新挂一次。
- **交出任务和「提意见继续」可以带附件（第一期）。** 每次最多 5 个文件，单个不超过 20 MiB，合计不超过 50 MiB。只收文档、图片、文本和数据文件（pdf、docx、xlsx、pptx、md、txt、csv、tsv、json、yaml、log、png、jpg、gif、webp）；html、svg、脚本、可执行文件和压缩包一律不收，扩展名和文件内容都会检查。
- **你确认之前，文件只在本机。** 选好的文件先暂存在 App 的数据目录里；你确认交出或确认发送意见时，后端才把它们以你的身份上传到 Multica，并挂到新建的 issue 或评论上。issue 正文里写着每个附件的 ID、名称、大小、sha256；评论里写着每个附件的 ID 和名称。两处都写了 agent 下载用的 `multica attachment download <附件 ID>` 命令。上传或创建失败时，本次暂存的文件退回，可以重新发送。如果 Multica 没有明确回答（连不上、5xx、答复读不懂、后端中途停了），issue 或评论可能已经建成，所以文件不会被标成已用掉：本机副本留着，之前上传的那份不再复用，下次发送时重新上传。没用上的暂存文件 24 小时后自动清理。
- **App 删不掉已上传的附件。** 要删除，请到 Multica 网页上删。
- **AgentCore 上的 agent 暂时看不到附件。** 这一期只支持本机设备和 EC2 runner 上的 agent；选的是 AgentCore agent 时，页面和工具结果都会提醒。
- **对话和 Bot 的 worker 也能带附件。** `launch_task` 和 `add_feedback` 新增 `files` 参数（本机绝对路径）。预览列出每个文件解析后的完整路径、名称、大小和 sha256，确认后才上传。符号链接、隐藏文件和目录（如 `~/.ssh`、`~/.aws`、`~/.kiro`）、系统目录和 App 自己的数据都不收，路径大小写不同也一样。这样的路径不允许附上；确实要附，请你本人把文件放到非隐藏目录，再把那个路径交给 Bot。Bot 不得自行复制隐藏目录或敏感目录里的文件。
- **任务详情页列出你发出的附件。** 随任务和随意见发出的文件分开列，写着文件名和大小，并注明上传后需到 Multica 网页删除。任务卡片新增 `attached_files`，内容相同。
- 新增写操作：`POST /api/upload-file`；创建 issue 和发评论时带上 `attachment_ids`。App 页面新增本机接口 `POST /api/files/stage`（只暂存，不访问 Multica）。令牌仍然只在后端，不会到浏览器。
- **「提意见继续」不再限制轮数。** 以前每个任务默认最多 3 轮；现在同一个任务可以一直带着意见往下改。同步栏里原来的「每个任务最多几轮意见」改成了「提意见继续」的开 / 关。以前设过 1 到 10 或没设过的都是开，设成 0 的仍然是关。其他规则不变：同一时间只能有一条意见在等，上一轮还在跑时不能发，Bot 发之前仍要你确认，同一个 issue 上跑过 20 次以后只提醒、不拦。
- **界面只写「第 N 轮」，不再写总数。** 发意见的弹窗写的是发出后开始第几轮，和之后卡片上的轮次一致（第 1 轮是交出时那一次；以前弹窗从第一条意见数起，比卡片少 1）。流转图「你的意见」节点的说明也用同一个轮次。
- **轮数多了以后的几处修正。** 同一个 issue 的内容超过 2 MiB 时不再导致整次同步失败，上限改为 16 MiB。页面同时读取每一轮的意见原文时，只向 Multica 读一次评论，不再每轮读一次。中间某一轮失败过、后面的轮次已经交付时，流转图定位到等你确认的那一步，而不是那次旧的失败。
- `add_feedback` 的预览去掉了 `rounds_used` 和 `rounds_max`，改为 `next_round`（发出后开始第几轮）；不再返回 `feedback_rounds_used`。给 Bot 的其他返回里也不再有 `rounds_max`、`feedback_rounds` 和 `max_feedback_rounds`，免得 Bot 把它们说成上限；页面接口不变。
- **Bot 的一次确认只开始一轮。** `add_feedback` 的确认调用必须带上预览返回的 `final_task_id`。没带（`final_task_id_required`）或任务已经到了下一轮（`feedback_stale`）时，什么都不发，Bot 要重新给你看预览。每轮重新预览、你再同意之后，发同样的话仍然可以。
- **任务多、轮次多时，Bot 仍能看到全部任务。** 以前几个任务的内容加起来超过 6 万字符，`list_tasks` 就整体返回 `result_too_large`，一个任务都看不到。现在放不下时，每个任务仍会列出，只是内容缩短：状态、issue 编号、要你处理的事和可做的操作都保留，缩掉了什么写在 `shortened` 里。一次最多列 50 个，还有没列出的写在 `not_listed` 里，用新参数 `offset` 继续看。翻页按位置算：翻到一半时有任务变了（比如你确认了几个），后面的页会漏掉仍在等你的任务，所以从第 2 页起每一页都有 `page_note`，提醒 Bot 从 `offset=0` 重新列。`get_task` 遇到轮次很多的任务时先给最近几轮，更早的用新参数 `history_offset` 看，一直能看到第 1 轮。放不下时先少给几轮，给出的每一轮都带完整的文件清单；只有单独一轮也放不下时，才只列一部分文件，并写明列了几个、共几个。`launch_task` 和 `list_needs_user` 也不再因此失败。页面不变。
- **`get_task` 里每一轮的结果都带上那一轮的文件。** `resumptions[]` 的每一项新增 `files`。以前第 1 轮交回了文件、第 2 轮只有文字时，会看到第 1 轮的 `succeeded_with_files` 和空的 `result.files` 放在一起，因为后者只讲当前这一轮。
- **描述为空时给一句提醒。** 在页面上交出任务，描述没填时，按钮下面会提醒你：agent 只能看到标题。只是提醒，仍然可以交出。
- **上传附件时中断，会怎么显示。** 后端在上传途中退出时，任务仍显示「不确定 issue 是否建好」（`create_outcome_unknown`）：请先到 Multica 看有没有建出来，没有再重新交出。只有交出的进程还活着、但它的记录超过 2 分钟没有更新，被另一个进程（定时补同步）判为中断时（比如电脑睡眠后醒来），才会写明 issue 没有建，可以直接重新交出（`launch_interrupted_before_issue`）。附件只是上传得慢，不会被当成中断。
- **`feedback_stale` 的提示写明下一步。** 任务已经到了下一轮时，Bot 会被告知要重新预览、再问你一次。
- 版本号改为 0.7.0：`app.json`、`ui/package.json`、MCP 服务器报告的 `serverInfo`、后端 HTTP 响应的 `Server` 头，以及 README 安装命令里的 `--ref v0.7.0`。

**English**

Four main changes: the app is now called Agent Farm; a hand-off and feedback can carry attachments; "Continue with feedback" no longer limits the rounds; and a Bot sees every task even when there are many tasks or many rounds. Update in place: your connection, tasks and scheduled job stay.

- **The app is now called Agent Farm (formerly Agent Space).** The store, the sidebar, the page, notifications, the Bot Dashboard template and the hints given to agents show the new name, in English and in Chinese. Only the displayed name changed: the app id, the route, the skill names, the MCP server name (`agent-space`), the data and the repository address stay the same, so you update in place and keep your connection, tasks and scheduled job. Agents should still understand the old name, "Agent Space": both skills name it in their descriptions, and it worked in the one real chat we tried. The "(Agent Space)" markers written into Multica are kept for now: the app needs the one in a comment to recognise the comments it posted, and the one in an issue stays only to match it. So a new issue still shows the old name. The store's hero image and all 4 screenshots show the new name. The Bot Dashboard template is now version 5; a template already copied into Kiro Crew, or already on a Bot's Dashboard, is not renamed by itself: copy and apply it again.
- **A hand-off and "Continue with feedback" can carry attachments (phase 1).** Up to 5 files, 20 MiB each and 50 MiB together. Only documents, images, text and data files are accepted (pdf, docx, xlsx, pptx, md, txt, csv, tsv, json, yaml, log, png, jpg, gif, webp); html, svg, scripts, executables and archives are refused, and both the extension and the content are checked.
- **Files stay on this computer until you confirm.** The files you pick are staged in the app's data directory; only when you confirm the hand-off or the feedback does the backend upload them to Multica as you and attach them to the new issue or comment. The issue description lists each attachment's id, name, size and sha256; the comment lists each attachment's id and name. Both give the `multica attachment download <attachment id>` command the agent uses. If the upload or the hand-off fails, the staged files are released so you can send again. When Multica gives no clear answer (unreachable, a 5xx, an answer the app cannot read, a backend that stopped mid-call), the issue or comment may exist, so the files are not marked as used: the local copy stays, the earlier upload is not reused, and the next send uploads a fresh copy. Staged files that are never used are removed after 24 hours.
- **The app cannot delete an uploaded attachment.** Delete it on the Multica web page.
- **AgentCore agents cannot see attachments yet.** This phase supports agents on a device or an EC2 runner; the page and the tool results warn you when the agent you picked runs on AgentCore.
- **Chats and a Bot's worker can attach files too.** `launch_task` and `add_feedback` take a new `files` parameter (absolute local paths). The preview lists each file's full resolved path, name, size and sha256, and nothing is uploaded until you confirm. Symlinks, hidden files and folders (such as `~/.ssh`, `~/.aws`, `~/.kiro`), system locations and the app's own data are refused, in any letter case. Such a path is not allowed; if the file really must go, you put it in a folder that is not hidden yourself and give the Bot that path. The Bot must never copy files out of hidden or sensitive folders itself.
- **A task's details list the files you sent.** Files sent with the hand-off and with your feedback are listed apart, with name and size, and a note that once uploaded they are deleted on the Multica web page. Task cards gain `attached_files` with the same list.
- New write operations: `POST /api/upload-file`, and `attachment_ids` when creating an issue or posting a comment. The app page gains a local endpoint, `POST /api/files/stage` (it only stages; it does not call Multica). The token still stays in the backend and never reaches the browser.
- **"Continue with feedback" no longer limits the rounds.** A task used to allow 3 rounds by default; now you can keep sending the same task back with feedback. The sync bar's "Feedback rounds per task" is now "Continue with feedback", on or off. A saved 1 to 10, or nothing saved, is on; a saved 0 stays off. The other rules are the same: one piece of feedback waits at a time, none can be sent while a round still runs, a Bot still needs your yes before it sends, and past 20 runs on one issue the app only warns.
- **The page says "round N", with no total.** The feedback dialog says which round sending starts, the same number the card then shows (round 1 is the hand-off itself; the dialog used to count from your first feedback, one less than the card). The flow's "Your feedback" node uses the same number.
- **Fixes for tasks with many rounds.** An issue with more than 2 MiB of content no longer fails the whole sync; the limit is now 16 MiB. When the page reads the words of every round at once, the comments are read from Multica once, not once per round. When an earlier round failed and a later one delivered, the flow goes to the step waiting for you, not to the old failure.
- The `add_feedback` preview has `next_round` (the round sending starts) instead of `rounds_used` and `rounds_max`; `feedback_rounds_used` is no longer returned. The other answers to a Bot no longer carry `rounds_max`, `feedback_rounds` or `max_feedback_rounds` either, so a Bot does not report them as a limit; the page's API is unchanged.
- **One yes to a Bot starts one round.** The confirming `add_feedback` call must pass the `final_task_id` its preview returned. Without it (`final_task_id_required`), or once the task has moved on to another round (`feedback_stale`), nothing is sent and the Bot has to show you a new preview. The same words can still be sent in every round, after a new preview and your new yes.
- **A Bot still sees every task when there are many tasks or many rounds.** Once a few tasks together passed 60,000 characters, `list_tasks` used to answer only `result_too_large` and show none of them. Now, when they do not fit, every task is still listed, but shortened: its status, issue, what needs you and the available actions stay, and `shortened` names what was left out. One call lists up to 50 tasks; `not_listed` says how many more there are, and the new `offset` parameter shows them. Pages go by position: when a task changes halfway (you confirmed a few, for example), later pages skip tasks that still wait for you, so every page after the first carries `page_note`, which tells the Bot to list again from `offset=0`. For a task with many rounds, `get_task` returns the newest rounds first, and the new `history_offset` parameter returns the older ones, back to the first. When they do not fit, it returns fewer rounds, each with its complete file list; only when a single round does not fit by itself are some of its files left out, with how many of how many. `launch_task` and `list_needs_user` no longer fail for this reason either. The page is unchanged.
- **In `get_task`, each round's outcome comes with that round's files.** Every entry of `resumptions[]` gains `files`. When round 1 handed back files and round 2 was text only, round 1's `succeeded_with_files` used to sit next to an empty `result.files`, which is about the current round only.
- **A reminder when the description is empty.** When you hand off from the page without a description, a line under the button says the agent will see only the title. It is only a reminder; you can still hand off.
- **What an interrupted upload shows.** When the backend exits while attachments are uploading, the task still says it is unclear whether the issue was created (`create_outcome_unknown`): check Multica first, and hand off again only if it wasn't. The task says that no issue was created, so you can hand off again right away (`launch_interrupted_before_issue`), only when the process handing it off is still alive but its record had no update for over 2 minutes and another process (the scheduled catch-up sync) judged it interrupted, for example after the computer slept. An upload that is only slow is not taken for an interrupted one.
- **`feedback_stale` says what to do next.** Once the task has moved on to another round, the Bot is told to preview again and ask you again.
- Version 0.7.0 in `app.json`, `ui/package.json`, the MCP server's reported `serverInfo`, the backend's HTTP `Server` header and the README install command (`--ref v0.7.0`).

## 0.6.2

**中文**

这一版只改作者和版本号，App 的行为不变。

- **`app.json` 的 `author` 改为 `www`**（以前是「Amazon Web Services」）。许可证（MIT-0）、`LICENSE` 和 `NOTICE` 里的版权行都不变；`links` 的源码和 README 链接仍指向公开仓库 `https://github.com/aws-samples/sample-agent-space-multica`。
- **随这一版首次公开 0.6.1 的说明修正。** 公开仓库的 v0.6.1 只包含删掉 `backend.routes` 和改版本号，它的 CHANGELOG 也只写了删键这一条。下面 0.6.1 一节里的其余内容（改正「哪些对话有 App 的工具」、亮点第一条的「示例代码」说明、去掉开发仓库路径、`ui/dist` 的 source map 重新构建），以及同期对 `REVIEW_GUIDE_zh.md` 的更新，是在那之后完成的，随 0.6.2 第一次出现在公开仓库里。
- 版本号改为 0.6.2：`app.json`、`ui/package.json`、MCP 服务器报告的 `serverInfo`、后端 HTTP 响应的 `Server` 头，以及 README 安装命令里的 `--ref v0.6.2`。`ui/dist` 没有嵌入版本号，没有重新构建。
- 没有新的接口、写操作或权限。

**English**

This version only changes the author and the version number; the app behaves exactly as before.

- **`author` in `app.json` is now `www`** (it was "Amazon Web Services"). The license (MIT-0) and the copyright line in `LICENSE` and `NOTICE` are unchanged; the source and README `links` still point to the public repository `https://github.com/aws-samples/sample-agent-space-multica`.
- **The 0.6.1 documentation corrections are published for the first time with this version.** The public v0.6.1 contains only the `backend.routes` removal and the version bump, and its CHANGELOG lists only the removal. The rest of the 0.6.1 section below (which chats have the app's tools, the "sample code" note in the first highlight, the development-repository paths removed, the rebuilt `ui/dist` source map), together with the `REVIEW_GUIDE_zh.md` updates made at the same time, was finished after that and first appears in the public repository with 0.6.2.
- Version 0.6.2 in `app.json`, `ui/package.json`, the MCP server's reported `serverInfo`, the backend's HTTP `Server` header and the README install command (`--ref v0.6.2`). `ui/dist` embeds no version number and was not rebuilt.
- No new endpoints, write operations or permissions.

## 0.6.1

**中文**

这一版只改清单里一个没有作用的键和说明文字，App 的行为不变。

- **`app.json` 删掉了 `backend.routes`。** 它的值是 `/apps/agent-space-multica/api`，但 Kiro Crew 并不读它：后端由 `backend.entryPoint`（`backend/server.py`）启动，网关在 `/apps/agent-space-multica/api/` 把请求转发给这个进程，不看 `backend.routes`。删掉后页面访问后端的路径、端口和签名校验都和以前一样。`permissions.api` 里的 `/apps/agent-space-multica/api` 不变（页面的 SDK 客户端靠它放行）。
- **改正「哪些对话有 App 的工具」。** 以前的说明说 Bot 自己的对话有 `agent-space` 工具，其实没有：Bot 自己的对话只挂 Kiro Crew 自己的 MCP 服务器。有这些工具的是 Kiro Crew 默认 agent 的普通对话；你在 Bot 的高级设置里给它加上 App 的 `agent-space` 服务器后，这个 Bot 派出的 worker 也有。所以 Bot 通过 worker 交出，worker 要传 Bot 的 `bot_slug`。`app.json` 的亮点和用例、README 的「Work from a chat」和「Which chats have the tools」、`agent-space-tasks` 技能都改成了这个说法；技能不再禁止从 worker 交出，并写明 worker 先把预览交回 Bot，等你同意后才确认。
- **亮点第一条写明「示例代码，仅用于演示和评估，不适用于生产环境」。** 商店卡片上的简介会被截短，简介末尾的这句说明在卡片上看不到。
- **说明和注释里去掉了 0.6.0 审核指出的开发仓库路径，以及几处同类引用。** 涉及 CHANGELOG 开头、部署指南（包括指向公开副本里没有的用户指南的那一句，改为指向源码仓库的 `deploy/`）、`BOT_INTEGRATION_0.4.0.md` 和几处代码注释；旧注释里其他历史设计文档的名字没有逐一清理；`.gitleaksignore` 的行号更新为当前文件的行号；界面源码里提到宿主另一个开对话接口的注释改了措辞（`ui/dist` 因此重新构建：`index.mjs` 逐字节不变，只有 source map 变了，包括里面嵌入的注释，以及少了一行注释后挪动的行号映射）。
- 版本号改为 0.6.1：`app.json`、`ui/package.json`、MCP 服务器报告的 `serverInfo`、后端 HTTP 响应的 `Server` 头。
- 没有新的接口、写操作或权限。

**English**

This version only drops one inert manifest key and corrects documentation; the app behaves exactly as before.

- **`backend.routes` removed from `app.json`.** Its value was `/apps/agent-space-multica/api`, but Kiro Crew does not read it: the backend is started from `backend.entryPoint` (`backend/server.py`), and the gateway forwards `/apps/agent-space-multica/api/` to that process without looking at `backend.routes`. The path, port and request signing the page uses to reach the backend are unchanged. `/apps/agent-space-multica/api` stays in `permissions.api` (the page's SDK client needs it).
- **Which chats have the app's tools, corrected.** The docs said a Bot's own chat has the `agent-space` tools. It does not: a Bot's own chat mounts only Kiro Crew's own MCP servers. Ordinary chats on Kiro Crew's default agent have them, and so does a worker a Bot dispatches once you add the app's `agent-space` server to that Bot in its advanced settings. A Bot therefore hands off through its worker, which passes the Bot's `bot_slug`. The `app.json` highlights and use cases, the README's "Work from a chat" and "Which chats have the tools", and the `agent-space-tasks` skill now say so. The skill no longer forbids hand-offs from a worker, and tells the worker to bring the preview back to its Bot and confirm only after you agree.
- **The first highlight says "Sample code for demonstration and evaluation only, not for production use".** The store card shortens the description, so the note at its end was not visible there.
- **The development-repository paths pointed out in the 0.6.0 review, and a few like them, removed from documentation and comments**: the top of this CHANGELOG, the deploy guides (including a pointer to a user guide that is not in this copy, which now points to `deploy/` in the source repository), `BOT_INTEGRATION_0.4.0.md` and a few code comments. Names of other historical design documents in older comments were not all cleaned up. `.gitleaksignore` now has the current line numbers. UI source comments that named the host's other chat-launch call were reworded (`ui/dist` was rebuilt for that: `index.mjs` is byte-identical; only the source map changed, in its embedded comments and in line mappings shifted by one removed comment line).
- Version 0.6.1 in `app.json`, `ui/package.json`, the MCP server's reported `serverInfo` and the backend's HTTP `Server` header.
- No new endpoints, write operations or permissions.

## 0.6.0

**中文**

这一版按 App 市场维护者的意见和 PCSR Guardian 的可选建议修改，为上架到 `aws-samples/sample-agent-space-multica` 做准备。

- **铃铛提醒：没配置时说「尚未配置」，只用一种语言。** 以前没填 Multica 地址时，铃铛提醒的是「重新连接」，而且中英文各写一遍。现在没配置时说「尚未配置：打开 Agent Space，填写 Multica 地址并登录」；语言跟你上次打开 Agent Space 页面时界面的语言走，从没打开过页面时用英文。
- **批准之前不再反复请求成员列表。** App 读取 Kiro Crew 的 Bot 列表要用 `GET /api/members`，这个权限在你批准之前会被拒绝。以前被拒后每 5 分钟还会再试一次；现在被拒一次就停下，等你打开 Agent Space 页面时才再试（页面开着时最多每 5 分钟一次）。
- **App 权限收窄。**
  - 去掉了 `permissions.chatLaunch`。它只管 `createChat`，App 从来没调用过；App 打开对话用的是 `openChat`，不需要授权。
  - `permissions.api` 里访问 App 自己后台的两条合并成一条 `/apps/agent-space-multica/api`（它是前缀，本来就覆盖子路径）。这一条不能删：网关这边 App 令牌本身就能访问自己的路径，但 App 页面里的 SDK 客户端发请求之前只按 `permissions.api` 检查，不声明的话页面的请求都会被拒。
  - `/api/members` 这一条保留前缀写法（包括 `/api/members/<id>/wake`，用于叫醒 Bot）。要收窄成只允许列表和叫醒，得用「段内 `*`」（`/api/members/*/wake`），这需要 App Kit seam level 23（Kiro Crew 0.15）才支持；0.14.x 会把 `*` 当成普通字符，叫醒请求就会被拒绝。等 Kiro Crew 0.15 正式发布后再收窄。
- **说明写得更清楚了。**
  - 谁来同意：App 的写操作要经过 Kiro Crew 的工具审批，再加上 agent 自己设置的 `user_confirmed` 标记；这个标记不是你本人的确认，所以请保持逐次审批开着。`app.json` 的亮点、README 和 `agent-space-tasks` 技能的说法已经统一。
  - 哪些对话有这些工具：Bot 的对话，以及默认 agent 上的对话。
  - README 新增「Setup recipes」一节，说明 `setup-recipes/` 是什么、怎么用；网络一栏补充了 App 对本机 Kiro Crew 网关的调用。
  - README 的安装命令改为真实地址：`kirocrew app install https://github.com/aws-samples/sample-agent-space-multica --ref v0.6.0`；`app.json` 的链接指向这个仓库。
  - `app.json` 的简介加了「示例代码，仅用于演示和评估」的说明。
- **源文件都加了 SPDX 头。** `backend/`、`ui/`、`deploy/ec2-runner/` 下的 `.py`、`.ts`、`.tsx`、`.mjs`、`.sh`、`.css` 文件开头加上 Amazon 版权行和 `SPDX-License-Identifier: MIT-0`；构建出来的 `ui/dist/index.mjs` 也带这个头。JSON 文件不能写注释，没有加。
- **部署文档（PCSR Guardian 可选建议）：**
  - AgentCore 部署指南新增「改用 HTTPS 443（推荐）」一节，一步一步写怎么切换。**默认值没有改**，`MulticaApiPort` 还是 80：内网 ALB 是你自己的，不是模板建的，模板里没有可以复用的证书参数或 HTTPS 监听器；在它上面开 HTTPS 需要只有你能签发的私有证书，主机还得信任这张证书的 CA。直接把默认值改成 443，现有部署就连不上了。
  - 部署指南和 EC2 runner 的说明在免责声明旁边加了 AWS 责任共担模型的链接，并说明会产生 AWS 费用、用完请删除。
  - 「把这台电脑接成运行时」这个环境的说明开头加了「开始之前」：请用你自己能管理的 workspace，`shared_with` 保持为空。
  - 文档和测试头部里指向开发仓库的路径和内部工作项编号删掉或改写了；`CHANGES_0.4.5.md` 只留在开发仓库，不再随公开副本发布。
- **没有加 `agentReadOnlyDirs`。** 它只能指定目录，并且会让沙箱里的所有进程（包括 App 的 MCP 服务器）都只能读这些目录；App 的 `connection.json` 和 MCP 服务器要写的 `bridge.sqlite3` 在同一个数据目录里，加了以后 MCP 服务器就写不了数据库。要加得先把文件挪开并做迁移，留到以后。
- 没有新的接口或写操作。

**English**

This version follows the App market maintainer's review and the PCSR Guardian's optional suggestions, in preparation for listing from `aws-samples/sample-agent-space-multica`.

- **The bell says "Not set up yet", in one language.** Before, with no Multica address filled in, the bell said "reconnect", in both Chinese and English. Now it says "Not set up yet: open Agent Space, enter your Multica address and sign in", in the language the Agent Space page last used; English until the page has been opened once.
- **No repeated member-list calls before approval.** The app reads Kiro Crew's Bot list with `GET /api/members`, which is refused until you approve the permission. Before, a refused call was retried every 5 minutes; now the app stops after one refusal and tries again only when you open the Agent Space page (at most once every 5 minutes while it is open).
- **Narrower app permissions.**
  - `permissions.chatLaunch` is gone. It only covers `createChat`, which the app never called; the app opens chats with `openChat`, which needs no grant.
  - The two `permissions.api` entries for the app's own backend are now one, `/apps/agent-space-multica/api` (a prefix, so it already covers the paths below it). It cannot go: the gateway lets the app's token reach its own paths anyway, but the App SDK client in the page checks each path against `permissions.api` before sending, so without it every page request would be refused.
  - The `/api/members` entry stays a prefix (it includes `/api/members/<id>/wake`, used to wake a Bot). Narrowing it to just the list and wake needs an in-segment `*` (`/api/members/*/wake`), which needs App Kit seam level 23 (Kiro Crew 0.15); 0.14.x treats the `*` as a literal character, so wake requests would be refused. It will be narrowed once Kiro Crew 0.15 is released.
- **Clearer descriptions.**
  - Who says yes: the app's writes go through Kiro Crew's tool approval plus a `user_confirmed` flag the agent sets itself; that flag is not your own confirmation, so keep per-call approval on. The `app.json` highlights, the README and the `agent-space-tasks` skill now say the same thing.
  - Which chats have the tools: a Bot's chats, and chats on the default agent.
  - The README has a new "Setup recipes" section on what `setup-recipes/` is and how it is used; the network row now mentions the app's calls to the local Kiro Crew gateway.
  - The README install command now uses the real address: `kirocrew app install https://github.com/aws-samples/sample-agent-space-multica --ref v0.6.0`; the `app.json` links point to that repository.
  - The `app.json` description now says this is sample code for demonstration and evaluation.
- **SPDX headers on the source files.** The `.py`, `.ts`, `.tsx`, `.mjs`, `.sh` and `.css` files under `backend/`, `ui/` and `deploy/ec2-runner/` now start with the Amazon copyright line and `SPDX-License-Identifier: MIT-0`, and so does the built `ui/dist/index.mjs`. JSON files cannot carry comments and have none.
- **Deployment docs (PCSR Guardian optional suggestions):**
  - The AgentCore deployment guide has a new section, "Switching this path to HTTPS on 443 (recommended)", with the steps. **The default is unchanged**: `MulticaApiPort` stays 80. The internal ALB is yours, not the templates', and they have no certificate parameter or HTTPS listener to reuse; HTTPS on it needs a private certificate only you can issue, and the host must trust its CA. Making 443 the default would leave existing deployments unable to connect.
  - The deployment guides and the EC2 runner notes link the AWS Shared Responsibility Model next to the disclaimer, and say the stacks cost money and should be deleted when you are done.
  - The notes of the "This computer as a runtime" recipe open with "Before you start": use a workspace you control and keep `shared_with` empty.
  - Development-repository paths and internal work-item IDs are removed or rewritten in docs and test headers; `CHANGES_0.4.5.md` stays in the development repository and is no longer in the public copy.
- **No `agentReadOnlyDirs`.** It takes directories only and makes them read-only for every sandboxed process, the app's MCP server included. The app's `connection.json` sits in the same data directory as the `bridge.sqlite3` the MCP server writes, so adding it would stop the MCP server from writing its database. It needs the file moved and a migration first; left for later.
- No new endpoint or write.

## 0.5.6

**中文**

- **许可证改为 MIT-0，版权归 Amazon。** `LICENSE`、`NOTICE`、`app.json`、`ui/package.json` 都改了，`deploy/agentcore-bridge/` 自己的 `LICENSE`、`NOTICE` 也一样；`deploy/` 下原本带 SPDX 头的 27 个文件（`.py`、`.sh`、`.yaml`、`.service`），头部改成 Amazon 版权行加 `SPDX-License-Identifier: MIT-0`，其他源文件原来就没有 SPDX 头，这次也没加。`app.json` 的 `author` 改为「Amazon Web Services」；CloudFormation 模板的 `Description`、systemd unit 的 `Description=` 和 bridge 的 `NOTICE` 标题里的「Agent Space X」改为「Agent Space for Multica」。`NOTICE` 里写明了 App 用到、但不包含的第三方软件：Multica（Multica License，即 Apache-2.0 加附加条件）和 Claude Code CLI（Anthropic 自己的条款），都在部署时从官方来源下载。
- **明确这是示例代码**：README、三份部署指南、`agent-space-setup` 的说明、`setup-recipes/` 下的说明和部署向导第一步「会建出什么」，开头都加了一句「仅用于演示和评估，不适用于生产环境」。向导里「上线」这一段改叫「打开」，「上线前检查清单」改叫「使用前检查清单」；确认账号那一步不再写「除非你本来就要部署到生产」。表示「在线」的几处「上线」改成「在线」。
- **部署文档的几处小修正**：cfn-lint 固定为 1.61.0、shellcheck-py 固定为 0.11.0.1；删掉了指向开发仓库的 `pilot/…` 路径和 README 里的 `<docs-url>` 占位。
- **补了几处安全说明**：经内部 ALB 的 80 端口是明文 HTTP，PAT 不加密，建议改用 HTTPS 443；EC2 runner 上的 Claude Code 能读到 owner PAT；AgentCore 里的 agent 以 `bypassPermissions` 模式运行、能访问外网；请保持 Kiro Crew 对 App MCP 工具的逐次审批（见 `SECURITY_NOTES.md` 1.2）。
- `runtime/main.py` 只改了许可证头，`runtime-zip-manifest.json` 已按重新构建的 runtime.zip 更新；部署 AgentCore 时 `provision.sh a` 会自己重新构建并核对，不用另外操作。
- 顶栏标语改为「把活儿派出去，结果自己跑回来」。
- 没有功能改动，没有新的接口或写操作。

**English**

- **The license is now MIT-0, copyright Amazon.** `LICENSE`, `NOTICE`, `app.json` and `ui/package.json` changed, and so did the `LICENSE` and `NOTICE` of `deploy/agentcore-bridge/`. The 27 files under `deploy/` that carried an SPDX header (`.py`, `.sh`, `.yaml`, `.service`) now start with the Amazon copyright line and `SPDX-License-Identifier: MIT-0`; other source files never had an SPDX header and still don't. `author` in `app.json` is now "Amazon Web Services", and "Agent Space X" in the CloudFormation template descriptions, the systemd units' `Description=` and the bridge `NOTICE` title is now "Agent Space for Multica". `NOTICE` names the third-party software the app works with but does not include: Multica (the Multica License, Apache-2.0 with additional conditions) and the Claude Code CLI (Anthropic's own terms), both downloaded from their official sources at deploy time.
- **Marked as sample code**: the README, the three deployment guides, the `agent-space-setup` notes, the `setup-recipes/` notes and the deploy wizard's first step ("What gets created") now open with "Sample code for demonstration and evaluation only, not for production use". The wizard's "Go live" stage is now "Open it", and "Before you go live" is now "Before you use it"; the account check no longer says "unless that is the plan". In Chinese, 「上线」 meaning "online" now reads 「在线」.
- **Small fixes in the deployment docs**: cfn-lint pinned to 1.61.0 and shellcheck-py to 0.11.0.1; development-repository `pilot/…` paths and the README's `<docs-url>` placeholder removed.
- **More security notes**: an internal ALB on port 80 is plain HTTP, so the PAT is not encrypted; HTTPS on 443 is recommended. Claude Code on the EC2 runner can read the owner PAT. Agents on AgentCore run in `bypassPermissions` mode and can reach the internet. Keep Kiro Crew's per-call approval on for the app's MCP tools (see `SECURITY_NOTES.md` 1.2).
- `runtime/main.py` changed only in its license header; `runtime-zip-manifest.json` is updated from a rebuilt runtime.zip. When you deploy AgentCore, `provision.sh a` rebuilds and checks it itself; nothing else to do.
- The header tagline now reads "Send the work out, the result comes back on its own".
- No feature changes, no new endpoint or write.

## 0.5.5

**中文**

- **「让 AI 帮我搭其他环境」：更多环境可以交给 AI 帮你搭，而且以后加一种环境不用更新界面。**
  - 连接页「还没有 Multica？」卡片里，以及「准备运行时」抽屉的第一步（选运行时类型那一屏），都多了一个按钮「让 AI 帮我搭其他环境」。已经连上 Multica 的人，在「准备运行时」里也能找到它。
  - 点了会新开一个 Kiro Crew 对话，把请求填好，**不会自动发送**；也可以「交给我的 Bot…」，在 Bot 自己的对话里打开。宿主打不开对话时，显示这段话让你复制。
  - AI agent 会读 App 自带的环境清单（App 目录里的 `setup-recipes/`），把有哪些环境列给你挑。从「准备运行时」进来时，预填的请求会请 AI 把能准备运行时的环境排在前面；这只是一句请求，App 不保证顺序。在「准备运行时」里，它和上面直接选一种类型不同：不是走固定的向导，而是 AI 问清你的情况，一步写一个脚本，你运行后把输出贴回给它。选定以后，它先问你的情况，再写脚本，脚本由你自己运行。
- **第一批两种环境，都是试点，还没有从头实测过：**
  - **在这台电脑上装 Multica（官方安装，v0.11.0）**：AI 不帮你下载或安装，只告诉你看 Multica 官方的安装文档、固定 v0.11.0；装好以后，它写只读的检查脚本（服务是否在运行、`/health` 和 `/readyz`、镜像版本，以及从日志里读验证码，你自己看，不贴给它），最后告诉你连接页填什么。
  - **把这台电脑接成运行时**：用你自己装好的 v0.11.0 Multica CLI，在浏览器里登录你的 Multica，再用 `device-<短名>` 这个名字启动 daemon。会改东西的两步（登录并启动、按名字重启）都要你输入 `yes` 才执行。只管这台电脑，同事的电脑不在其中。
- 规则和原来的「让 AI 帮我搭」一样：AI 不调用 AWS 或 Multica，不经手任何凭证，会写东西的脚本都要你输入 `yes`。原来的四个「让 AI 帮我搭」按钮（Multica 内网、公网、EC2 runner、AgentCore）没有变化。
- 没有新的接口，也没有新的写操作。

**English**

- **"Let AI set up another environment": more environments an AI can help you set up, and adding one later needs no app update.**
  - The Connect page's "No Multica yet?" card and the first step of the "Prepare a runtime" drawer (where you pick the kind of runtime) both get a "Let AI set up another environment" button. If you are already connected to Multica, you find it under "Prepare a runtime" too.
  - It opens a new Kiro Crew chat with the request filled in and **not sent**. You can also choose "Hand it to my Bot…" to open it in that Bot's own chat. When the host can't open a chat, the request is shown for you to copy.
  - The AI agent reads the list of environments that ships with the app (`setup-recipes/` in the app folder) and lets you pick one. From "Prepare a runtime", the prefilled request asks the AI to put the environments that set up a runtime first; it is a request, and the app does not guarantee the order. There it differs from picking a type above: instead of a fixed wizard, the AI asks about your situation and writes one script per step, which you run and paste back. Then it asks about your situation and writes the scripts, which you run yourself.
- **The first two environments, both pilots, not yet run end to end:**
  - **Multica on this computer (official install, v0.11.0)**: the AI does not download or install anything. It points you to Multica's official install documentation and tells you to pin v0.11.0. Once Multica is installed, it writes read-only checks (whether the services run, `/health` and `/readyz`, the image version, and the sign-in code from the log, which you read yourself and don't paste back), then tells you what to enter on the Connect page.
  - **This computer as a runtime**: with the v0.11.0 Multica CLI you installed yourself, you sign in to your Multica in the browser, and the daemon starts under the name `device-<name>`. The two steps that change something (sign in and start, restart under the name) run only after you type `yes`. Only this computer; a teammate's computer is not covered.
- The rules are those of the original "Let AI set it up": the AI never calls AWS or Multica, never handles a credential, and every script that writes something waits for your `yes`. The original four "Let AI set it up" buttons (Multica private, public, EC2 runner, AgentCore) are unchanged.
- No new endpoint, no new write.

## 0.5.4

**中文**

- **详情最上面的状态卡和「流程」里的那一步，也能看到你的意见**（用户 11-30 定）。
  - 由意见发起的一轮，状态卡（「第 N 轮 · 待你确认」或「第 N 轮 · 按你的意见继续中」）里多一行「按你的意见：“……”」，是这条意见的开头，大约 40 个字；点开这一行显示全文。
  - 「流程」里这一步的格子太小，放不下原文，只加一个「含意见」小标记，鼠标停在上面显示开头。
  - 和流转图的「第 N 轮」框、「你的意见」节点用同一次读取、同一份页面内存，不会多发请求；按纯文本显示，原文不存到本机。读不到时写「在 Multica 的 issue 里查看」。没有意见的任务不显示这一行，也不发请求。
- **读不到的意见，恢复后会自己再读出来**（实测 LIVE-52）。
  - 以前只要有一次读不到（比如 Multica 连不上、评论一时没找到），这一页在刷新前都一直显示「在 Multica 的 issue 里查看」。
  - 现在只记住读到的原文。读不到的不记住：过一会儿（30 秒起，每次失败翻倍，最多 10 分钟）、等下一次同步成功后再读一次；「连不上 Multica」恢复后马上再读，不用刷新页面。同一轮同一时间只发一个请求，不会连续重试。
  - Multica 返回的评论列表格式不对时，App 当作「这次没读到」（稍后再读），不再当成「评论被删了」；同步时也不会因此把任务判成没有结果。
  - 意见读不到时，App 后台日志（`backend.log`）记一行原因，比如 `comment_not_found`、`multica_rest_unreachable`，方便排查；不记你写的原文。
- **连不上 Multica 时，说清楚是什么情况**（实测 LIVE-52：App 连的是本机端口转发，转发断了）。
  - Multica 地址是 `127.0.0.1` 或 `localhost` 时，「等你处理」里「连不上 Multica」那一条改成：检查端口转发（比如 SSM 会话）是否还在运行；恢复后下一次同步会自动接上。别的地址照旧提示「检查地址是否可达」。
  - 连不上时，流转图上方多一行「Multica 连不上，运行记录暂时不显示」。这时 App 不显示可能已经过时的运行记录，以前这些节点会直接消失，看起来像数据丢了。
  - 同步失败时，App 本地记下错误码、连不上的具体类型（比如连接被拒、DNS、超时）和这一轮失败从什么时候开始，方便事后排查；只记类型和时间，不记 Multica 返回的任何内容。
- **任务详情可以全屏**（用户 11-30 建议）。
  - 详情右上角关闭按钮旁边多一个「全屏 / 退出全屏」按钮。全屏时详情铺满整个 App 页面，宽的流转图一眼看得全；只在页面里展开，不用浏览器的全屏功能。
  - 全屏时按 Esc 先退出全屏，再按一次才关闭详情。切换时流转图的滚动位置和选中的节点都不变。
  - 全屏只在这一页记着，关掉详情后下次打开还是半屏，不存到浏览器里。
- 没有新的接口，也没有新的写操作。尚未在真实 Multica 上实测。

**English**

- **The status card at the top of the details and the step in "Flow" show your feedback too** (user ruling 11-30).
  - For a round your feedback started, the status card ("Round N · needs your OK" or "Round N · continuing from your feedback") gets a line "From your feedback: “…”" with the opening of that feedback, about 40 characters; open the line for the whole text.
  - The step's cell in "Flow" is too small for the words, so it only gets a small "Has feedback" mark; its tooltip shows the opening.
  - They share the lane chart's one read and its page memory with the "Round N" box and the "Your feedback" node, so no extra request; shown as plain text, never stored on this computer. When it can't be read they say "see the Multica issue". A task with no feedback shows no line and requests nothing.
- **Feedback that could not be read is read again once it can be** (found on LIVE-52).
  - Before, one failed read (Multica unreachable, or the comment not found that moment) left "see the Multica issue" on the page until a reload.
  - Now only words actually read are kept. A failed read is not: it waits (30 seconds at first, doubling after each failure, at most 10 minutes) and reads again after the next successful sync; when "Can’t reach Multica" clears it reads again at once, with no reload. One request per round at a time, never a tight loop.
  - When Multica answers the comment list in the wrong shape, the app treats it as "not read this time" (read again later), not as "the comment was deleted"; a sync no longer judges a task as having no result because of it.
  - When feedback can't be read, the app's backend log (`backend.log`) gets one line with the reason, such as `comment_not_found` or `multica_rest_unreachable`, for diagnosis; never your words.
- **When Multica can't be reached, the page says what is going on** (found on LIVE-52: the app reached Multica through a port forward on this computer, and the forward had stopped).
  - When the Multica address is `127.0.0.1` or `localhost`, the "Can’t reach Multica" item under "Waiting for you" now says to check that the port forward (for example the SSM session) is still running, and that the next sync picks up again by itself. Other addresses keep "check that the address is reachable".
  - While Multica can't be reached, the lane chart shows a line above it: "Can’t reach Multica: runs are not shown for now." The app never shows runs that may be stale; before, those nodes just vanished, which looked like lost data.
  - A failed sync now records, on this computer, its error code, the kind of failure (connection refused, DNS, timeout, …) and when this run of failures began, for diagnosis later; only the kind and times, never anything Multica answered.
- **The task details can go full screen** (user suggestion 11-30).
  - Beside the Close button at the top right of the details is a "Full screen / Exit full screen" button. In full screen the details fill the whole app page, so a wide lane chart fits; it expands inside the page, never through the browser's full-screen feature.
  - In full screen, Esc first leaves full screen and only the next Esc closes the details. Switching keeps the lane chart's scroll position and its selected node.
  - Full screen is remembered on this page only: once you close the details they open in the half view again; nothing is stored in the browser.
- No new endpoint, no new write. Not yet tested against a real Multica.

## 0.5.3

**中文**

- **这一版处理静态扫描的提示，为开源做准备，界面和使用方式没有变化。**
  - 几处低风险的加固：
    - 后台检查任务列名时改用显式判断（以前用 `assert`，`python -O` 运行时会被去掉）；
    - 往 Bot 仪表盘推送记录时只打开 http(s) 地址；
    - 构建 AgentCore 运行时包时，只从 PyPI 的文件服务器下载；
    - 一个测试里原样的控制字符改成了转义写法；
    - 截图脚本给变量加了引号。
  - 判定为误报或者有意这样设计的地方，都加了带英文理由的忽略标记。代码里用 `# nosec`、`# nosemgrep`，CloudFormation 模板里加在资源的 `Metadata` 下。模板的资源和参数都没有变，所以已有的栈更新时，资源不会被更新或替换。
  - 新增英文的 `SECURITY_NOTES.md`，逐条写明哪些地方不改、为什么不改：AgentCore 运行时的 `main.py` 哈希是固定的，所以这个文件一字未改；KMS 用 AWS 托管密钥；访问日志和流日志默认不开；IAM 角色名是固定的；对外出站只开 443。只有配置了邮件服务器（`SmtpHost`）时，控制面才另外对外开放 SMTP 端口，这条默认关闭。
  - 新增 `.gitleaksignore`，记下扫描命中、但经核对不是密钥的地方：两处是占位用的安全组 ID。

**English**

- **This release handles static-scan findings ahead of open-sourcing. Nothing changes in the UI or in how you use the app.**
  - A few low-risk hardening fixes:
    - the backend checks task column names with an explicit check (it used `assert`, which `python -O` drops);
    - pushing records to a Bot's dashboard only opens http(s) URLs;
    - building the AgentCore runtime package downloads only from PyPI's file host;
    - a raw control character in a test is now an escape;
    - the screenshot script quotes its variables.
  - Findings judged false positives or deliberate design now carry an ignore marker with an English reason: `# nosec` and `# nosemgrep` in code, and the resource's `Metadata` in the CloudFormation templates. No template resource or parameter changed, so updating an existing stack updates or replaces nothing.
  - The new `SECURITY_NOTES.md` explains each item left unchanged and why. The AgentCore runtime's `main.py` hash is pinned, so that file is untouched. KMS uses AWS managed keys. Access logs and flow logs are off by default. IAM role names are fixed. Egress to the internet is 443 only, except that the control plane also opens the SMTP port when a mail server (`SmtpHost`) is configured; that rule is off by default.
  - The new `.gitleaksignore` lists the places the scan matched that were checked and are not secrets: two placeholder security group ids.

## 0.5.2

**中文**

- **流转图里，由意见发起的「第 N 轮」框也显示这一轮对应的意见**（用户 11-30 定）。
  - 框里状态那一行下面多了一行，是你这条意见的开头，大约 40 个字，超出的部分用「...」截断。点开这一轮的框，详情里会显示完整的原文。「你的意见」节点和以前一样。
  - 用的是 0.5.1 读「你的意见」的同一个只读接口和同样的限制：只读本 App 自己发出的意见；只显示你写的部分，按纯文本显示；原文不存到本机。
  - 流转图一出现，每个由意见发起的轮次读一次。结果只留在这一页的内存里，不写进浏览器存储；同一轮的框、详情和「你的意见」节点共用这一次读取，刷新页面后会重新读。
  - 读取中显示「正在读取意见…」；读不到时（Multica 连不上，或者评论被删了）框里写「意见：在 Multica 的 issue 里查看」，点开详情会给出 issue 链接。这一行固定一行高，读取中、读不到或者意见很长，框的大小都不会变。
  - 没有新的接口，也没有新的写操作。尚未在真实 Multica 上实测。

**English**

- **In the lane chart, a "Round N" box that your feedback started now shows that feedback too** (user ruling 11-30).
  - Under the box's status line there is one more line: the opening of your feedback, about 40 characters, cut with "...". Open the round's box and its details show the whole text. The "Your feedback" node is unchanged.
  - It uses the same read-only endpoint and the same limits as 0.5.1's "Your feedback" node: only feedback this app sent; only your own words, shown as plain text; never stored on this computer.
  - Each round your feedback started is read once when the lane chart appears. The result stays in this page's memory only, never in browser storage; the box, its details and the "Your feedback" node share that one read, and a page reload reads again.
  - While reading it says "Reading your feedback…"; when it can't be read (Multica unreachable, or the comment was deleted) the box says "Feedback: see the Multica issue", and the details link to the issue. The line is always one line tall, so reading, failing or a long text never changes the box's size.
  - No new endpoint and no new write. Not yet tested against a real Multica.

## 0.5.1

**中文**

- **别的 agent 还在处理这个 issue 时，不能重跑**（用户 11-30 定）。
  - 现象：负责 agent 交了第 1 版，另一个 agent（比如 reviewer）还在审，这时仍然可以重跑。重跑会开新一轮，把第 1 版替掉，reviewer 审的却还是旧版。
  - 现在：只要这个 issue 上另一个 agent 的执行还在排队或在跑，重跑按钮就置灰，旁边写明原因：先等协作结束，或者交一个新任务。这比「协作中不能取消」更严：取消只在负责 agent 已经交付、另一个 agent 还在跑时才拒绝；重跑只要另一个 agent 还在排队或在跑就拒绝，不管负责 agent 那一轮是什么状态。
  - App 后台和给 Bot 的 `rerun_task` 也一样拒绝，原因码是 `rerun_while_collaborating`，什么都不会做。后台在重跑那一刻会再向 Multica 读一次这个 issue 的执行记录来判断，所以卡片没来得及刷新时也拦得住。
  - 协作中（负责 agent 已交付、另一个 agent 在跑）的卡片现在会显示一个置灰的「重跑」，说明为什么现在不能重跑；以前那里一个按钮都没有。
- **流转图里「你的意见」那一格会显示你写的原文**（实测 LIVE-52 看不到）。
  - 点开这一格时，App 按这条评论的 id 现场从 Multica 读出正文，只显示你写的那部分（去掉 App 自己加的 @ 和交付提醒），当作纯文本显示。
  - 原文照样不落到本机：不写进本地数据库、文件或日志，只留在这个页面上。
  - Multica 连不上，或者这条评论已经在 Multica 里删掉时，显示「在 Multica 的 issue 评论里查看」，并附上 issue 链接。
- **提意见之后，流程接着走，不会因为 agent 写错执行 id 就判失败**（实测 LIVE-50）。
  - 现象：按你的意见跑的那一轮已经完成，但 agent 续接了上一轮的会话，结论行里沿用了上一轮的执行 id，App 就把任务判成了「失败 · 结论属于另一次执行」。
  - 现在：这一轮由你的意见叫起（对它的重跑也算）、已经完成，它最新的那一条结论行写的正好是你这条意见所继续的那一轮的 id，并且这行出现在你的意见评论之后（按时间比较）时，卡片显示「第 N 轮 · 待你确认」。
    - 说明里会写「结论行写的是上一轮的执行 id」；
    - 这一轮的文件不会自动核对和下载，请到 Multica 里看；
    - 被意见取代的那一轮仍然不能确认。
  - 只有真正的失败才判失败：这一轮在 Multica 里失败或被取消，或者它最新的结论行坏了（不会退回去用更早的），或者写的 id 既不是这一轮自己的，也不是你这条意见所继续的那一轮的。这时还有轮数的话，「提意见继续」排在最前面。
- **意见评论末尾多了一行 App 写的交付提醒**：这是新的一次执行，结论行的 `attempt_id` 用这一轮的 `$MULTICA_TASK_ID`，不要沿用上一轮的（会写出上一轮的 id），并附上结论行的格式。这行不 @ 任何人，也不算进你那 4000 字。
- **卡片和流转图会写明是第几轮**：按你的意见跑的那一轮在跑时显示「第 N 轮 · 按你的意见继续中」，交付后显示「第 N 轮 · 待你确认」。第 1 轮是交出时那一次。
- 尚未在真实 Multica 上实测。

**English**

- **No rerun while another agent is still working on the issue** (the user's 11-30 ruling).
  - What happened: the assigned agent delivered version 1 and another agent (a reviewer, say) was still reviewing it, yet a rerun was still possible. A rerun starts a new round and replaces version 1 while the reviewer is still on the old one.
  - Now: while another agent's run on the issue is queued or running, the Rerun button is greyed out, with the reason beside it: wait until the collaboration finishes, or hand off a new task. This is stricter than "no cancel while collaborating": cancel is refused only when the assigned agent has delivered and another agent still runs; rerun is refused whenever another agent's run is queued or running, whatever state the assigned agent's round is in.
  - The app's backend and the Bots' `rerun_task` refuse it the same way, with reason code `rerun_while_collaborating`, and nothing is done. At the moment of a rerun the backend reads the issue's runs from Multica again, so it holds even before the card refreshes.
  - A collaborating card (the assigned agent delivered, another agent runs) now shows a greyed Rerun that says why; before, it had no button at all.
- **The lane chart's "Your feedback" node shows what you wrote** (live test LIVE-52 couldn't see it).
  - When you open the node, the app reads that comment from Multica by its id, right then, and shows only your own words (without the app's @ and delivery reminder), as plain text.
  - The words are still never stored on this computer: not in the local database, a file or a log; they stay on the page only.
  - When Multica can't be reached, or the comment was deleted in Multica, it says "See it in the Multica issue comments." with a link to the issue.
- **After feedback the flow carries on: an agent writing the wrong run id no longer fails the task** (live test LIVE-50).
  - What happened: the round your feedback started had finished, but the agent resumed the previous round's session and copied that round's id into its result line, so the app showed "Failed · the result belongs to a different run".
  - Now: when the round your feedback started (or a rerun of it) has completed, its newest result line names exactly the round your feedback continued from, and that line comes after your feedback comment (compared as times), the card shows "Round N · needs your OK".
    - It says the result line names the previous run;
    - that round's files are not checked or downloaded: look at them in Multica;
    - the round your feedback replaced still can't be confirmed.
  - Only a real failure fails the task: the round failed or was cancelled in Multica, its newest result line is broken (an older one is never used instead), or the id it names is neither this round's own nor the round your feedback continued from. Then, with rounds left, "Continue with feedback" comes first.
- **The feedback comment ends with one line the app adds, a delivery reminder**: this is a new run, so the result line's `attempt_id` is this run's `$MULTICA_TASK_ID`, not the previous run's (whose id it names), followed by the line's format. The line mentions no one and doesn't count toward your 4,000 characters.
- **Cards and the lane chart say which round it is**: "Round N · continuing from your feedback" while that round runs, "Round N · needs your OK" once it delivers. Round 1 is the hand-off itself.
- Not yet tested against a real Multica.

## 0.5.0

**中文**

- **提意见继续。** 结果等你确认或者任务失败时，卡片上多了「提意见继续」。写下要改什么，App 会以你的身份在这个 issue 上发一条评论，让同一个负责 agent 在上一轮的基础上接着改。
  - 只发一条顶层评论，开头由 App 自己 @ 这一步的负责 agent。你写的话里不能再 @ 人，也不能有 mention 链接。发出前要你确认，发出后撤不回。
  - 每个任务默认最多 3 轮，可以在设置里改成 0 到 10（0 表示关闭）。同一时间只能有一条意见在等；上一轮还在跑时不能再发。
  - 只接回最后一轮。被意见取代的那几轮不会再让你确认，详情里会标「已被你的意见取代」。
  - Bot 也能用：新增工具 `add_feedback`，App 给 Bot 的 MCP 工具从 9 个变成 10 个。Bot 调用时没带你的确认，就只返回预览，不会发出。
  - App 原来从不在 Multica 上发评论（红线 S8），现在只为这一条意见评论开了口子。issue 的状态仍然不写。
  - 已知限制：下一轮迟迟没有开始时，卡片会一直停在「运行中」，App 不会自己超时，只能点「不再处理」。后台恰好在评论已经发出、本地还没记下时停掉的话，重启后同一轮可能还能再发一次意见。
  - 尚未在真实 Multica 上实测。
  - 代码注释里的「0.4.10」指的就是这一项：开发期间用过这个版本号，没有单独发布。
- **AgentCore launcher 0.1.5：被评论叫起时，会照着意见改上一轮的结果。** AgentCore 的会话接不上上一轮，以前被评论叫起的那一轮可能把整个任务重做一遍。现在 launcher 会把那条评论和这个 agent 上一轮的交付摘要交给它，让它在上一轮的结果上照着改。
  - **要把 bridge 重建成新版才生效。** 重建后新主机上的 daemon 是新的，Multica 里会出现一个新的运行时，原来绑在旧运行时上的 agent 要重新绑定到新的运行时上（见 `deploy/agentcore-bridge/DEPLOY.md`「只回滚 bridge」）。
  - 还没重建时，负责 agent 在 AgentCore 上，提意见继续可能会重做整个任务；提意见的对话框里会提醒这一点。
  - 尚未在真实 AgentCore 上实测。
- **让 AI 帮我搭。** 新增 `agent-space-setup` skill：在对话里由 agent 帮你在自己的 AWS 账号里搭 Multica 控制面或运行时（云上 runner、AgentCore）。
  - 「还没有 Multica？」卡片和「准备运行时」里，向导旁边多了「让 AI 帮我搭」。点了会新开一个对话（也可以交给你的某个 Bot），把请求预填进输入框，由你自己按发送。宿主打不开对话时，改为显示这段话和复制按钮。
  - agent 只问问题、写参数文件和脚本。脚本由你自己在终端里跑，再把输出贴回去。agent 不调用 AWS 或 Multica，不经手 PAT、验证码和密钥，也不替你回答 `yes`。
  - 尚未在真实宿主上实测：普通对话能不能读到这个 skill，打开对话时消息是不是只预填、不发送。
- **文档：控制面的安装改为指向 Multica 官方的方式**（用户指南 §3.2、§3.3、§3.5）。
  - 不用 AWS 时，最短的路径改为 Multica 官方的一键安装脚本。镜像通过 `MULTICA_IMAGE_TAG` 固定在 v0.11.0；CLI 官方脚本固定不了，它总是装最新版，要用 v0.11.0 的 CLI，得在脚本之后从 v0.11.0 发布页单独下载、核对校验和（用户指南 §3.2）。这些都尚未实测。
  - 用官方脚本在本机装的，连 App 时填 `http://localhost:8080` 和 `http://localhost:3000`；AWS 内网模式仍填 `127.0.0.1`（用户指南 §3.2）。
  - 部署方式对照表加了一行官方 Helm chart（Kubernetes），我们没有试过。
  - 控制面模板的 `README.md` 新增「Upgrading Multica」。模板按 digest 固定镜像，官方的 `pull` 加 `up -d` 不能直接照用，所以写了手动升级的步骤，尚未实测。
- **开发侧：App 自己的测试进了 CI。** 后端、界面、控制面模板和脚本、AgentCore bridge 和云上 runner 的测试，现在每个 pull request 都会在 CI 里跑。

**English**

- **Continue with feedback.** When a result waits for your OK, or a task failed, the card now has "Continue with feedback". Write what to change, and the app posts one comment as you on the issue, so the same assigned agent carries on from the previous round.
  - It posts one top-level comment, opened by the app's own @ of the step's assigned agent. Your words can't @ anyone or contain a mention link. You confirm before it is sent, and a sent comment can't be taken back.
  - Each task allows 3 rounds by default; settings take 0 to 10 (0 turns it off). Only one piece of feedback can wait at a time, and none can be sent while a round is still running.
  - Only the final round is picked up. Rounds your feedback replaced no longer ask for your OK, and details mark them "Replaced by your feedback".
  - Bots can use it too: the new tool `add_feedback` takes the app's MCP tools for Bots from 9 to 10. A Bot call without your confirmation only returns a preview and sends nothing.
  - The app never used to post comments in Multica (red line S8). Now this one feedback comment is the only exception. The app still never writes issue status.
  - Known limits: when the next round never starts, the card stays "Running" with no timeout, and the only way out is "Let it go". If the backend stops right after the comment is posted but before it is recorded, the same round may take feedback once more after a restart.
  - Not yet tested live on a real Multica.
  - "0.4.10" in code comments means this feature: the number was used during development and never released.
- **AgentCore launcher 0.1.5: a run started by a comment changes the previous result as asked.** An AgentCore session never resumes the previous round, so a run started by a comment could redo the whole task. Now the launcher gives it that comment and this agent's previous delivery summary, and asks it to change the previous result as the comment says.
  - **It takes effect only after you rebuild the bridge with the new version.** The new host runs a new daemon, so a new runtime appears in Multica, and agents bound to the old runtime must be bound to the new one (see "Rolling back only the bridge" in `deploy/agentcore-bridge/DEPLOY.en.md`).
  - Until you rebuild, feedback to an agent on AgentCore may redo the whole task; the feedback dialog warns about this.
  - Not yet tested live on a real AgentCore.
- **Let AI set it up.** The new `agent-space-setup` skill lets an agent help you, in a chat, set up a Multica control plane or a runtime (cloud runner, AgentCore) in your own AWS account.
  - Next to the wizards, on the "No Multica yet?" card and in "Prepare a runtime", there is now "Let AI set it up". It opens a new chat (or hands it to one of your Bots) with the request prefilled; you press send yourself. When the host can't open a chat, the text is shown with a copy button instead.
  - The agent only asks questions and writes the parameter file and scripts. You run the scripts in your own terminal and paste the output back. The agent does not call AWS or Multica, never handles a PAT, sign-in code or key, and never answers `yes` for you.
  - Not yet tested on a real host: whether a plain chat can read the skill, and whether opening the chat only prefills the message without sending it.
- **Docs: installing the control plane now points to Multica's official way** (user guide §3.2, §3.3, §3.5).
  - Without AWS, the shortest path is now Multica's official install script. The images are pinned to v0.11.0 with `MULTICA_IMAGE_TAG`. The script cannot pin the CLI and always installs the latest one; to use the v0.11.0 CLI, download it from the v0.11.0 release page after the script and check its checksum (user guide §3.2). None of this has been tested yet.
  - If you install it on your own computer with the official script, connect the app with `http://localhost:8080` and `http://localhost:3000`; the AWS private mode still uses `127.0.0.1` (user guide §3.2).
  - The table of ways to deploy has a new row for the official Helm chart (Kubernetes), which we have not tried.
  - The control plane template's `README.md` has a new "Upgrading Multica" section. The template pins images by digest, so the official `pull` and `up -d` does not work as it is; the section gives manual steps, not yet tested.
- **For developers: the app's own tests now run in CI.** The backend, UI, control plane template and script, AgentCore bridge and cloud runner tests run in CI on every pull request.

## 0.4.9

**中文**

- **部署向导改成整页弹窗、一步一屏。** 「建立 Multica · 内网」（14 步）、「建立 Multica · 公网」（18 步）、「准备运行时 · 云上 runner」（19 步）、「准备运行时 · AgentCore」（20 步）都打开同一种整页向导。原来的一页式指引已经去掉。
  - 每一步分四块：做什么；复制这条命令或打开这个页面；怎么确认成功；出错了怎么办。顶部的进度条按阶段分段。
  - 「全部步骤」侧栏可以跳到任何一步；「清理（随时）」随时能打开。
  - 进度只存在这台电脑的浏览器里，下次打开时问你「继续」还是「重新开始」。令牌、PAT、验证码和密钥都不保存。
- **机型改成自己填。** 三份部署模板不再限定几种机型，只按格式校验，写法如 `t3.medium`。
  - 只能用 x86_64 机型。填 ARM（Graviton，`t4g`、`m7g`、`c7g` 等）机型时向导会提醒：它能通过格式校验，但 EC2 会拒绝启动，stack 回滚。
  - `mac*.metal` 这类需要专用主机的机型也能通过格式校验，但部署会失败。
- **新增文档「三种运行时能做什么」**（`RUNTIME_CAPABILITIES.md`，中英两版）：把本机 daemon、EC2 runner、AgentCore 逐项对比，并建议什么角色放在哪种运行时上。
- **向导对键盘和读屏软件更友好。**
  - 关掉「全部步骤」侧栏后，焦点回到按钮上。
  - 向导开着时，背后的页面不能聚焦、也点不到；提示消息照常能被读出来。
  - 公网流程里，要从日志取验证码的那一步附上了 Session Manager plugin 的安装链接；「等机器装好并验证」那一步的出错提示只列这条流程用得上的。

**English**

- **The deploy wizards are now a full-page dialog, one step per screen.** "Set up Multica · private" (14 steps), "Set up Multica · public" (18 steps), "Prepare a runtime · cloud runner" (19 steps) and "Prepare a runtime · AgentCore" (20 steps) all open the same full-page wizard. The old one-page guides are gone.
  - Each step has four parts: what to do; the command to copy or the page to open; how to tell it worked; and what to do if it fails. The progress bar at the top is split by stage.
  - "All steps" lets you jump to any step, and "Clean up (any time)" is always there.
  - Progress is kept only in this computer's browser. Next time the wizard asks whether to continue or start over. Tokens, PATs, sign-in codes and keys are never saved.
- **You type the instance type yourself.** The three deployment templates no longer limit you to a few types; they check only the format, such as `t3.medium`.
  - Only x86_64 types work. For an ARM (Graviton) type (`t4g`, `m7g`, `c7g` and the like) the wizard warns you: it passes the format check, but EC2 refuses to launch it and the stack rolls back.
  - Types that need a Dedicated Host, such as `mac*.metal`, also pass the format check, but deploying them fails.
- **New document "What each runtime can and cannot do"** (`RUNTIME_CAPABILITIES.md`, in Chinese and English). It compares the local daemon, the EC2 runner and AgentCore point by point and suggests which roles to put on which runtime.
- **The wizard works better with the keyboard and screen readers.**
  - Closing "All steps" puts focus back on its button.
  - While the wizard is open, the page behind it cannot take focus or clicks, and toasts are still read out.
  - In the public flow, the step that reads the sign-in code from the log links the Session Manager plugin install page. The "Wait for the install and verify" step lists only the error tips that apply to that flow.

## 0.4.8

**中文**

- **本机端口转发时，浏览器登录要先填 Multica 网页地址。** 之前网页地址留空时，浏览器登录会打开服务地址的 `/login`，得到「404 page not found」。现在服务地址是本机回环地址、网页地址没填（或者和服务地址相同）时，App 不会打开浏览器，而是在表单里提示你，并把光标放到网页地址框。公网 https 部署（网页和服务同一个地址）不受影响。
- **两个地址框里的灰字改成「例如 …」。** 网页地址框写「例如 http://127.0.0.1:3000」，服务地址框写「例如 https://multica.example.com」，不会再被当成已经填好的值。「当前连接」里的网页地址编辑框也一样。
- **登录等待卡片上会显示「将打开：…」**，能看出浏览器要打开的是哪个地址和端口。

**English**

- **With a local port-forward, browser sign-in needs the Multica web address first.** Before, if the web address was empty, browser sign-in opened `/login` on the server address and got "404 page not found". Now, when the server address is a local loopback address and the web address is empty (or the same as the server address), the app does not open the browser. It tells you in the form and puts the cursor in the web address field. Public https deployments (web and server on the same address) are not affected.
- **The grey placeholder text in both address fields now reads "e.g. …".** The web address field shows "e.g. http://127.0.0.1:3000" and the server address field shows "e.g. https://multica.example.com", so they no longer look like values you already filled in. The same goes for the web address field in "Current connection".
- **The sign-in waiting card shows "Opens: …"**, so you can see which address and port the browser will open.

## 0.4.7

**中文**

- **还没有 Multica 时，可以在自己的 AWS 账号里从零部署一个。** 连接页新增「还没有 Multica？」分步引导，配一份 CloudFormation 控制面模板。
  - 默认是内网模式：没有公网 IP，也不开入站端口，经 SSM 端口转发访问，适合在本机试用。
  - 需要云上运行时接进来时，选公网模式：只走 HTTPS（用你自己的证书），可以加 IP 白名单。
  - App 只帮你生成参数文件、要执行的命令和控制台链接，命令由你自己在终端里执行，App 不持有 AWS 凭证。
- **「准备运行时」向导可以开通云上运行时：EC2 runner 和 AgentCore。** 向导会生成参数文件、按顺序要执行的命令和控制台链接，配有部署、验证、清理脚本。
  - EC2 runner：一台私有子网里的 EC2，上面跑 Claude Code，只能调用你指定的模型。
  - AgentCore：按正式部署流程开通。
  - 每次写入 AWS 之前都会列出变更，等你输入 yes。
- **部署模板随 App 一起安装。** 控制面、EC2 runner、AgentCore 三套模板和脚本都在 App 目录的 `deploy/` 下，不用 clone 仓库；先复制到自己的目录再执行，App 更新时不会动到你的参数文件（用户指南 §3.6）。
  - 部署前的离线检查（cfn-lint、cfn-guard、shellcheck）一条命令就能跑完。
  - 验证控制面时，登录验证码只留在机器上，不会出现在命令输出里。
- **任务详情里的泳道图会画出整个流程。** 打开流程中的某一步时，图上按顺序画出每一步：后一步接在前一步的「接回」后面，标「接着第 n 步」，已取消的步骤也照样画出。
  - 图放不下时可以横向滚动，打开时自动滚到当前这一步。
  - 读屏软件念的是步骤和状态，不念内部 id。
- **同一个 issue 上别的 agent 来帮忙时，App 能分清是谁在做。** 在 Multica 里 @ 了另一个 agent，或者改派、被唤醒，泳道图里会给那个 agent 单独画一条泳道，时间线上标「协作 · 第 n 次」，每个 agent 的轮次各自从第 1 次数起。
  - 你指定的 agent 已经交付、别的 agent 还在跑时，任务仍算在运行中，并写明「A 已交付一轮，B 正在处理，等它结束再定结论」。App 页面、Bot 收到的下一步和仪表盘上说的是同一句。
  - 「取消」和「重跑」只对你指定的那个 agent 生效，不会动到协作者的任务；另一个 agent 还在处理时卡片不显示取消，等它结束或在 Multica 里停掉它。
  - 被评论叫起的 agent 交付时，会被提示把交付评论挂在触发它的那条评论下面。
- **「在 Multica 中打开」打开的是 Multica 网页，不再是 API 端口。**
  - 连接以后可以在「当前连接」里单独修改网页地址，不用断开重连，也不用重新登录。
  - Multica 地址是本机回环地址、又没单独填网页地址时，App 会提示网页地址可能不对，并给出修改按钮。
  - 用粘贴令牌的方式连接时，填的网页地址现在也会保存。
  - 改完网页地址后再重连，表单会带上刚保存的地址，不会被旧值覆盖。

**English**

- **No Multica yet? You can deploy one from scratch in your own AWS account.** The connect page has a new step-by-step "No Multica yet?" guide, with a CloudFormation control plane template.
  - The default is private mode: no public IP and no open inbound ports. You reach it through SSM port forwarding. This suits a trial on your own computer.
  - If cloud runtimes need to connect, choose public mode: HTTPS only (with your own certificate), with an optional IP allowlist.
  - The app only generates the parameter file, the commands to run, and console links. You run the commands yourself in your terminal. The app holds no AWS credentials.
- **The "Prepare a runtime" wizard can set up cloud runtimes: EC2 runner and AgentCore.** The wizard generates the parameter file, the commands to run in order, and console links. Deploy, verify and clean-up scripts are included.
  - EC2 runner: one EC2 instance in a private subnet that runs Claude Code and can only call the models you choose.
  - AgentCore: set up through the formal deployment flow.
  - Before every write to AWS, the changes are listed and nothing happens until you type yes.
- **Deployment templates are installed with the app.** The control plane, EC2 runner and AgentCore templates and scripts are all under `deploy/` in the app folder, so you don't need to clone the repository. Copy them to your own folder before you run them; app updates then never touch your parameter files (user guide §3.6).
  - The offline checks before deploying (cfn-lint, cfn-guard, shellcheck) run with one command.
  - When you verify the control plane, the sign-in code stays on the machine and never appears in command output.
- **The lane chart in task details shows the whole flow.** When you open one step of a flow, the chart draws every step in order: each step follows the previous step's pick-up and is labelled "Continues step n". Cancelled steps are drawn too.
  - When the chart does not fit, scroll it sideways. It scrolls to the current step when it opens.
  - Screen readers read out the steps and their status, not internal ids.
- **When other agents help on the same issue, the app shows who is doing what.** If you @ another agent in Multica, or the issue is reassigned or an agent is woken, that agent gets its own lane in the lane chart. The timeline labels it "Other agent · run n", and each agent's runs are counted from 1 on their own.
  - When the agent you chose has delivered and another agent is still running, the task still counts as running, and it says "A delivered one round; B is working on it now. The result is decided when it ends." The app page, the Bot's next step and the Dashboard all say the same thing.
  - "Cancel" and "Rerun" only act on the agent you chose and never touch the other agent's task. While another agent is still working, the card shows no Cancel; wait for it to end, or stop it in Multica.
  - When an agent that was called in by a comment delivers, it is asked to post its delivery comment as a reply to the comment that called it.
- **"Open in Multica" opens the Multica web page, not the API port.**
  - After you connect, you can change just the web address in "Current connection", without disconnecting or signing in again.
  - When the Multica address is a local loopback address and no web address is set, the app warns that the web address may be wrong and offers a button to change it.
  - When you connect by pasting a token, the web address you enter is now saved too.
  - When you reconnect after changing the web address, the form uses the address you just saved, not an old value.

## 0.4.6

**中文**

- **一件事分几步交出时，App 会把它们显示成一个流程。** Bot 交后面的步骤时带上上一步的 ref，任务卡上就会显示「流程 · 第 n 步」，同一流程的几张卡用同一种颜色标出；详情里列出这个流程的每一步，点一下就能切过去；Bot 仪表盘上，这几步排成一组。每一步在 Multica 里仍是一个单独的 issue。
- **结果不会再被后来多跑的一轮盖掉。** 交付之后，如果 Multica 又自己跑了一轮，而这一轮什么也没交回来，App 会按前一轮的结论让你确认，文件也会照常下载。你自己点的「重跑」不受影响，仍然以新的一轮为准。
- **取消后的说明更清楚。** 取消以后，Multica 里那个 issue 会回到「待办」，这是 Multica 自己的做法；App 里它记为「已取消」，界面上会写明这一点。
- **Bot 交出时忘了说明自己是谁，现在会被提醒。** 在 Bot 自己的对话里交出，App 能认出是哪个 Bot（包括带记忆库的 Bot）。在别的对话里认不出时，Bot 会收到提示：这个任务不会叫醒它，也不会出现在它的仪表盘上，还会告诉它怎么补上，不用重新交出。
- **Bot 可以自己查通知、叫醒和仪表盘有没有开通。** 查任务时会一起返回这三项的状态，只有状态，不含令牌。
- **AgentCore 的准备向导按正式的部署流程重写了。** 改成 7 步，每一步写明在哪里做、做什么、怎么算成功；运行时的名字由部署参数生成，不用再手填。附带一套参考部署模板，当时放在开发仓库里；0.4.7 起随 App 发布，在 `deploy/agentcore-bridge/`。
- **AgentCore 上选了不允许的模型时，任务会直接失败并写明原因**，不会再悄悄换成默认模型。

**English**

- **When one job is handed off in several steps, the app shows them as one flow.** When a Bot hands off a later step with the previous step's ref, the task card shows "Flow · step n", and the cards of one flow share a colour. Task details list every step of the flow; click one to switch to it. On the Bot's Dashboard, the steps are grouped together. Each step is still a separate issue in Multica.
- **A later extra run no longer overwrites the result.** If Multica runs one more round on its own after the delivery, and that round brings nothing back, the app asks you to confirm the earlier round's result, and the files download as usual. A "Rerun" you start yourself is not affected: the new round counts.
- **Clearer wording after a cancel.** After a cancel, the issue in Multica goes back to todo. That is how Multica works. In the app it is recorded as "Cancelled", and the screen says so.
- **A Bot that forgets to say who it is when it hands off is now reminded.** When a Bot hands off in its own conversation, the app can tell which Bot it is (including Bots with a memory store). When the app can't tell in another conversation, the Bot is told that this task won't wake it and won't appear on its Dashboard, and how to fix that without handing off again.
- **A Bot can check for itself whether notifications, wake-up and the Dashboard are set up.** Looking up a task also returns the status of these three. Only the status, never a token.
- **The AgentCore setup wizard was rewritten to follow the formal deployment flow.** It now has 7 steps, and each says where to do it, what to do, and what success looks like. The runtime name comes from the deployment parameters, so you no longer type it. A reference deployment template is included; it was then kept in the development repository, and ships with the app under `deploy/agentcore-bridge/` since 0.4.7.
- **On AgentCore, choosing a model that is not allowed makes the task fail right away with the reason**, instead of quietly switching to the default model.

## 0.4.5

**中文**

- **待确认的说法更准确了。** 结论回来、等你确认时，只有 agent 真的报了提交号，才会提醒你核对提交号；其他情况写「结论已回，归属已核对，看过再确认」。以前会对着一个并不存在的提交号让你确认。
- **很老的待确认任务不会从任务台上消失。** 以前任务台只显示最新 100 个任务，第 101 个以后的就看不到，也没法再确认。现在没处理完的任务（还在跑的、结论等你确认的）一直留在任务台上；已经结束的老任务超过 100 个后不再显示，本机记录仍在。
- **没连上 Multica 时，首屏只有一个第一步。** 「先连上你的 Multica」下面不再有一张「第 1 步：批准权限」的大卡片，改成一行「连上之后还要在 App 详情页批准 N 项（可以稍后）」。「任务台」页签上的数字不再把「还没连接」算进去。
- **「等你处理」很多时会折叠。** 超过 4 条时，其余的收在「还有 N 条」里，五列看板不会被挤出第一屏。
- **交出时写清 agent 在哪跑。** 以前写「跑在 Claude (p0-control-plane)」，读起来像跑在 Claude 上；现在写「Claude · 在 p0-control-plane 上」。
- **「准备运行环境」向导写明只是预览。** 机型、模型、调用方式这些设置不会保存，也不会发到任何地方；表单上方现在直接写着「仅预览，不会保存」。
- **AgentCore 试点的说明只写结论。** 界面上不再出现内部的证据编号，只写哪些已经实测验证、哪些还没验证。

**English**

- **More accurate wording for results that need your OK.** When a result is back and waits for you to confirm, the app asks you to check a commit only when the agent really reported one. Otherwise it says "The result is back and matched to this task. Read it, then confirm." Before, it could ask you to confirm against a commit that did not exist.
- **Old tasks that still need your OK no longer drop off the Task desk.** Before, the Task desk showed only the newest 100 tasks; from the 101st on you could not see them or confirm them. Now unfinished tasks (still running, or with a result waiting for your OK) always stay on the Task desk. Finished old tasks beyond 100 are no longer shown, but their records stay on this computer.
- **When Multica is not connected, the first screen shows a single first step.** Under "Connect your Multica first" there is no longer a big "Step 1: approve permissions" card. Instead, one line says that after you connect, N approvals remain on the app's detail page and they can wait. The number on the "Task desk" tab no longer counts "Not connected yet."
- **"Waiting for you" collapses when it gets long.** Beyond 4 items, the rest go under "N more", so the five-column board is not pushed off the first screen.
- **Hand-offs say clearly where the agent runs.** Before, it said "runs on Claude (p0-control-plane)", which read as if it ran on Claude. Now it says "Claude · on p0-control-plane".
- **The "Prepare a runtime" wizard says it is only a preview.** Settings such as instance type, model and how it is called are not saved and not sent anywhere. The top of the form now says "Preview only, nothing is saved".
- **The AgentCore pilot notes give only the conclusions.** The screen no longer shows internal evidence numbers; it only says what has been verified live and what has not.

## 0.4.4

**中文**

- **你在页面上确认了 Bot 交出的任务，Bot 会接着做一次。** App 叫醒那个 Bot，让它把自己那一步接着做，只做一次（要先允许 App 叫醒它）。App 页面交出的任务，确认只记为已接回，App 不替你继续任何步骤。
- **每次需要你时都会叫醒 Bot。** 重跑之后又需要你确认、又失败了，会再叫醒一次。
- **指派一直失败的任务会停下来等你决定。** 以前一直停在「正在交出」；现在连续 5 次（或超过 30 分钟）没指派成功就转为失败，写明原因，给你「交新任务 / 不再处理」。
- **失联时「重跑」在前。** 重跑会先取消失联的那次；没连上 Multica 时「交新任务」会变灰并写明原因。
- **「集成状态」里能看到铃铛、叫醒、仪表盘推送为什么失败。** 下次顺利跑完会自动清除。
- **流转图在重跑或自动重试后不再重复画节点。**

**English**

- **When you confirm a Bot's hand-off on the page, the Bot carries on once.** The app wakes that Bot so it continues its own step, once (you must first allow the app to wake it). For a task handed off from the app page, confirming only records it as picked up; the app does not continue any step for you.
- **The Bot is woken every time it needs you.** If, after a rerun, the task needs your OK again or fails again, the Bot is woken again.
- **A task whose assignment keeps failing stops and waits for you to decide.** Before, it stayed in "Handing off" forever. Now, after 5 failed assignments in a row (or more than 30 minutes), it turns to failed, says why, and offers "Hand off a new task" / "Let it go".
- **When a run is lost, "Rerun" comes first.** A rerun first cancels the lost run. When Multica is not connected, "Hand off a new task" is greyed out and says why.
- **"Integrations" shows why the bell, wake-up or Dashboard push failed.** It clears itself after the next run goes through.
- **The flow chart no longer draws duplicate nodes after a rerun or an automatic retry.**

## 0.4.3

**中文**

- **重跑会作废旧的待确认结果**，状态和按钮只看最新一次。
- **三种「不再等你」**：取消（Multica 里还在跑的）、放弃（结论回来了但不想接回）、不再处理（失败的）。放弃和不再处理只是本机上的标记，Multica 里没有任何改动。
- **页面、Bot 对话和 Bot 仪表盘的按钮和说法一致**，都由 App 后台统一推导。
- **令牌目录对沙箱遮蔽**：清单里声明了 `credentialMasks`，让 Bot 沙箱里的进程读不到 Multica 令牌文件（需要较新的 Kiro Crew；真实宿主上的效果还没验证，见架构说明 §6.6）。

**English**

- **A rerun voids the old result that was waiting for your OK**; the status and buttons follow only the latest run.
- **Three ways to stop it waiting for you**: "Cancel" (for a task still running in Multica), "Drop it (don’t pick up)" (the result is back but you don't want to pick it up), and "Let it go" (for a failed task). Drop it and Let go are only marks on this computer; nothing changes in Multica.
- **The page, the Bot conversation and the Bot Dashboard use the same buttons and wording**, all worked out in one place by the app's backend.
- **The token folder is masked from the sandbox**: the manifest declares `credentialMasks`, so processes in the Bot sandbox can't read the Multica token file (needs a recent Kiro Crew; not yet verified on a real host, see the architecture notes (Chinese), §6.6).
