# Agent Space 0.4.0 后台：任务台视图、Bot 集成（MCP 工具 + skill）、跟进提醒

> **这是 0.4.0 的设计记录，不再随版本更新（0.4.5 起标注，REVIEW_0.4.3 D-3）。** 现行的 Bot 集成说明以 `skills/agent-space-tasks/SKILL.md` 和 `README.md` 为准。本文没有写、以现行说明为准的有：`dismiss_task` 工具（0.4.0 定稿时加入），`abandon`、`launch_again`（不是工具，指用 `launch_task` 交一个新任务）两种动作，卡片上的 `buttons`、`card_action`、`bot_pickup`，`launch_failed` 和 `assign_<码>` 失败码，`needs_confirm` 的 `result_unverified`（0.4.5，没有声明提交时的中性兜底码；`commit_unverified` 只在结论里真带了 `commit_sha` 时出现），以及「`user_confirmed` 只是 Bot 的声明，App 不核验」。§3.10 的失败原因表仍是现行的，UI 测试直接读它。

- 版本：0.4.0（`app.json`、`ui/package.json`）。内部 id 仍是 `agent-space-multica`，路由、数据目录、cron 都没变；新增的 SQLite 表用 `CREATE TABLE IF NOT EXISTS` 创建，从 0.3.0 直接 Update 即可。
- 依据：0.4 的界面设计稿（以下简称「设计稿」，不随 App 发布）。本文写的是后台这一半：§5 状态词表、§10 Bot 体验、§11 视图契约、§16 官方能力的影响；界面照设计稿另行实现。
- 文中提到的 `docs/`、`archive/`、`pilot/` 等路径属于开发仓库，不随 App 发布。

## 0. 一句话

App 后台把每个任务推导成一张卡片：返回了什么（`result`）、算不算完成（`status_code`、`terminal`）、下一步谁动（`needs_user`、`actions`）。卡片只在后台算一次，App 页面、任意 Bot 的对话、Bot 仪表盘三处共用（设计稿 §4）。

- App 页面读 `GET /api/board`。
- Bot 用 App 自带的 MCP 工具：`list_agents`、`launch_task`、`list_tasks`、`get_task`、`list_needs_user`、`confirm_result`、`cancel_task`、`rerun_task`、`dismiss_task`。其中交出、确认、取消、重跑、不再处理五个工具，必须由用户同意、Bot 显式传 `user_confirmed: true` 才执行。交出要分两步：第一次调用只拿预览，用户确认后再调用一次。
- 任务需要用户时，后台响一次铃（深链到任务），并叫醒发起它的 Bot（只传任务 ref）。

## 1. 官方能力（调研结论，供 0.4 体验重设计使用）

调研日期 2026-11-24。依据有三类，每条都注明了出处：

- App Kit 文档，取自 `kirodotdev/KiroCrew` main 分支：[manifest-reference.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/manifest-reference.md)、[api-reference.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/api-reference.md)、[getting-started.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/getting-started.md)、[app-kit-platform.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/system-specs/modules/app-kit-platform.md)；
- 本机 Kiro Crew 文档（用 `search_docs` 查，页名为 apps、crew-members、mcp-apps）；
- 本机 Kiro Crew 包内源码，路径从 `kiro_crew/` 起算。

「待实测」表示文档能推出结论，但还没在本机网关上验证。

### 1.1 App 自带 MCP server 和 skill，Bot 怎么拿到工具；写 crew log、fold、仪表盘模板

| 问题 | 官方答案 | 出处 |
|---|---|---|
| `app.json` 字段 | `mcpServers`：对象，格式同 `mcp.json`。stdio 条目写 `python3` 加 App 内的 `.py` 文件时，网关把它解析成 App 根目录下的绝对路径，并用网关自己的解释器启动。`skills`：skill 目录数组，会链接进 skill 库，`.app-skill-links.json` 记录归属哪个 App。`agents`：App 自带的 agent JSON | [manifest-reference.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/manifest-reference.md)「Resources」「How a stdio `command` is resolved」 |
| 示例 App（本机已装） | **Auto-Improvement**：`mcpServers.auto-improvement` 用 `python3 backend/mcp_launch.py` 启动只读 stdio server，`autoApprove` 只列读工具，另带 2 个 skill、4 个 agent。**Mochi**：用 `kirocrew app mcp mochi` 启动，带 6 个 skill、2 个 agent。**Code Review Sage**、**Spec Builder**、**Meetings** 等只带 skill | 本机已装各 App 的 `app.json`；本机文档 apps「Agents, skills and MCP tools an app brings」 |
| Bot 有了自己的配置之后 | 新建 Bot 从 `kirocrew` 模板起步，默认就有 App 的工具。Bot 有了自己的配置之后是否仍然继承，**待实测**；拿不到时，可以在 Bot 编辑器（Add abilities）里加 | 本机文档 crew-members |
| App 的 MCP 工具怎么到 Bot 手里 | `app.json` 的 `mcpServers`（格式同 `mcp.json`）会写进 Kiro Crew 自己的 agent 配置 `kirocrew.json`，不写共享的 Kiro 全局 `mcp.json`。重建配置时会加上 `@<app>:<server>` 引用，工具才能调用。新建的 Bot 一律从 `kirocrew` 模板起步 | [manifest-reference.md · Resources](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/manifest-reference.md)；[app-kit-platform.md §1「App MCP servers land in Kiro Crew's agent config」](https://github.com/kirodotdev/KiroCrew/blob/main/docs/system-specs/modules/app-kit-platform.md)；本机文档 crew-members（「A new Bot starts as the built-in worker (`kirocrew`)」）、apps（「Mochi and Auto-Improvement each run their own MCP server, and its tools are merged into the agents that are allowed them」） |
| 能不能用 `agentTools`（由网关代为列出、不用自带 server） | **目前不行。** 文档原话：「Today the gateway lists the tools of first-party apps only…a third-party app's tools…lists nothing yet. Until it does, ship an MCP server of your own (`mcpServers`); the user approves each of its calls.」本 App 是本地安装的第三方 App，所以按官方建议自带 stdio server | [manifest-reference.md · `agentTools`](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/manifest-reference.md) |
| 审批 | 第三方 App 声明的 `autoApprove` 会被剥离（`_register_mcp_servers strips its autoApprove`），每次调用都要用户批准。本 App 不声明 `autoApprove` | [app-kit-platform.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/system-specs/modules/app-kit-platform.md)（agentTools 一节） |
| MCP 进程能否调用 App 自己的路由 | **不能。** 原话：「An app's agent MCP servers (the stdio `mcpServers` its agents declare, which kiro-cli starts in the agent sandbox) get neither a secret nor an app token, so they cannot call the app's own routes.」所以本 App 改用 SQLite 请求队列（见 §2） | [api-reference.md · Backend Environment Variables](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/api-reference.md) |
| MCP 进程怎么知道是哪个会话在调 | 在 server 条目上写 `"x-kirocrew-session-label": true`，进程启动时会收到 `KIROCREW_SESSION_LABEL`（会话 key，只是名字，不是凭证）。warm-pool、网关池化等情况下拿不到这个值 | [manifest-reference.md · Session label](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/manifest-reference.md) |
| App 能否往 Bot 仪表盘写数据 | **能。** `POST /api/member-records/{slug}` 用 App token 认证，往该 Bot 的 crew log 追加一条记录，存成 `<app>__<type>`。页面用 `{"fold": "custom", "path": "latest.<app>__<type>.data.<key>"}` 绑定，推送后直接重绘，不用模型跑一轮。需要权限 `permissions.api: ["/api/member-records/*"]`，由用户批准。限制：`data` 不超过 8 KiB，每个 App 每分钟最多 30 条，每个 Bot 所有写入方合计最多 64 种类型 | [api-reference.md · Member records](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/api-reference.md)；[app-kit-platform.md §24a](https://github.com/kirodotdev/KiroCrew/blob/main/docs/system-specs/modules/app-kit-platform.md) |
| App 后台怎么拿 token | 后台由网关启动，用 `KIROCREW_PROXY_SECRET` 向 `POST {KIROCREW_GATEWAY_ORIGIN}/api/apps/<name>/token` 换 App token，作为 `mc_token_<port>` cookie 使用。先用 `KIROCREW_GATEWAY_ORIGIN_PROOF`（HMAC）验证 origin 确实是网关写入的 | [api-reference.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/api-reference.md)（App token 交换示例、Backend Environment Variables） |
| App 能否直接给 Bot 提供仪表盘模板 | `app.json` **没有**提供模板的字段。模板只有三个来源：`builtin`（随产品发布）、`user`（用户放在 `<data home>/panel-templates/<id>/`，agent 写不了这个目录）、`shared`。所以本 App 把模板附带在仓库里，由用户复制过去 | 本机 Kiro Crew 源码 `dashboard_templates/catalog.py`、`manifest.py` 的文档字符串；Bot 侧工具 `dashboard_templates` / `dashboard_apply` 的工具说明 |
| 能不能新建 fold | **不能。** App 写的记录统一落在 `custom` fold，键是 `<app>__<type>`（本 App 是 `agent_space_multica__tasks`）。一经批准，能写所有 Bot，没有按 Bot 授权的写法 | 同上；`kiro_crew/dashboard_templates/manifest.py`（`FOLD_NAMES`） |
| 挂到 Bot 仪表盘 | Bot 用 `dashboard_templates` 搜到模板，再 `dashboard_apply(template_id)` 挂上。也可以用 `dashboard_save` 保存自己写的页面，绑定同一个 `custom` 路径 | `kiro_crew/mcp_panel.py`（这两个工具的说明） |
| 仪表盘记录会不会进模型 | **不会**，原话是「It is never read into an agent's context as an instruction」。Bot 最多通过 `dashboard_fields` 看到一行摘要。要让模型知道「任务回来了」，用 1.3 的叫醒 Bot | [api-reference.md · Member records](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/api-reference.md)「What it is not」 |

### 1.2 发通知，或在 Bot 会话里出卡片

| 问题 | 官方答案 | 出处 |
|---|---|---|
| 铃铛通知（可带深链） | **能。** 在 `app.json` 声明 `notifications.channels`（最多 8 个，`defaultPriority` 取 critical、default、passive），后台用 App token 调 `POST {KIROCREW_GATEWAY_ORIGIN}/api/notifications/push`。请求体有：`channel`、`title`、`body`、`priority`、`group_key`、`url`、`actions[]`、`icon`、`ttl`、`meta`。`url` 和每个 `actions[].url` 都必须是站内路径（以 `/` 开头），例如 `/apps/agent-space-multica?task=<id>`。按 App 限流。App 能读、能清除自己发的通知：后台用 `/api/notifications/own`，页面用 `useAppNotifications()`，需要 SDK level 4 以上。SDK 的 `send_notification` 说明为「Send via Slack or dashboard」 | [manifest-reference.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/manifest-reference.md)「Notification channels」；[api-reference.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/api-reference.md)「Backend Environment Variables」「Notifications」；`kiro_crew/dashboard/handlers/notifications_push.py`；`kiro_crew/notifications/bus.py`（`_validate_internal_url`） |
| App 页面内提示 | 用 `useNotify()` 弹 toast；用 `useAppEvents('notification')` 订阅事件，需要 `permissions.events` | [getting-started.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/getting-started.md)「App SDK hooks」 |
| Bot 会话里的交互卡片 | **有条件可以**，走 MCP Apps（SEP-1865）。工具在定义或返回里带 `_meta.ui.resourceUri: "ui://…"`，并在 `resources/read` 里返回 HTML，聊天里就会渲染成交互组件。前提是用户在 MCP Servers → Sharing 里打开这个 server 的 Share 开关（加入 `mcp_gateway.stub_servers` 并批准它的启动命令），否则只显示文本。App 自带的 server 能不能这样打开，**待实测** | 本机文档 mcp-apps（「What a server must do」「Enabling it」） |
| 不靠 MCP Apps 的选项按钮 | Bot 回复最后一行写 `[OPTIONS: a \| b]`，任何会话都会渲染成选项按钮，用户点哪个，哪个就作为用户消息发回。适合做「确认并接回 / 重跑 / 先不管」，确认仍然由用户自己点 | [api-reference.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/api-reference.md)「Chat Marker Protocol」 |

### 1.3 叫醒 Bot、打开会话、深链到 App 里的某个任务

| 问题 | 官方答案 | 出处 |
|---|---|---|
| 任务回来时叫醒某个 Bot | **能。** 声明 `permissions.api: ["/api/members"]` 和 `permissions.bots: ["read", "wake"]`，再由用户在 App 详情页「Bots this app can reach」里勾选可以叫醒的 Bot；新装时一个都没勾。后台调 `POST /api/members/{id}/wake`，body 只能是 `{"ref": "<App 自己生成的 id>"}`，不带正文。Bot 会读到一行「某 App、某 ref」，再用 App 自己的工具取详情（对本 App 就是 `get_task_status`）。限制：每个 App 对同一个 Bot 每 5 分钟最多叫 20 次；Bot 忙时最多积压 10 个 ref，排到当前这轮结束后 | [api-reference.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/api-reference.md)「Bots」一节（level 9） |
| 往 Bot 的线程里发一轮消息 | **能，但权限很重。** 需要同时声明 `permissions.sessionApproval` 和 `permissions.memberThreads`，并经用户重新同意。之后能对 Bot 已打开的 `member-<slug>` 线程发消息（`POST /api/chat`）、批准或拒绝工具请求、切换审批模式。读不到聊天记录，也不能新建线程 | [manifest-reference.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/manifest-reference.md)「`permissions.memberThreads`」 |
| 从 App 页面开一个聊天 | **能。** 用 `useChatLauncher().createChat({slotKey, agent, title})` 加 `openChat({slotKey})`，需要声明 `permissions.chatLaunch`：`keyPrefix`、`agents`（1 到 16 个 agent 名）、`folder`、`memoryModes`。开出来的是用户自己的聊天，按用户的审批规则运行。`agents` 能不能直接写 Bot 名，文档没写清楚，**待实测**。`openChat({message, autoSend: false})` 可以把一段话预填进输入框，等用户自己发送 | [api-reference.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/api-reference.md)「useChatLauncher」；[manifest-reference.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/manifest-reference.md)「`permissions.chatLaunch`」 |
| 深链到 App 里的某个任务 | 站内路径 `/apps/agent-space-multica?task=<id>` 可以放进通知的 `url` 或 `actions[].url`，平台校验它必须是站内路径。页面读查询参数有先例：内置 Files 页用 `opensPathParam`，打开时拼成 `<route>?<param>=`。本 App 页面读 `?task=` 要由 UI 自己实现。Bot 仪表盘模板里的链接是 `parent.postMessage({type: 'kirocrew-dashboard:open', url})` 交给宿主打开；宿主对 `/apps/…` 是否放行，**待实测**（内置模板只把 `/artifacts`、`/chat`、`/schedule`、`/capabilities`、`/settings` 画成链接） | `kiro_crew/notifications/bus.py`；[app-kit-platform.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/system-specs/modules/app-kit-platform.md)「A file opens in an app page through the page's registry row」；`kiro_crew/dashboard_templates/builtin/session-ledger/template.html`（`openLink`、`LINKABLE`） |
| 桌面端外部链接 | `kirocrew://apps/detail/<name>` 只能打开 App 详情页 | [manifest-reference.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/manifest-reference.md)「Permissions」引用块 |
| 聊天里的链接交给 App 打开 | `contributes.linkOpen`：用户在聊天里点 App 认领的链接时，可以选择在 App 的沙箱 frame 里打开 | [manifest-reference.md](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/manifest-reference.md)「`contributes.linkOpen`」 |

### 1.4 对体验设计的含义（只陈述能力边界）

- **任务回来时主动找用户**：三条官方路可以叠加。一是铃铛通知，可以深链到任务；二是叫醒发起它的 Bot，需要用户先勾选；三是 Bot 仪表盘记录，页面自动刷新，但不进模型上下文。
- **在 Bot 会话里看结果、点确认**：最稳的是 `[OPTIONS:]` 按钮，加上 MCP 工具的显式同意参数。会话内的交互卡片要走 MCP Apps，前提是用户打开 Share 开关；App 自带的 server 能否这样打开，还待实测。
- **Bot 仪表盘挂 App 视图**：没有 App 级的模板字段，只能用户复制模板，或者 Bot 自己存页面；数据由 App 通过 member-records 推送。
- **首次使用流程**：每项能力都要用户在 App 详情页批准一次对应的权限：`/api/member-records/*`、`notifications.channels`、`bots`、`chatLaunch`、`sessionApproval` + `memberThreads`。这一步要算进首次使用流程。

本机参考：内置的 Auto-Improvement 也用 `python3 backend/…py` 启动 stdio server，只读磁盘上的数据。Mochi 用 `kirocrew app mcp mochi` 启动。本 App 按第一种做法实现。

## 2. 结构

```
App 页面 ──GET /api/board──────────> backend/server.py ── agent_tools.board(...)
Bot ──MCP stdio──> backend/mcp_server.py（agent 沙箱：没有 PAT、不联网、没有 App token）
   读：list_tasks / get_task / list_needs_user ──> bridge.sqlite3（后台 reflow 写入的缓存）── 同一个 agent_tools.board
   写：launch / confirm / cancel / rerun / list_agents ──> agent_requests 表（排队）
                                                               │
backend/server.py（由网关启动，持有 PAT）── request_loop 每秒取一次 ──┘
   └─ server.route(...)  ← 和 App 页面走的是同一个函数（写操作允许清单、@ 拒绝、status 键拒绝都照常生效）
   └─ BotRecords.run：Bot 仪表盘记录 + 铃铛通知 + 叫醒 Bot（都经网关、用 App token）
```

- **为什么要排队**：App 自带的 MCP 进程拿不到 App secret 和 App token，所以不能调 App 自己的路由（§1.1）。
  - 排队请求只能映射到 6 个路由：agents、launch、cancel、rerun、ack、sync。登录、连接、断开这几个路由排队请求到不了。
  - 后台不在线时，写操作直接返回 `backend_not_running`，不写队列。120 秒内没被取走的请求标记为 `expired`，之后也不会补执行。
- **凭证只在后台**：`mcp_server.py` 和 `agent_tools.py` 都不 import `credentials`，也不联网，有单测断言。MCP 只读 `connection.json`（地址、workspace、登录名），不读 PAT 文件。
- **不显示过期数据**：只有最近 300 秒内同步成功，才显示 Multica 数据。否则任务显示 `unreachable`，`multica.available` 为 false。待确认、已接回这类本地记录照常显示。
- **agent 缓存**：同步时每 60 秒读一次 `GET /api/agents`，只缓存 `id`、`name`、`runtime_id`、`visibility`、`owner_id` 和共享人数，存进 kv `agents_cache`。看板的 agent 名字和在线数都从这里取。

## 3. `GET /api/board` 契约（设计稿 §11）

路由是 `GET /apps/agent-space-multica/api/board`。`/api/state` 不变，继续兼容。所有文案只给码，界面按 Crew 语言翻译。示例见 `backend/tests/fixtures/board.example.json`：它由真实推导生成，9 个状态码各一张卡（`unreachable` 的例子在测试里），并有契约测试保证示例和实际输出的字段集合一致。重新生成用 `cd backend && python3 tests/make_board_example.py`：每个状态码都在新库里走一遍「交出 → Multica 替身 → reflow」，再交给 `agent_tools.board` 统一推导，只把 ref 换成固定值。

```
{connection, counts, needs_you[], tasks[], agents[], runtimes[], capacity, links, aws_layer, integrations, crew_agents[], observed_at}
```

`agents[]`、`runtimes[]`、`capacity`、`links` 是设计稿 §3 J7、§14 和 §14.1 的补充，定义见 3.7。

### 3.1 `connection`

| 字段 | 含义 |
|---|---|
| `status` | `connected` \| `not_available` \| `not_connected` |
| `reason` | `not_configured`、`pat_unavailable`、`unauthorized`、`sync_stale`、`no_sync_yet`、`multica_rest_unreachable`…；connected 时为 null |
| `truth` | `live`（实时）\| `local_record`（只有本地记录）\| `unavailable`（还没配置连接） |
| `workspace_id`、`me_name`、`multica_url`、`last_sync_at` | workspace、登录名、地址，以及最近一次同步的时间（成功或失败都会更新；成没成功看 `status` 和 `reason`） |
| `me_known`（0.4.1） | bool：App 有没有记下当前用户的 id。为 false 时，`agents[].mine` 和卡片上的 `agent.mine` 都是 null，表示「不知道」，不等于「不是我的」。0.4.0 之前建的连接没有记下这个 id；已连接时，后台在下一次同步里只读调用一次 `GET /api/me` 补上，用户不用重新登录 |
| `sync_interval_s`、`next_sync_at` | 用户设置的同步间隔，取值 10、30、60 或 300 秒，默认 30；以及后台下一次自动同步的预计时间。交出、取消、重跑、登录、「立即同步」和改设置都会让后台马上同步一次，不必等到 `next_sync_at` |
| `storage` | 令牌保存在哪里：`file`（本机文件，0600）\| `memory`（只在后台内存里，后台重启后要重新登录）\| null（还没连接）。取自 `connection.json` 里连接时记下的模式，只是一个码，不含令牌；连接抽屉用它默认选中当前值。MCP 进程读的是同一个字段，同样不读令牌文件 |

**同步设置**（设计稿 §6「同步」）：

- `GET /api/settings` 返回 `{sync_interval_s, allowed_sync_intervals_s, default_sync_interval_s}`。
- `POST /api/settings {sync_interval_s}` 修改间隔。
  - 不在 {10, 30, 60, 300} 里的值（包括字符串、布尔值、小数）一律返回 400 `invalid_sync_interval`。
  - 改完立即唤醒后台，新间隔马上生效。
  - 设置存在本地 SQLite 的 kv `settings` 里，重启后保留。这是纯本地设置，不写 Multica，写操作允许清单不变。
- 「数据过期」的判定从固定 300 秒改为 `max(300, 2 × 间隔 + 60)` 秒。选 300 秒间隔时上限是 660 秒，两次同步之间不会被误判为过期；10、30、60 秒间隔仍是 300 秒。

### 3.2 `counts`

`{by_status: {每个状态码: n}, needs_you: n, open: n, agents_total, agents_online}`。不是 live 时，`agents_*` 为 null，不拿旧数据充数。

### 3.3 `tasks[]`（任务卡片）

| 字段 | 含义 |
|---|---|
| `ref` | 任务的引用，即本地发起记录的 id。`correlation_id` 是同一个值 |
| `title`、`local_step_id`、`link` | 标题；本地步骤引用；`link` 是深链 `/apps/agent-space-multica?task=<ref>`，页面读 `?task=` 打开详情抽屉 |
| `description` | 交出时写的任务说明，存在本地表 `launch_details` 里，去掉首尾空白，最多 8000 字。0.4.0 之前发起的任务没有存说明，这一项为空串 |
| `truth` | `live`：卡片用的是新鲜的 Multica 数据；`local_record`：数据不是 live，只按本地记录给出能确定的状态（见 3.4） |
| `agent` | `{id, name, owner, shared, mine, runtime_kind}`，由后台从 agent 缓存合并进来，所以 App、Bot（MCP）和 Bot 仪表盘都能直接显示名字。`owner` 是 Multica 的 `owner_id`；`shared` 在 `visibility=workspace` 或共享名单非空时为 true；`mine` 表示 owner 是当前登录用户，定义见 3.7；`runtime_kind` 的推导见 3.8。数据不是 live 时卡片照样带名字：名字、owner、运行在哪属于身份信息，不算任务状态；顶层 `agents[]` 仍然为空。缓存里没有这个 agent 时，除 `id` 外都是 null |
| `launched_by` | 「由谁发起」（设计稿 §16 增补）：`{via, bot_slug, bot_name}`。`via` 取 `bot`：MCP `launch_task` 发起且记下了 Bot（本地表 `launch_owners`，规则见 §5）；`app`：App 页面通过 HTTP 调 `POST /api/launch` 发起（本地表 `app_launches`，只在新建时写，幂等重试不重复记）；`unknown`：MCP 发起但拿不到 slug，或者是这两张表出现之前的旧记录。`bot_slug` 只在 `bot` 时有值；`bot_name` 取自 `crew_agents` 的同一份缓存（`GET /api/members`，只含用户勾选过的 Bot），查不到时为 null，slug 照常给出。Bot 经队列调用的 `/api/launch` 不会被记成 `app` |
| `attempts[]` | 每次尝试一项（设计稿 §7.3「各次尝试的消息」）：`{task_id, attempt, status, failure_reason, started_at, completed_at, superseded_by, runtime_status, messages[{seq, type, summary, created_at}]}`。`messages` 是本地缓存的消息摘要（每条最多 160 字，不缓存全文），每次尝试最多给最近 20 条（`ATTEMPT_MESSAGES`）。后台只拉最新那次尝试的消息，所以较早的尝试只保留它还是最新时缓存下来的部分。数据不是 live 时为空数组。MCP `get_task` 的卡片里也有，和 board 一致 |
| `dismissed` | 用户对失败任务选了「不再处理」时为 true（见 3.6） |
| `status_code`、`stage`、`terminal` | 见 3.4。`stage` 是看板列：`handing_off` \| `running` \| `needs_confirm` \| `resumed` \| `ended` \| `unknown` |
| `attempt`、`max_attempts`、`started_at`、`updated_at`、`elapsed_s` | 最新一次尝试的次数和上限、开始时间、本地记录的更新时间（ISO）、从发起到现在的秒数 |
| `status_detail` | `{stage, status_code, reason_code, attempt, max_attempts, task_status, failure_reason, runtime_status}`。`task_status` 和 `failure_reason` 是 Multica 的原值。0.4.2 起去掉了 `launch_state`（它是交出阶段，不是任务状态） |
| `result` | 见 3.5 |
| `timeline[]` | `{node, state, at, note}` 依次是 `local` → `issue` → `dispatch` → `run`（每次尝试一个节点，带 `attempt`、`task_id`）→ `conclusion` → `resume`。`state` 取 `done`、`active`、`waiting`、`failed`、`skipped`、`unknown`；`run` 节点取 Multica 的任务状态，runtime 不在线时取 `stalled`；被替代的尝试 `note` 为 `superseded` |
| `actions[]` | 当前允许的操作：`confirm_result`、`cancel`、`rerun`、`dismiss`、`sync_now`。`dismiss` 只出现在还没选过「不再处理」的失败卡片上 |
| `needs_user[]` | 这张卡需要用户做的事。顶层 `needs_you` 就是所有卡的 `needs_user`，再加连接问题 |
| `multica` | `{issue_id, identifier, available, issue_url}`。`issue_url` 是 Multica 网页上这个 issue 的直链 `<网页地址>/<workspace slug>/issues/<identifier>`，没有 identifier 时用 issue UUID。依据 Multica v0.11.0 的 `apps/web/app/[workspaceSlug]/(dashboard)/issues/[id]/page.tsx` 和 `packages/views/issues/components/issue-detail-route.tsx`：这个路由两种都接受，identifier 是规范写法。网页地址或 slug 还不知道时为 null |
| `resumptions[]` | `{final_task_id, outcome, confirmed, local_ref, superseded}`；`get_task` 里还有 `files`（那一轮的文件，字段同 `result.files[]`），文件太多只列一部分时另有 `files_shown`，如 `40 of 220` |
| `chain[]` | 只在 MCP `get_task` 里有：每次尝试的详情和最近 3 条消息摘要 |

### 3.4 `status_code`（设计稿 §5）

| 码 | 什么时候 | 等你？ |
|---|---|---|
| `handing_off` | 本地已记账，正在建 issue、指派 | 否 |
| `queued` | 已指派，还没有任务，或任务是 queued/dispatched | 否 |
| `running` | 任务运行中，带 `attempt` | 否 |
| `retrying` | 上次失败但还有重试次数 | 否 |
| `stalled` | 任务 running，但 runtime 不在线 | 是：`decide_stalled` |
| `needs_confirm` | 已完成，结论已解析且绑定到这个任务。`reason_code` 按以下顺序取：`no_structured_result`（agent 完成了，有正文，但输出和它自己的评论里都没有 `ATTEMPT-RESULT` 行；正文作为 `result.summary`，优先取它的评论）→ `artifact_rejected`（有文件被拒收）→ `artifact_pending`（有文件还在下载）→ `commit_unverified`（自报了 commit，或 v1）→ `files_verified`（只交了文件，且全部核对通过）→ `text_only`（v2 结论行既没有文件也没有提交，只有文字结论）。除 `commit_unverified` 外都是 0.4.1 新增的。有 `ATTEMPT-RESULT` 行但格式不对时仍判 `failed`；完全没有正文时也仍判 `failed`（`conclusion_no_attempt_result`） | 是：`confirm_result` |
| `resumed` | 用户已确认，流程已接回（只一次） | 否 |
| `failed` | 重试用完、完成了但没有有效结论，或发起失败 | 是：`decide_failed`，直到用户重跑或选「不再处理」 |
| `cancelled` | 被取消、被替代，或取消后才完成 | 否 |
| `unreachable` | 数据不是 live，而且本地记录也定不下来（例如任务还没结束） | 由连接项 `reconnect` 提示 |

**断连时的取舍**：数据不是 live 时，卡片带 `truth: local_record`，只给出本地记录能确定的状态。

- 本地记录本身就能确定的：`handing_off`、`needs_confirm`、`resumed`，以及发起失败的 `failed`。
- 已经结束的任务（App 自己记下的终态决定 `decision` 不会再变，除非重跑）：照样显示为 `failed` 或 `cancelled`。
- 其余仍在进行、状态要靠 Multica 才知道的任务：显示 `unreachable`，不拿旧数据充当现状。

### 3.5 `result`

| 字段 | 含义 |
|---|---|
| `summary` | agent 的结论正文。先取任务输出（去掉最后一行 `ATTEMPT-RESULT`），没有时取 `source_task_id` 等于这个任务的最新 issue 评论。最多 1500 字，超出时 `truncated: true` |
| `summary_source` | `output` \| `issue_comment` \| null |
| `artifacts[]` | `{kind, value, checked}`，`kind` 取 `commit`、`branch`、`pr`、`multica_issue`。commit、branch、pr 是 agent 的自报，`checked: false`；`multica_issue` 是 Multica 自己的编号，`checked: true`。0.4.1 起，结论没写 commit 或 branch 时（schema 2 只交文件），对应的项不出现 |
| `files[]`（0.4.1） | agent 交回的产出文件，每项是 `{name, size, sha256, local_path, attachment_id, status, reason_code, href}`，见下表。没有文件时是 `[]`。这是本地记录，Multica 不是 live 时也照样显示 |
| `failure` | 只在 `failed`、`retrying`、`stalled` 时有值：`{reason_code, raw}` |
| `raw_ref` | `{issue_id, issue_identifier, task_id, comment_id, channel}` |
| `reason` | `summary` 为空的原因：`not_finished`、`multica_not_available`、`restricted`、`no_text`、`launch_failed` |

正文只在任务进入终态的那次 reflow 里，从已经读到的数据中截取，不多调用 Multica。存在 `tasks.conclusion.excerpt` 里，不改表结构。

**`result.files[]` 的字段（0.4.1）**：

| 字段 | 含义 |
|---|---|
| `name` | agent 在 `files[]` 里声明的文件名，原样保留。不在 `files[]` 里的附件，取它在 Multica 上的 `filename`。UI 要按文本转义显示 |
| `size` | 声明的字节数。未声明的附件取 Multica 的 `size_bytes` |
| `sha256` | 声明的 sha256（64 位小写 hex）。未声明的附件为 null |
| `local_path` | 只在 `downloaded` 时有值：本机绝对路径 `<App 数据目录>/artifacts/<task_id>/<清洗后的名字>`。同名时加 `-2`、`-3` 后缀，所以文件名部分可能和 `name` 不同 |
| `attachment_id` | 对应的 Multica 附件 id；没找到附件时为 null |
| `status` | `downloaded`：大小和 sha256 都与声明一致，已改名落盘。`rejected`：拒收，原因在 `reason_code`。`pending`：等待下载，或下载暂时失败、下次同步重试 |
| `reason_code` | `downloaded` 时为 null；其他状态的取值见 3.10 |
| `href` | 只在 `downloaded` 时有值：`/apps/agent-space-multica/api/artifacts/<task_id>/<文件名>`，经 Kiro Crew 网关反代到 App 后台的只读路由，不新开端口。返回 `application/octet-stream`，并带 `Content-Disposition: attachment` 和 `Content-Security-Policy: sandbox`。预览由 UI 用拿到的字节自己做，不要把它当成 HTML 页面打开 |

**下载流程**：任务进入终态，结论解析成功且可以接回时，App 从 `source_task_id` 等于这个任务的评论里找出 `attachments[]`，逐个和 `files[]` 比对。比对通过的先记为 `pending`，在同一轮同步末尾下载，每轮最多 8 个文件。下载时边写 `.part` 边算 sha256，大小和 sha256 都对上后才改名。网络或 5xx 这类临时失败保持 `pending`，连续 5 次后改为 `download_failed`。

### 3.6 `needs_you[]`

每项是 `{task_ref, task_id, title, kind, reason_code, primary_action, secondary_actions[]}`。

| kind | reason_code 示例 | primary_action | secondary_actions |
|---|---|---|---|
| `confirm_result` | `commit_unverified`、`files_verified`、`artifact_pending`、`artifact_rejected`、`no_structured_result`、`text_only` | `confirm_result` | `rerun` |
| `decide_stalled` | `runtime_offline_task_running` | `cancel` | `rerun`、`wait` |
| `decide_failed` | `runtime_reconnect_timeout`、`conclusion_no_attempt_result`、`create_issue_http_error`… | `rerun`（发起失败时是 `launch_again`） | `dismiss` |
| `reconnect`（`task_ref` 为 null） | `not_configured`、`not_connected`、`pat_unavailable`、`unauthorized`、`sync_stale`… | 前四种是 `sign_in`，其余是 `check_connection` | `sync_now` |

### 3.7 `agents[]`、`runtimes[]`、`links`（设计稿 §3 J7、§14；用户裁定：新建 agent 跳转 Multica 原生页面，不扩权）

| 字段 | 含义 |
|---|---|
| `agents[]` | `{id, name, owner, shared, mine, model, runtime{id, name, kind, status}, recent_task_ref, chat_url, settings_url}`。`recent_task_ref` 是最近一次交给这个 agent 的任务 ref，可以直接用于 `?task=` 深链，没有时为 null。`model` 是 agent 上设置的模型，没设时为 null。`chat_url` 是 Multica 原生 chat 页的链接，打开后已选中这个 agent，见 3.9。`settings_url` 是这个 agent 在 Multica 里的设置页（流程 B 第 B5 步），见下方核实结论第 5 条；网页地址或 slug 还不知道时为 null |
| `agents[].mine`（0.4.1 明确，UX_0.4.0 §5 第 12 条） | `owner_id == me_id`。conductor 定的口径：「我的」只指 owner 是我的 agent，workspace owner 或管理员身份不会把别人的 agent 算成「我的」。`me_id` 不知道时（`connection.me_known: false`）为 null；agent 没有 owner 时为 false。**两个 id 是同一种**，都是 Multica 的 user id，不是 member id。依据是 Multica v0.11.0（commit `cb190810`）：建表时 `agent.owner_id UUID REFERENCES "user"(id)`（`server/migrations/001_init.up.sql:46`）；建 agent 时 `OwnerID` 取请求的 `X-User-ID`（`server/internal/handler/agent.go:1483`、`1710`，`requestUserID` 在 `handler/handler.go:874`）；agent 响应里的 `owner_id` 来自这一列（`agent.go:136`、`237`）；`GET /api/me`（`router.go:1783`）返回 `userToResponse(user).ID`，也就是同一个 user 的 id（`handler/auth.go:498-516`、`104`）。Multica 自己判断 agent owner 时也是直接比较这两个值，`uuidToString(agent.OwnerID) == requestUserID(r)`（`agent.go:1876`、`2007`）。所以不用做映射 |
| `runtime.kind` | `ec2_runner` \| `personal_device` \| `agentcore` \| `unknown`。推导规则和源码依据见 3.8：先看原生字段，再看 `custom_name`、device name 上的命名约定，最后看其他线索 |
| `runtimes[]` | `{id, name, kind, status, last_seen_at, providers[], machine_id, new_agent_url}`，包括还没有 agent 的 runtime，供流程 A7「等待发现」和 B1 按类型分组。Multica v0.11.0 中，一个 daemon 给它能跑的每个执行端各注册一个 runtime（fixture 里每个 runtime 只有一个 `provider`，同一台机器的 runtime 共用 `daemon_id`）。所以 `providers[]` 列的是同一台机器上报的全部执行端 `{provider, runtime_id, status, launch_header}`，本 runtime 自己排第一；`machine_id` 就是 `daemon_id` |
| `capacity` | 设计稿 §14.1「容量」层：`{ec2_runner, personal_device, agentcore, unknown}`，每项是 `{online, total}`。按机器计数：同一个 `daemon_id` 只算一次，只要有一个 runtime 在线就算在线。不是 live 时为 null，不拿旧数据充数 |
| `integrations` | 首次引导用（设计稿 §16）：`{approve_at: "/apps/detail/agent-space-multica", items: {notifications, bot_wake, bot_dashboard}}`。`items` 每项是 `{status, at, permission}`，`status` 取值和含义：`ok`；`not_approved`（推送返回 403，权限还没在详情页批准）；`bot_not_selected`（叫醒返回 404，这个 Bot 没被勾选）；`rate_limited`；`error`；`unknown`（还没尝试过）；`unavailable`（没有通过校验的网关 origin）。状态取最近一次实际尝试的结果，不会因为某一轮没有尝试就清空 |
| `aws_layer` | 流程 A 第 A2 步（只读前置检查）要的字段：`{available, reason, region, bedrock_access, stacks, alternatives[]}`。0.4.0 不调用任何 AWS 接口，所以固定为 `available: false`、`reason: "not_in_this_version"`，`region`、`bedrock_access`、`stacks` 都是 null。`alternatives` 给出不需要 AWS 的那条路：`{kind: "personal_device", command: "multica daemon start"}`（设计稿 §15.2：个人电脑把 A2–A6 换成一条命令） |
| A7 等待发现 | 不新增字段，用 `runtimes[]`（`status`、`last_seen_at`、`created_at`、`providers[]`）和 `capacity`：界面轮询 board，看到新的 runtime id，或某类 `capacity.online` 增加，就是「已发现，在线」。后台不做任何自动重试写操作 |
| `links` | `{app, multica_agents, new_agent, new_agent_reason}`。`new_agent` 是 Multica 原生的新建页 `<网页地址>/<workspace slug>/agents/new`；每个 runtime 的 `new_agent_url` 再加上 `?runtime=<runtime id>` 预选这个 runtime。拼不出来时 `new_agent` 为 null，`new_agent_reason` 给出原因：`web_url_unknown` 或 `workspace_slug_unknown` |

**核实结论**（读的是 Multica v0.11.0 前端路由源码，仓库 `multica-ai/multica`，tag `v0.11.0`）：

1. **路径**：`/<workspace slug>/agents/new`。
   - 依据 `apps/web/app/[workspaceSlug]/(dashboard)/agents/new/page.tsx`，它渲染 `ChooseRuntimePage`。
   - 路径由 `packages/core/paths/paths.ts` 构造：`workspaceScoped(slug)` 生成前缀 `/${slug}`，`newAgent: () => \`${ws}/agents/new\``，`newAgentManual: () => \`${ws}/agents/new/manual\``。
2. **能用 URL 参数预选 runtime**：`?runtime=<runtime id>`。
   - `packages/views/agents/create/choose-runtime-page.tsx` 用 `navigation.searchParams.get("runtime")` 读取参数。
   - runtime 列表加载完以后，只要这个 id 在可选列表里，就执行一次 `setSelection({kind: "runtime", runtimeId})`。注释原话是「it preselects once the list can resolve it」。
   - 不在列表里的 id（例如没有权限，或已下线）会被忽略，页面照常打开，由用户自己选。
3. **另一个入口** `/<slug>/agents/new/manual?runtime=<id>` 会跳过选 runtime 那一步，直接进入填写表单（`manual-create-agent-page.tsx` 读同一个参数；没有 runtime 时会退回 `newAgent`）。App 统一给第一种（`links.new_agent` 和每个 runtime 的 `new_agent_url`），让用户在 Multica 里还能看到并确认 runtime 的选择。
4. **workspace slug**：用只读的 `GET /api/workspaces/{id}` 取得（`server/cmd/server/router.go` 第 1828 行起的 `r.Route("/api/workspaces", …)` 下的 `r.Get("/", h.GetWorkspace)`）。每次刷新 agent 缓存时取一次，存进 kv `workspace_meta`。
5. **agent 设置页**：`/<workspace slug>/agents/<agent id>?view=general`（2026-11-24 补核，同一 tag 的源码）。
   - 路由文件 `apps/web/app/[workspaceSlug]/(dashboard)/agents/[id]/page.tsx` 渲染 `AgentDetailPage`；路径由 `paths.ts` 的 `agentDetail: (id) => \`${ws}/agents/${encode(id)}\`` 构造。
   - `packages/views/agents/components/agent-detail-page.tsx` 的 `viewFromParams` 读 `?view=`（旧写法 `?tab=settings` 也映射成 `general`）。只要 `isAdvancedSection(view)` 为真，页面打开时就直接展开这一节设置，并把 `view` 写回地址栏。
   - `general` 在 `packages/views/agents/components/agent-advanced-settings.tsx` 的 `SETTINGS_SECTIONS` 里（`{ id: "general", labelKey: "general" }`），是页面上「设置」按钮 `openAdvanced("general")` 打开的同一节。`paths.ts` 自己的 `agentConversationStarters` 也用 `?view=general&focus=…`，说明这个参数是页面认的写法。
   - 没有编辑权限的用户（`useAgentPermissions` 的 `canEdit` 为 false）打开后只能看不能改；私有 agent 用户看不到时，页面显示 `no_access`。App 只给链接，不调用任何改 agent 的接口。
   - App 生成：`settings_url = <links.multica_agents>/<agent id 编码>?view=general`。

网页地址的来源：网页登录时记下浏览器登录用的 `app_url`；粘贴令牌连接时可以在 body 里附带可选的 `web_url`；两者都没有时，用 API 地址代替（自建部署网页常在另一个端口，这时链接可能不对，界面应提示用户用网页登录重连一次）。

写操作允许清单不变：App 不调用任何创建 agent 的接口，新增的只是一个读接口 `GET /api/workspaces/{id}`。0.4.0 也不调用任何 AWS 或 CloudFormation 接口：容量层（设计稿 §14.1、§15.2 的流程 A）只读 Multica 已经发现的 runtime，「准备运行环境」留到之后的版本。单测会断言 `POST /api/agents` 仍被 `check_write` 拒绝，并且整个流程中没有发出过 agent 相关的写请求。

### 3.8 在 Multica 里看出 agent 跑在哪：源码核实与推荐方案（设计稿 §15.5）

这一节只读了 Multica v0.11.0 源码（`multica-ai/multica`，tag `v0.11.0`）和本仓已有的数据；没有改 Multica，也没有调用任何写接口改动现有 runtime。

**结论 1：runtime 没有原生的 kind、labels 或 tags 字段。** 有的只是下面这些：

| 字段 | 定义 | 怎么设置 | 网页上显示在哪 |
|---|---|---|---|
| `name` | `agent_runtime.name`（migration `004_agent_runtime_loop.up.sql`）。每次注册都会被覆盖（`server/pkg/db/queries/runtime.sql`：`name = EXCLUDED.name`） | daemon 生成，见结论 2 | 新建 agent 的 runtime 选择器：括号里的部分是机器标题，括号前是行标签（`packages/views/runtimes/components/runtime-machines.ts`：`splitRuntimeName`，正则 `^(.+?)\s+\(([^)]+)\)$`） |
| `device_info` | 服务端拼成 `"<device_name> · <version>"`（`server/internal/handler/daemon.go`，约第 799–804 行） | 跟着 device name 走 | runtime 详情页的「Device」（`runtime-detail.tsx`：`parseDeviceInfo`）；选择器副标题里和标题相同的部分会被过滤掉 |
| `custom_name` | migration 145 | 只能用 `PATCH /api/runtimes/{id}`（`{custom_name, apply_to_machine}`）或 `multica runtime rename <id> <name> [--machine]`，需要 owner 或 workspace 管理员；daemon 启动参数设不了 | 网页处处优先显示它（`packages/core/runtimes/display.ts`：`custom ? custom : runtime.name`）；一台机器上所有 runtime 的 `custom_name` 相同时，它也成为机器标题 |
| `metadata` | 服务端每次注册都整体替换，键固定为 `{version, cli_version, launched_by, capabilities}`（`handler/daemon.go`，约第 813–818 行），daemon 加不了别的键 | `launched_by` 来自环境变量 `MULTICA_LAUNCHED_BY`（`server/cmd/multica/cmd_daemon.go`，约第 1140 行） | 网页只认 `launched_by == "desktop"`，其他值都不显示 |
| `launch_header` | 不存库，由 provider 现算（`handler/runtime.go` 第 76 行） | 设不了 | — |
| `runtime_mode` | 只有 `local` 和 `cloud` | — | 决定 runtime 落在选择器的哪一组，**不能**挪来做类型标记 |

agent 有 `description`，但它是每个 agent 自己的说明，和 runtime 跑在哪无关。

**结论 2：`Claude (lb2-rt-main)` 里括号中的部分是 daemon 的 device name。**

- 生成方式：`fmt.Sprintf("%s (%s)", displayName, d.cfg.DeviceName)`（`server/internal/daemon/daemon.go` 第 2912 行，自定义 profile 是第 3243 行；我已亲自抽查）。
- device name 按以下顺序取值：
  1. `multica daemon start --device-name <名字>`（`cmd_daemon.go` 第 102 行，flag 说明是「Human-readable device name (env: MULTICA_DAEMON_DEVICE_NAME)」）；
  2. 环境变量 `MULTICA_DAEMON_DEVICE_NAME`；
  3. `~/.multica[/profiles/<p>]/config.json` 里的 `device_name`；
  4. 都没有时用 `os.Hostname()`。
- `--runtime-name` / `MULTICA_AGENT_RUNTIME_NAME` 在 v0.11.0 里能传进去，但注册时没有代码读它，所以不起作用。
- 本仓已有数据里的 `lb2-rt-main`、`lb2-rt-sweep`、`p0-control-plane` 都是主机名或手设的 device name，不带任何类型前缀。所以它们在 App 里会显示为 `unknown`，这是如实的结果。

**结论 3：推荐方案。**

1. **首选：由 IaC 在启动 daemon 时把类型写进 device name。**
   - 例如 `multica daemon start --device-name ec2-<host>`，或在 systemd unit / 容器里设置 `MULTICA_DAEMON_DEVICE_NAME=agentcore-<id>`；个人电脑用 `device-<user>`。
   - 网页选择器的机器标题和每个 runtime 名（`Claude (ec2-lb2-rt-main)`）都会直接带出这个前缀。
   - daemon 每次注册都会重发 device name，所以不会被冲掉。
   - 取值不要包含 `)` 和 ` · `：Multica 用这两个字符切分 `name` 和 `device_info`。所以设计稿 §15.5 原先写的 `ec2 · <name>` 要改成 `ec2-<name>`（也可以写成 `[ec2] <name>`）。
2. **可选：`multica runtime rename <id> "<名字>" --machine` 设置 `custom_name`。** 网页会优先显示它，但需要登录态的写操作，而且用户可以随时改掉，只适合当「好看一点的标签」。App 不做这一步（不扩权）。
3. **补充线索：`MULTICA_LAUNCHED_BY=<kind>`（不要用 `desktop`）。** 值会进 `metadata.launched_by`，网页不显示，但 App 能读到。源码没有保证 `desktop` 以外的值将来不会被赋予含义。

**App 侧的推导**（`agent_tools.runtime_kind_and_source`，结果同时给出 `kind` 和 `kind_source`），依次检查：

1. 原生 `kind` 字段，`kind_source: native`。v0.11.0 没有这个字段，留着是为了以后的版本。
2. `custom_name` 上的前缀，`custom_name`。
3. device name 上的前缀，`device_name`：先取 `name` 括号里的部分，没有时取 `device_info` 中 ` · ` 之前的部分。
4. 其他线索，依次是 `metadata.launched_by`（`launched_by`）和整个 `name`（`name`）。
5. 都没有时为 `unknown`，`kind_source: none`。

前缀的写法：`ec2` / `agentcore` / `device` 后面紧跟 `-` `_` ` ` `:` `/` `·` `.` 之一，或写成 `[ec2] …`，或整个值就是这个词（这是给 `launched_by` 用的）。只有前缀算数：`my-ec2box`、`devicefarm` 这类名字仍然是 `unknown`，不做猜测。`runtimes[]` 每项新增 `kind_source` 和 `device_name` 两个字段。runtime 缓存多存 `device_info` 和 `metadata.launched_by`。单测覆盖了以上每一级，以及不该命中的反例。

### 3.9 对话入口与模型调用信息（设计稿 §17）

依据：只读 Multica v0.11.0 源码和本机 Kiro Crew 0.13.1；没有调用 AWS，也没有调用 Multica 的写接口。

**① 在 Multica 中对话：`agents[].chat_url`**

- **路由**：`apps/web/app/[workspaceSlug]/(dashboard)/chat/page.tsx`，路径由 `packages/core/paths/paths.ts` 第 76–80 行构造：`chat()` 为 `${ws}/chat`，`chatWithAgent(id)` 为 `${ws}/chat?agent=<id>`，`chatSession(id)` 为 `${ws}/chat?session=<id>`（这几行已抽查）。
- **`?agent=` 的作用**：`packages/views/chat/chat-page.tsx` 用 `searchParams.get("agent")` 读取参数，新开一个绑定到该 agent 的会话草稿，然后把参数从地址栏里去掉。它**不会发出任何消息**。用户没有这个 agent 的访问权限时，页面提示 `agent_link_no_access`。
- **App 生成的链接**：`chat_url = <网页地址>/<slug>/chat?agent=<agent id>`，同时提供 `links.multica_chat = <网页地址>/<slug>/chat`。网页地址或 slug 还不知道时为 null。

**① 评估：Multica 有没有稳定的 chat 消息 API**（只写结论，0.4.0 不做内嵌）

- **接口**：有，位于常规的 `/api/chat/sessions` 和 `/api/chat/sessions/{id}/messages` 等（`server/cmd/server/router.go` 第 2629–2682 行）。它们和 `/api/issues` 在同一个认证组：PAT 加 workspace 成员校验。
- **稳定性**：这些路由没有 feature flag 或 beta 标记，但也不在带版本号的公开 API（`publicapiv1`）里，**不承诺稳定**。消息流靠通用的 `/ws`，没有单独的流式接口。
- **副作用**：`POST .../messages`（`handler/chat.go` 约第 950 行）会**排一个 agent 任务**，原话是「sending a message enqueues a run」。所以内嵌发消息就等于新增一种写 Multica 的操作，得改写操作允许清单，并走边界裁定（设计稿 §17.1）。
- **建议**：0.4.0 保持深链，不内嵌。
- **未核实**：用 PAT 调用这些接口时，有没有额外的身份限制（`resolveActor`）。

**② 打开 Crew 对话：`permissions.chatLaunch` 与 `crew_agents[]`**

- **`chatLaunch` 声明**：`app.json` 按官方字段写了 `permissions.chatLaunch: {keyPrefix: "agent-space-multica-", agents: ["kirocrew"], memoryModes: ["persistent"]}`，供 UI 用 `useChatLauncher().createChat` 开一个 Crew 对话。**0.6.0 起删掉了这个声明**：App 一直没有调用 `createChat`，打开对话用的是不需要授权的 `openChat`。
  - **本机 0.13.1 还没实现这个权限**：后端源码里没有 `chatLaunch` / `app_chat_launch_refused`，`AppManifest` 解析后也不包含它，只有前端 SDK 类型里有 `chatLaunch`。
  - 所以在这台机器上，这个声明只是为以后的版本准备（`validate()` 不报错）。UI 目前应当先检查 `createChat` 是否存在，再决定用不用（官方建议）。
- **`crew_agents[]`**：`{id, name, status, open_chat_ref{kind: "member_thread", slot_key: "member-<slug>"}}`。
  - **来源**：后台每 300 秒用 App token 调一次 `GET /api/members`（官方 `permissions.bots` 的 `read` 范围，本机 0.13.1 的 `Permissions` 里有 `bots`）。返回的只有用户在详情页「Bots this app can reach」里勾选的 Bot。
  - **权限**：`app.json` 的 `permissions.bots` 改为 `["read", "wake"]`。
  - **打开方式**：UI 用 `openChat({slotKey: open_chat_ref.slot_key})` 打开这个 Bot 的固定对话线程。App 只负责打开，不代发消息。这样能不能打开别人的 member 线程，**待实测**。
  - **状态**：显示在 `integrations.items.crew_bots` 里。没批准时为 `not_approved`，这时 `crew_agents` 为空。

**③ `runtimes[].model`：`{provider, model_id, auth, last_invoke_ok, checked_at, last_failure_reason}`**

| 字段 | 0.4.0 从哪来 | 依据 |
|---|---|---|
| `provider` | runtime 的 `provider`，例如 `claude`、`kiro` | runtime 记录 |
| `model_id` | 绑在这个 runtime 上的 agent 的 `model`：都一样时取该值；都没设时为 `default`（由执行端 CLI 自己决定）；不一致或没有 agent 时为 null | agent 记录带 `model`（`handler/agent.go`、`packages/core/types/agent.ts`）。runtime 本身不记录模型 |
| `auth` | 取值范围是 `iam_role` \| `api_key_secret` \| `local_login` \| `unknown`，0.4.0 固定为 `unknown` | v0.11.0 的 runtime 和 daemon 注册信息（`handler/daemon.go`）都没有记录调用方式（IAM 角色、API Key、本机登录）。0.4.0 不调用 AWS，所以得不出这个值。要等 AWS 增强层或 runtime 自己上报 |
| `last_invoke_ok` | 本 App 自己在这个 runtime 上最近一个结束的任务：`completed` 为 true；失败原因属于模型调用类为 false（`agent_error.provider_auth_or_access`、`missing_config`、`model_not_found_or_unavailable`、`provider_quota_limit`）；其他失败（例如 `runtime_offline`）说明不了模型能不能调用，为 null；没有任务时也为 null | `server/pkg/taskfailure/failure.go` 里的失败原因列表 |
| `checked_at` / `last_failure_reason` | 上面那个任务的 `completed_at`，以及为 false 时对应的失败原因 | 同上 |

Multica 有按需拉取可用模型列表的接口（`POST /api/runtimes/{id}/models`），但 0.4.0 不调用：它要触发 daemon 那边执行，结果也要轮询。agent 的 `custom_env` 在读接口里本来就被隐去，App 不读，也不缓存。

### 3.10 `failure_reason` 和 `reason_code` 的取值（UX_0.4.0 §5 第 3 条）

**① Multica 的 `failure_reason`**：出现在 `status_detail.failure_reason`、`attempts[].failure_reason`、`timeline` 里 `run` 节点的 `note`，以及 `result.failure.reason_code`（有值时优先用它）。下面是 v0.11.0 `server/pkg/taskfailure/failure.go` 里 `allReasons` 的值，原样透传，App 不改名。下表共 30 个，与 App 代码（`ui/src/copy.ts` 的 `failure` 表）一一对应（0.4.2 更正：原先写的「31 个」有误，以代码为准）：

| 分组 | 取值 |
|---|---|
| 平台、调度一侧（不是 agent 的问题） | `queued_expired`、`runtime_offline`、`runtime_access_revoked`、`runtime_reconnect_timeout`、`runtime_recovery`、`timeout`、`cleanup_unconfirmed`、`cleanup_blocked`、`iteration_limit`、`agent_blocked`、`api_invalid_request`、`skill_bundle_unavailable`、`runtime_cli_timeout`、`environment_prepare_failed`、`invalid_task_identity`、`runtime_access_denied` |
| 模型服务（provider） | `agent_error.provider_auth_or_access`、`agent_error.provider_quota_limit`、`agent_error.provider_capacity_or_rate_limit`、`agent_error.provider_server_error`、`agent_error.provider_network` |
| agent 进程、执行端 | `agent_error.process_failure`、`agent_error.empty_or_unparseable_output`、`agent_error.agent_timeout`、`agent_error.context_overflow`、`agent_error.missing_config`、`agent_error.model_not_found_or_unavailable`、`agent_error.runtime_version_unsupported`、`agent_error.runtime_missing_executable` |
| 兜底 | `agent_error.unknown` |

Multica 的 `agent_error.*` 都带前缀 `agent_error.`，没有单独的 `agent_error`。UI 列表里假设的 `max_attempts_exceeded` 在 v0.11.0 里不存在：重试用完时，最后一次尝试自己的原因就是最终原因。旧数据或更新的版本可能出现表外的值，UI 应按「Multica 报告失败（原值）」显示。

**② App 自己的码**：在没有 Multica 原因时出现在 `status_detail.reason_code`、`result.failure.reason_code`、`needs_you[].reason_code`：

| 来源 | 取值 |
|---|---|
| 状态推导（`status_of`） | `runtime_offline_task_running`（stalled）、`commit_unverified`（needs_confirm）、`no_task_yet`、`queued`、`dispatched`、`may_auto_retry`、`task_active`、`unknown_status`、`active_task_<状态>`、`cancelled`、`completed_after_cancel`、`superseded`、`failed_record_only`、`not_terminal`、`launch_failed` |
| 结论解析（`conclusion.py`），在 `result.failure.reason_code` 里不带前缀，在 `reason_code` 里带 `conclusion_` 前缀 | `no_attempt_result`、`line_too_long`、`invalid_json`、`unknown_schema_version`（0.4.1 起 1 和 2 都认；v2 只必填 `attempt_id`，`fencing_token` 和 `epoch` 可以省略，写了就必须是整数）、`missing_fields`、`invalid_field`、`no_sha`、`attempt_id_mismatch`；0.4.1 新增 `invalid_files`（`files` 不是最多 16 项的数组，或某项的 name、sha256、size 格式不对，或有重名） |
| 产出文件（0.4.1），在 `result.files[].reason_code` 里；只要有一个文件被拒收，任务就是 `needs_confirm` / `artifact_rejected` | 比对阶段（不下载）：`name_has_path`（名字里有 `/`、`\`，或者就是 `.`、`..`）、`too_large`（超过 100 MiB）、`attachment_missing`、`attachment_wrong_task`（附件所在评论的 `source_task_id` 不是这个任务）、`uploader_not_agent`、`uploader_mismatch`（`uploader_id` 不是这个任务的 agent）、`size_mismatch`（Multica 记的 `size_bytes` 与声明不符）、`attachment_not_declared`（这个任务的评论上有附件，但不在 `files[]` 里）。下载阶段：`size_mismatch`、`sha256_mismatch`、`too_large`、`redirect_not_https`、`redirect_not_allowed`（跳到别的主机上的私网、回环或链路本地地址）、`redirect_without_location`、`too_many_redirects`、`download_http_<状态码>`、`download_failed`（临时失败连续 5 次）、`invalid_id`、`invalid_task_id` |
| 交出失败（`launch.error`），`create_issue_` 或 `assign_` 加上 Multica 客户端码 | 客户端码：`multica_rest_unreachable`、`unauthorized`、`forbidden`、`duplicate_title`、`http_error`、`invalid_json`、`invalid_issue_response`、`invalid_id`、`response_too_large`；另有 `create_outcome_unknown`（后台在上传附件或建 issue 途中退出，或建 issue 的请求发出后结果不明：记为失败、不重发，先到 Multica 看 issue 有没有建出来）和 `launch_interrupted_before_issue`（0.7.0：交出的进程还活着，但上传附件时它的记录超过 2 分钟没有更新，被另一个进程判为中断；建 issue 的请求没有发出，可以直接重新交出） |

## 4. MCP 工具（设计稿 §11 清单）与 skill（设计稿 §10）

server `agent-space`，在 `app.json` 的 `mcpServers` 里声明：`python3 backend/mcp_server.py`，并设置 `x-kirocrew-session-label: true`。skill 是 `skills/agent-space-tasks`，key 为 `agent-space-multica/agent-space-tasks`。第三方 App 的工具每次调用都要用户批准。

| 工具 | 作用 | 走哪条路 |
|---|---|---|
| `list_agents` | 实时读取，返回 `{agents[], runtimes[], capacity, links}`，结构与 board 相同（单测断言两边完全一致），包含新建 agent 的原生链接 | 排队 → `GET /api/agents` |
| `launch_task(title, agent_id, description?, idempotency_key?, local_step_id?, bot_slug?, user_confirmed?)` | 交出一步，分两步走（conductor 裁定：交出会在 Multica 建 issue 并占用云上算力，不能只靠 Kiro Crew 的逐次审批卡，因为用户开了自动批准后那张卡就没有了）。**第一次不带 `user_confirmed`**：只返回 `user_confirmation_required` 和 `preview`，什么都不排队、不发送。`preview` 是 `{workspace_id, multica_url, signed_in_as, agent{id, name, known, model, runtime}, title, description, will_happen[], connection}`，`will_happen` 依次是 `record_locally`、`create_multica_issue`、`assign_to_agent`、`agent_runs_on_its_runtime`。Bot 把预览给用户看，用 `[OPTIONS:]` 让用户确认。**第二次带上同样的参数和 `user_confirmed: true`** 才真正交出，返回 `ref`、`link` 和任务卡片。两次调用的 `idempotency_key` 相同，所以重试也不会建第二个 issue。App 页面直接调用 `POST /api/launch` 时，成功的返回里也带 `ref`（等于 `correlation_id`）和 `link`，UI 交出后可以直接打开新任务 | 排队 → `POST /api/launch` |
| `list_tasks(open_only?, limit?, offset?)` | 卡片列表加 `counts`，内容和 `GET /api/board` 的 `tasks` 相同（有单测断言）；放不下时每张卡缩短，`shortened` 和 `not_listed` 写明少了什么。翻页按位置算，中途有任务变了就会漏，所以 `offset` 大于 0 的每一页都带 `page_note`：有变化就从 `offset=0` 重新列 | 读缓存 |
| `get_task(ref \| task_id \| issue_identifier, history_offset?)` | 一张卡片（带 `chain`）、`next` 建议；还没终态时附 `watch` 建议（不要循环轮询）；轮次太多时先给最近几轮，更早的用 `history_offset` 看，一直能到第 1 轮；`shortened.shown` 写明每个字段给了多少 | 读缓存 |
| `list_needs_user()` | 等用户处理的事，让 Bot 主动提醒；放不下时 `not_listed` 写明还有几件，用 `list_tasks(open_only=true)` 看 | 读缓存 |
| `confirm_result(ref, local_ref, user_confirmed, final_task_id?)` | 用户接受结果后确认一次；第二次返回 `already_acked` | 排队 → `POST /api/resumptions/ack` |
| `dismiss_task(ref, user_confirmed)` | 「不再处理」：只对 `failed` 任务生效，在本地记一笔（`dismissals` 表），不写 Multica。之后任务从 `needs_you` 移除，卡片留在「已结束」列，`dismissed: true`；重复调用返回 `already_dismissed`；对其他状态返回 `not_dismissable`。conductor 增补，不在设计稿 §11 的 8 个工具里 | 排队 → `POST /api/dismiss` |
| `cancel_task(ref \| task_id, user_confirmed)` | 取消；只给 ref 时，从卡片的 `result.raw_ref.task_id` 找到对应任务 | 排队 → `POST /api/tasks/{id}/cancel` |
| `rerun_task(ref \| task_id, user_confirmed)` | 重跑；任务还在跑就先取消 | 排队 → `POST /api/tasks/{id}/rerun` |

`user_confirmed` 不是 `true`（没传或传 false）时，工具返回 `user_confirmation_required`，一个请求都不发。工具不会替用户确认。skill 要求 Bot：只在用户同意后才传 `true`；用 `[OPTIONS: 确认并接回 | 重跑 | 先不处理]` 让用户点选；被叫醒时用 `get_task(ref)` 读详情；只恢复一次。

```text
→ launch_task {"title": "为 P1 写回归测试", "description": "完成标准：新增测试全绿", "agent_id": "0000001a-…"}
← {"ok": false, "error": "user_confirmation_required", "preview": {"workspace_id": "ws-1", "signed_in_as": "Wen",
   "agent": {"name": "coder", "runtime": {"kind": "ec2_runner", "status": "online", …}, …}, "title": "为 P1 写回归测试",
   "description": "完成标准：新增测试全绿", "will_happen": ["record_locally", "create_multica_issue", "assign_to_agent", "agent_runs_on_its_runtime"]},
   "hint": "Nothing was sent. Show the user this preview … end with [OPTIONS: ...] …"}
   （Bot 把预览给用户，并附上 [OPTIONS: 确认交出 | 先不交出]；用户点了确认之后，才发下面这一次）

→ launch_task {"title": "为 P1 写回归测试", "description": "完成标准：新增测试全绿", "agent_id": "0000001a-…", "user_confirmed": true}
← {"ok": true, "ref": "9f0c…", "link": "/apps/agent-space-multica?task=9f0c…", "duplicate": false, "state": "assigned",
   "task": {"status_code": "unreachable", …}, "next": "Tell the user it was handed off (title, agent, link). …"}
   （刚交出时还没同步，Multica 的数据暂不显示，所以是 unreachable；下一次 reflow 后变为 queued 或 running）

→ get_task {"ref": "9f0c…"}
← {"ok": true, "task": {"status_code": "needs_confirm", "result": {"summary": "P0 stub completed task.",
   "artifacts": [{"kind": "commit", "value": "25901a69…", "checked": false}, …]}, "needs_user": [{"kind": "confirm_result", …}], …},
   "next": "Result is back. Show the user result.summary and result.artifacts (the commit is NOT verified). Only after the user agrees, call confirm_result with user_confirmed=true, then continue your step ONCE."}

→ confirm_result {"ref": "9f0c…", "local_ref": "commit:abc123"}
← {"ok": false, "error": "user_confirmation_required", "hint": "…Nothing was done."}

→ confirm_result {"ref": "9f0c…", "local_ref": "commit:abc123", "user_confirmed": true}
← {"ok": true, "already_acked": false, "local_ref": "commit:abc123"}
```

和之前要求的差异，以设计稿为准：

- `get_task_status` 改名为 `get_task`。
- `ack_resumption` 改名为 `confirm_result`。
- `wait_or_watch` 取消，跟进建议放进 `get_task` 的 `watch` 字段。
- 参数统一用 `ref`。

## 5. 跟进提醒：铃铛通知、叫醒 Bot、Bot 仪表盘（设计稿 §16）

后台在每轮同步后、以及每次执行完排队请求后运行 `BotRecords.run`。这一步只有在网关 origin 通过 HMAC 校验时才运行；任何失败都只记进 kv，不会打断同步。

| 动作 | 何时 | 内容 | 需要用户批准的权限 |
|---|---|---|---|
| 铃铛通知 | `needs_you` 新增一项（同一项只响一次；处理掉以后如果再次需要，会再响） | channel `needs-you`；标题是任务标题；正文中英各一句；`url` 是 `/apps/agent-space-multica?task=<ref>`，连接问题指向 App 首页 | `notifications.channels`（随安装生效） |
| 叫醒 Bot | 发起它的 Bot 的任务进入 `needs_confirm`、`stalled` 或 `failed`（每个状态叫一次） | `POST /api/members/<slug>/wake`，body 只有 `{"ref": "<ref>"}` | `permissions.api: /api/members` + `permissions.bots: ["wake"]`，用户还要在 App 详情页勾选这个 Bot。没勾选时返回 404，后台 1 小时后再试 |
| Bot 仪表盘 | 每个 Bot 的摘要有变化时；不变的每 600 秒补发一次 | `POST /api/member-records/<slug>`，`type` 为 `tasks`，网关存成 `agent_space_multica__tasks`；每行带 `status_code`、`stage`、`needs`、前 160 字的结论 | `/api/member-records/*` |

**任务记在哪个 Bot 名下**：只有通过 MCP `launch_task` 发起的任务才会记下发起的 Bot。

- 优先用传入的 `bot_slug`；没传时，如果会话 label 是 Bot 自己的线程 `member-<slug>`，就取其中的 slug。
- 0.4.2：Kiro Crew 只给 MCP 进程一个 `KIROCREW_SESSION_LABEL`（会话 key）。在 dashboard 对话里它是 `dashboard:chat-<n>-<ts>`，不含 Bot，所以 skill 要求 Bot 两次调用都显式传 `bot_slug`；没有 slug 时预览和结果都带 `warnings: ["bot_slug_unknown"]`。`bot_slug` 不参与幂等键，同样的参数补上 `bot_slug` 再调一次，会给已有的任务补记归属（0.4.2 起）。
- 记录存在 `launch_owners` 表里，只在后台执行这条排队的发起请求时写入。
- **从 App 页面发起的任务（`POST /api/launch`）不记 Bot 归属，所以不会叫醒任何 Bot**，但照样响铃（有测试）。它只在 `app_launches` 表里记一笔，供卡片上的 `launched_by.via = "app"` 使用；这张表不参与叫醒和仪表盘。
- MCP 发起但拿不到 slug 时同样不记归属：任务照常运行，只是没有叫醒和仪表盘，卡片上是 `launched_by.via = "unknown"`。

**挂仪表盘**（属于设计稿 0.4.x 的内容，现在已能用）：

1. 把 App 里的 `dashboard/panel-templates/agent-space-tasks/` 复制到 Kiro Crew 数据目录（`KIROCREW_HOME`，默认是用户主目录下的 `.kiro/crew`）里的 `panel-templates/`。
2. 让 Bot 调用 `dashboard_templates`（query 填 `agent-space`），再调用 `dashboard_apply(template_id="agent-space-tasks")`。

模板 version 2 已用官方 `load_template` 校验通过。

**首次使用**：用户要在 App 详情页（`/apps/detail/agent-space-multica`）一次性完成两件事：

1. 批准 0.4.0 新增的权限，包括通知通道 `notifications.channels`、`/api/member-records/*`、`/api/members` 和 `permissions.bots: ["wake"]`；
2. 在「Bots this app can reach」里勾选允许叫醒的 Bot。

这一步写进首次引导（设计稿 §16），由 UI 实现。后台通过 board 的 `integrations` 告诉 UI 哪一项还没批准（`not_approved`）、哪个 Bot 没勾选（`bot_not_selected`），引导可以据此只提示还缺的那一项。

## 5a. 边界自检（设计稿 §15.1 边界表，逐条对照 §15.4 的 5 个问题）

五个问题：

- ①改了什么、改在哪个组件，是否在它的「负责」列里；
- ②是否触碰任何组件的「绝不做」；
- ③写 AWS 或写 Multica 的那一步，用户是否明确确认过；
- ④状态是否由 App 后台统一推导；
- ⑤凭证是否只在表中写明的位置。

| 0.4.0 新接口 / 工具 | ① 组件 · 负责列 | ② 绝不做 | ③ 写操作与确认 | ④ 统一推导 | ⑤ 凭证 |
|---|---|---|---|---|---|
| `GET /api/board` | App 后台 · 跟进、三处共用的状态推导 | 不碰。只读本地 SQLite 缓存 | 无写操作 | 是，`agent_tools.board()` 是唯一的推导 | 不含 PAT（有测试） |
| `GET /api/agents`（结构扩展） | App 后台 · 连接 Multica（读） | 不碰。不建 agent，只读 `/api/agents`、`/api/runtimes` | 无写操作 | 是，与 board 用同一个 `directory()` | PAT 只在后台进程 |
| `GET /api/workspaces/{id}`（新增的 Multica 读调用） | App 后台 · 连接 Multica | 不碰。只读 slug | 无写操作；写操作允许清单不变 | — | 同上 |
| `links.new_agent` / `new_agent_url` | App（给链接）→ Multica 原生页面（定义 agent） | 不碰。App 不调用创建 agent 的接口，由用户在 Multica 里提交 | 写操作在 Multica 原生页面，由用户自己提交 | — | 链接里没有凭证 |
| `aws_layer`、`capacity`、`runtimes[].providers` | App · AWS 增强层的「发现」部分（只读）；runtime 的发现由 Multica 原生完成 | 不碰。0.4.0 不调用 AWS 或 CFN（有测试扫描后台源码） | 无 | 是 | 无 AWS 凭证参与 |
| MCP `launch_task` | Bot 调 App 的工具 → App 后台交出 | 不碰。只建 issue 并指派，不发评论、不改状态 | 写 Multica：第一次调用只返回预览，不发任何请求；用户看过预览并确认后，Bot 才带 `user_confirmed: true` 再调用一次（有测试：第一次调用后没有建 issue，排队表也是空的）。这一步不依赖 Kiro Crew 的审批卡，所以用户开了自动批准也照样要确认（conductor 裁定） | 是 | Bot 不持有 PAT；MCP 进程不读 PAT（有测试） |
| MCP `confirm_result` / `cancel_task` / `rerun_task` | Bot → App 后台 · 接回、取消、重跑 | 不碰。cancel、rerun 都在写操作允许清单内，不改状态字段 | 必须由用户同意后，Bot 显式传 `user_confirmed: true`，否则一个请求都不发（有测试）；另外还有 Kiro Crew 的审批卡 | 是 | 同上 |
| 「不再处理」`dismiss_task` / `POST /api/dismiss` | App 后台 · 本地记录 | 不碰。只写本地 `dismissals` 表，不写 Multica，不改任务状态（有测试断言没有 Multica 写请求） | MCP 工具和页面路由都要求 `user_confirmed: true`，缺了就返回 `user_confirmation_required` | 是，状态码仍是 `failed`，只影响 `needs_you` | 无凭证参与 |
| MCP `list_agents` / `list_tasks` / `get_task` / `list_needs_user` | Bot → App · 查状态、提醒你 | 不碰 | 无写操作（`list_agents` 经队列读取） | 是，和 board 完全一致（有测试） | 同上 |
| `agent_requests` 队列 | App 后台的内部机制 | 不碰。只能映射到 6 个允许的路由，登录、连接路由到不了 | 不新增写种类，每个请求仍走上面各行的确认规则 | — | 队列里没有 PAT（有测试） |
| 页面上的取消、重跑（HTTP 路由不变） | App 页面 → 后台 | 不碰 | 确认步骤由 UI 提供（设计稿 §7「需要用户同意的动作都有确认步骤」）；后台路由本身没有确认参数，与 0.3.0 相同 | 是 | 同上 |
| 铃铛通知 | App → Kiro Crew 通知（写 Kiro Crew，不写 Multica 或 AWS） | 不碰 | 用户安装时批准 `notifications.channels` | 是，来自 `needs_you` | 用 App token，只在后台内存里 |
| 叫醒 Bot | App → Kiro Crew → Bot（只传 ref） | 不碰。Bot 再用工具读详情，不直连 Multica。只叫醒发起这个任务的 Bot；从 App 页面发起的任务不叫醒任何 Bot | 用户在 App 详情页批准 `bots: ["wake"]`，并勾选允许叫醒的 Bot；没勾选时后台退避，不会反复重试 | 是 | 同上；body 里只有 ref |
| board `integrations` | App 后台 · 首次引导要的状态 | 不碰。只读后台自己记下的推送结果 | 无写操作 | — | 不含 token |
| `agents[].settings_url` | App 给链接 → Multica 原生 agent 设置页 | 不碰。App 不调用改 agent 的接口；改设置由用户在 Multica 里自己提交，没有权限的用户只能看 | 无写操作 | — | 链接里没有凭证 |
| `tasks[].launched_by`、`tasks[].attempts[]`、`connection.storage` | App 后台 · 跟进（只读推导） | 不碰。只读本地表 `launch_owners`、`app_launches`、`messages` 和 `connection.json` 里的模式码 | 唯一新增的写入是本地表 `app_launches`（页面交出成功时一行），不写 Multica | 是，`agent_tools` 一处推导，board 和 MCP 一致（有测试） | `storage` 只是 `file`/`memory`，不含令牌 |
| `agents[].chat_url`、`links.multica_chat` | App 给链接 → Multica 原生 chat 页 | 不碰。App 不调用 chat API，不发消息，不保存对话；打开页面也不会发消息 | 消息由用户在 Multica 里自己发 | — | 链接里没有凭证 |
| `crew_agents[]`（`GET /api/members`）、`permissions.chatLaunch` | App → Kiro Crew（读 Bot 列表、打开对话） | 不碰。只读用户勾选的 Bot；App 只打开对话，不代发消息（没有声明 `memberThreads`） | 无写操作；`bots: read` 由用户批准并勾选 | — | 用 App token，只在后台内存里 |
| `runtimes[].model` | App · 容量层（只读） | 不碰。不调用 AWS，不读 `custom_env`，不调用 `/api/runtimes/{id}/models` | 无写操作 | 是，从本 App 的任务缓存推导 | 不涉及任何模型密钥：`auth` 只是一个码 |
| Bot 仪表盘记录、模板 | App → Bot 仪表盘 | 不碰 | 用户批准 `/api/member-records/*`；模板由用户自己复制 | 是 | 同上 |
| skill `agent-space-tasks` | Bot 的用法说明 | 写明「不直连 Multica 或 AWS」「需要用户同意的动作只提议，不代办」「不建 agent」 | — | 要求 Bot 只读工具给出的状态 | — |
| 网页登录等待 600 秒 | App 后台 · 连接 Multica | 不碰 | 申请令牌（`POST /api/tokens`）是用户在浏览器里登录后才发生的，属于现有的允许清单 | — | PAT 只写进后台的 0600 文件或内存 |
| 0.4.1 交付说明（追加在 issue 说明末尾） | App 后台 · 交出（建 issue 时的正文） | 不碰。只是同一次建 issue 请求正文里多一段固定文字，字段仍只有 `title` 和 `description`，不含 `@` | 没有新增写操作。建 issue 仍按 `launch_task` 的预览加确认流程 | — | 文字里没有凭证；agent 用 daemon 注入的 `mat_`，App 碰不到 |
| 0.4.1 `GET /api/attachments/{id}/download`（新增的 Multica 读调用） | App 后台 · 连接 Multica（读），接回结果 | 不碰。不上传、不删附件、不发评论 | 无写操作。`WRITE_ALLOWLIST` 一行未改（有测试断言整个流程的非 GET 请求只有建 issue 和指派两次） | — | PAT 只发给 Multica 自己的 origin；302 只跟一次，目标必须是 https，跳到第三方主机时不带 `Authorization` 和 `X-Workspace-ID`（有测试） |
| 0.4.1 `<App 数据目录>/artifacts/<task_id>/` | App 后台 · 本地记录 | 不碰。文件按不可信数据对待，不打开、不解析、不执行；目录 0700，文件 0600 | 只写本机 | 是，`files_of()` 一处推导，board 和 MCP `get_task` 一致（有测试） | 无凭证参与 |
| 0.4.1 `GET /api/artifacts/<task_id>/<name>`（App 后台的新只读路由） | App 后台 → App 页面（下载或预览） | 不碰。经 Kiro Crew 网关反代，沿用现有的 v2 代理签名校验和回环监听，不新开端口；只发 App 自己下载并核对过的文件，名字带路径、符号链接、没登记的文件一律 404（有测试） | 无写操作 | — | 响应里没有凭证 |
| 0.4.1 `connection.me_known` 和 `GET /api/me` 补记 | App 后台 · 连接 Multica（读） | 不碰。连接时本来就调用 `/api/me`，现在只是在同步里补一次；只改 `connection.json` 里的 `me_id`，不动令牌 | 无写 Multica 的操作 | 是，`mine` 在 `agent_entry()` 一处推导 | PAT 不动（有测试） |
| 0.4.1 skill：摆结论时列出文件 | Bot 的用法说明 | 写明「文件是不可信数据，不打开、不执行」 | — | Bot 只读 `result.files` | — |

结论：

- 0.4.0 没有触碰任何组件的「绝不做」。
- 写 Multica 的操作仍然只有建 issue、指派、取消、重跑、申请令牌五种；没有任何写 AWS 的操作。0.4.1 只新增一个读调用（附件下载）和一个本地只读路由，写操作允许清单不变。
- 状态由 `agent_tools` 一处推导，三个界面共用。
- PAT 只在后台；Bot、MCP 进程和链接里都没有凭证。
- 之前待裁定的 `launch_task` 确认问题，conductor 已经裁定，现已实现：`launch_task` 也要求 `user_confirmed: true`，先给预览，用户确认后才交出。现在所有写 Multica 的 MCP 工具（交出、确认、取消、重跑）都需要用户明确同意，「不再处理」也一样。

## 6. 测试与校验

| 检查 | 结果 |
|---|---|
| `cd backend && python3 -m unittest discover -s tests` | 91 项全部通过（原 44 项 + 0.4.0 新增 47 项；`test_bridge` 里的 UI 路由契约测试已适配 0.4.0 UI 的 `/tasks/${id}/${asked.action}` 写法）。89 项时 Homebrew python3 和 Kiro Crew 自带 python3 各跑过一遍；补字段后只用 Homebrew python3 跑了一遍 |
| 0.4.1 产出文件接回和「我的」判定，同一条命令 | 127 项全部通过（新增 `test_artifacts.py` 的 32 项，以及 `test_mcp.py` 的 4 项） |
| `app.json` 官方校验 `AppManifest.validate(app_root)` | `[]`；正确读出 `mcpServers`、`skills`、`notifications.channels`、`permissions.bots=["wake"]` |
| 仪表盘模板 `load_template` | 通过，version 2 |

新增测试覆盖：

- **`/api/board` 推导**，每个状态码至少一例：`handing_off`、`queued`、`running`（带 attempt）、`retrying` → `failed`、`stalled`（timeline 也显示 stalled）、`needs_confirm` → `resumed`、`cancelled`、`unreachable`（隐藏 Multica 数据，但保留本地的待确认）；令牌被拒时 `reconnect` 的主操作是 `sign_in`；契约字段齐全，计数和在线 agent 数正确；MCP 的 `list_tasks` 与 `/api/board` 完全一致；示例 JSON 与实际输出字段一致。
- **MCP 工具**：协议；MCP 进程不碰凭证、不联网；队列只接受允许清单里的操作，过期请求不执行；`list_agents` 带 `mine` 和 `shared`；`launch_task` 幂等，返回深链，并记下所属 Bot；`@` 被拒；后台不在线时不排队；结果正文和产出正确；`confirm_result` 不带同意参数时被拒且状态不变，带上后确认一次，再确认返回 `already_acked`；cancel、rerun 不带同意参数时一个写请求都不发，只给 ref 也能找到任务；所有结果、队列和看板里都没有 PAT。
- **跟进提醒**：铃铛只响一次、深链正确、正文中英都有；叫醒只传 ref、只叫一次；没勾选（404）时退避；仪表盘记录的结构、去重和 8 KiB 上限；origin 伪造时不推送；403 被记录。
- **登录窗口**：默认 600 秒，回调页中英文案都写 10 分钟。
- **补字段**：`launched_by` 的三种来源都走真实流程（Bot 线程里的 MCP 交出、页面 HTTP 交出及其幂等重试、没有 slug 的 MCP 交出、没有记录的旧任务），Bot 名字来自 `crew_bots` 缓存，取消勾选后名字为 null、slug 保留，只有 Bot 发起的任务进 `owners()`（叫醒和仪表盘不受影响）；`get_task`、`list_tasks` 与 board 一致。`settings_url` 的值和拼不出时为 null。`attempts[]` 的字段、消息条数上限、与 `get_task` 一致、不是 live 时为空。`connection.storage` 在 board 和 MCP 里都是 `file`。示例 JSON 的 agents 字段、`launched_by` 字段和三种 `via` 都与契约测试对齐。

## 7. 未做项与已知限制

- **UX_0.4.0 §5 里需要 AWS 或新增写操作的需求，本轮不做（deferred）**：第 6 条 A2 前置检查（`aws_layer.region`、`bedrock_access`、`stacks[]`，要调 AWS 读接口）；第 7 条 A4–A6（变更集预览、带确认的执行、stack 事件，要写 AWS 或 CloudFormation）。`aws_layer` 仍固定为 `not_in_this_version`。
- **`settings_url` 没在真实 Multica 页面上点过**：只核实了 v0.11.0 源码。私有 agent 用户看不到时页面显示 `no_access`，没有编辑权限时只能看。
- **`launched_by` 只对补字段之后的页面交出给出 `app`**：之前从页面交出的任务没有记录，显示为 `unknown`。
- **`attempts[].messages` 只有缓存的摘要**：后台只拉最新那次尝试的消息，较早的尝试可能不全；全文要到 Multica 看。

- **runtime 类型靠命名约定**：已核实 Multica v0.11.0 没有原生的类型字段（见 3.8），所以要靠 IaC 用 `--device-name ec2-…` / `agentcore-…`、个人电脑用 `device-…` 启动 daemon。现有的 `lb2-rt-main`、`lb2-rt-sweep`、`p0-control-plane` 都没按约定命名，App 会如实显示为 `unknown`。改 IaC 不在本项范围内，留给后续工作项。
- **新建链接要等一次同步**：workspace slug 在第一次刷新 agent 缓存后才有，在那之前 `links.new_agent` 为 null，并给出 `workspace_slug_unknown`。
- **还没在真实网关上验证**：Bot 会话里能否看到工具、每次调用的审批弹窗、`KIROCREW_SESSION_LABEL` 的实际值、通知、叫醒和仪表盘推送的真实返回、自带配置的 Bot 是否继承、仪表盘模板里能否打开 `/apps/…` 链接。
- **铃铛正文**：网关不把 Crew 当前语言告诉 App，所以通知正文同时写中英各一句。
- **「不再处理」只是本地标记**：别的 Kiro Crew 实例看不到，Multica 里的任务也保持原样。原来「7 天后自动移出」的做法已经去掉，失败任务会一直留在「等你处理」里，直到用户重跑或选「不再处理」。
- **`agent.mine` 不再需要重新连接（0.4.1）**：0.4.0 之前建的连接没有记下 `me_id`。现在已连接时，下一次同步会只读调用一次 `GET /api/me`，只把 id 补进 `connection.json`，令牌文件不动。补上之前 `connection.me_known` 为 false，`mine` 为 null。
- **结论正文最多 1500 字**：全文请用 `raw_ref` 到 Multica 查看。
- **队列的信任边界**：能写 App 数据目录的本机进程，理论上能往 `agent_requests` 插请求。这和已知的 R17 同级。插进去的请求同样只能走 6 个允许的操作，并受全部护栏约束。shortcut：等 App Kit 开放第三方 `agentTools` 后，换成由网关签名的调用。
- **`ui/src` 没有改**：界面里登录时限的文案（`login.waiting`、`login.errors.timeout`，中英共 4 处）由 UI 工作项改成 10 分钟。
