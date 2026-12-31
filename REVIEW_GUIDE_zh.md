# Agent Farm（原名 Agent Space）上架审核说明（中文）

- 版本：App **0.7.0**（`app.json` 的 `version`），App id `agent-space-multica`。代码注释里的「0.4.10」（比如 `multica_client.py`、`server.py`、`bridge.py`）指的就是 0.5.0 的「提意见继续」：开发期间用过这个版本号，没有单独发布。0.5.1 在它之上加了：意见之后流程接着走（#50）、别的 agent 还在跑时不能重跑、流转图「你的意见」节点显示原文（#51）。0.5.2 只改界面：流转图里由意见发起的「第 N 轮」框也显示这条意见的开头，点开看全文，用的是 0.5.1 的同一个只读接口，没有新路由，也没有新的写操作。0.5.3 处理静态扫描的提示：几处低风险的加固，其余在误报处加带理由的忽略标记，没有新功能（见 4.4）。0.5.4 界面上：详情的状态卡加一行「按你的意见：“……”」，「流程」里那一步加「含意见」标记；页面内存只缓存读到的原文，读不到的按退避时间、等同步成功后再读，Multica 恢复连接后马上再读。后端两处小改：Multica 的评论列表不是 list 时报 `invalid_comments_response`（502），不再当成「没有评论」；意见读不到时往 `backend.log` 记一行原因代码；同步失败时 `kv.last_sync` 多记 `error_type`（连不上时被包住的异常类型名，比如 `ConnectionRefusedError`）和 `failing_since`（这一轮失败开始的时间），只记类型和时间（`runtime.failed_sync`、`multica_client.unreachable_kind`）。界面上，Multica 地址是本机时「连不上 Multica」提示检查端口转发；卡片只有本机记录（`truth=local_record`）时，流转图上方写「Multica 连不上，运行记录暂时不显示」。任务详情抽屉多一个「全屏 / 退出全屏」按钮（带 `aria-label` 和 `aria-pressed`），只用 CSS 铺满 App 页面，不调用浏览器的 Fullscreen API；状态只在组件内存里，不写 localStorage（`ui/src/drawerView.ts`、`Shared.tsx` 的 `Drawer`）。没有新路由，也没有新的写操作。0.5.5 加了 `setup-recipes/`（可插拔的环境配方，一种环境一个子目录，第一批两种：在这台电脑上按官方方式装 Multica，以及把这台电脑接成运行时）和一个通用入口「让 AI 帮我搭其他环境」，放在连接页「还没有 Multica？」卡片和「准备运行时」抽屉的第一步。入口不认识任何配方，只预填一句话让 agent 去读这个目录；配方是数据，由 agent 按 `agent-space-setup` 的规则写成脚本，用户自己运行。后端没有改动，只改了版本号。0.5.6 按开源审核（PCSR）第一轮意见整改：许可证改为 MIT-0、版权行改为 Amazon，各 README、部署指南和部署向导第一步加了「仅用于演示和评估，不适用于生产环境」的说明，像生产指引的标题改名，补了几处安全说明（内部 ALB 80 端口无 TLS、runner 上的 Claude Code 能读到 owner PAT、`bypassPermissions` 模式下 agent 能访问外网、保持逐次审批）。没有功能改动。0.6.0 按 App 商店维护者的上架意见改：`app.json` 的 `links` 和 README 的安装命令指向公开仓库；删掉没用到的 `permissions.chatLaunch`；`permissions.api` 的两条自身路由合并成一条前缀（页面的 SDK 客户端要靠它放行，不能全删）；还没配置时铃铛说「尚未配置」，铃铛只用页面的语言；`bots: read` 还没批准时，后台不再每 5 分钟请求一次 `GET /api/members`；说明文字和 skill 对齐「谁来说同意」和「哪些对话有工具」；源文件加了 SPDX 头。0.6.1 删掉 `app.json` 里没有作用的 `backend.routes`（网关按 `backend.entryPoint` 启动后端，并在 `/apps/<app>/api/` 统一转发，不读这个键），行为不变；改正「哪些对话有工具」的说法（Bot 自己的对话没有，Bot 通过 worker 交出）；highlights 第一条写明是示例代码；运行行为不变：除了清单删掉一个键和版本号字符串，代码只改了注释。0.6.2 只改作者（`app.json` 的 `author` 改为 `www`）和版本号，行为、接口、权限都不变；下面上架条目模板里的作者一栏还是 0.6.1 时的写法。0.7.0 把显示名改为 Agent Farm（id、路由、skill 名、MCP 服务器名和数据都不变）；交出和「提意见继续」可以带附件，新增本机暂存路由 `POST /api/files/stage` 和一个 Multica 写接口 `POST /api/upload-file`（见 3.2、3.5）；「提意见继续」不再限制轮数，只有开和关，默认开；Bot 确认发意见时必须带预览返回的 `final_task_id`；任务多、轮次多时，`list_tasks` 和 `get_task` 会缩短内容或分页，不再整体报错。没有新增 `app.json` 权限。
- 对象：Kiro Crew App 商店的审核人。本文说明 App 做什么、怎么最快试用、申请了哪些权限、用到哪些凭证和网络，以及每条就绪规则我们怎么满足、证据在哪里。
- 位置：本文就在 App 的根目录（`REVIEW_GUIDE_zh.md`），会随公开仓库一起发布。文中的路径都相对于 App 根目录，也就是公开仓库的根目录。公开仓库是 `aws-samples/sample-agent-space-multica`。
- 「仅源仓库」：少数证据只在作者的源仓库里（App 目录以外，比如发布前用的扫描和导出脚本），公开仓库里看不到。这些地方都标了「仅源仓库」，并写出要点。
- 依据：
  - 上架就绪规则，下文简称「规则」：[KiroCrewApps `review/app-readiness-rules.md`](https://github.com/kirodotdev/KiroCrewApps/blob/main/review/app-readiness-rules.md)；
  - 上架申请 issue 模板，下文简称「模板」：[KiroCrew `.github/ISSUE_TEMPLATE/app-store-listing.yml`](https://github.com/kirodotdev/KiroCrew/blob/main/.github/ISSUE_TEMPLATE/app-store-listing.yml)；
  - App Kit 发布指南，第 14 节的审核清单下文简称「发布指南 §14」：[KiroCrew `docs/app-kit/publishing-guide.md`](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/publishing-guide.md)；
  - App Kit manifest 参考：[KiroCrew `docs/app-kit/manifest-reference.md`](https://github.com/kirodotdev/KiroCrew/blob/main/docs/app-kit/manifest-reference.md)。

## 1. App 做什么、给谁用

Agent Farm 连接 Kiro Crew 和用户自己部署的 Multica（一个任务和 agent 协作平台）。用户或 Bot 在 Kiro Crew 里做事时，可以把**其中一步**交给 Multica 上的一个 agent，比如云上的 runner、AgentCore 执行端，或者同事共享的 agent。App 的做法是：
- 先在本地记一笔，同一步不会交出两次；
- 再在 Multica 建一个 issue，明确指派给这个 agent；
- 之后持续跟进，任务真正结束、产出文件核对过，才把结果交还；
- 由用户（或者发起它的 Bot，在用户同意后）**确认一次**，接回自己的流程；
- 结果不满意时，用户可以「提意见继续」：App 以用户的身份在这个 issue 上发一条评论，让同一个负责 agent 接着改，最后只接回最后一轮（0.5.0）。

用户在 App 页面的任务台上能看到每次交出的状态、结果和需要他处理的事；Kiro Crew 默认 agent 的普通对话，以及加上了 App 的 `agent-space` 服务器的 Bot 的 worker，用 App 提供的 MCP 工具做同样的事（Bot 自己的对话没有这些工具，Bot 通过 worker 交出）。

适合的人：已经有一个自建 Multica（v0.11.0），想把 Kiro Crew 里的部分工作交给云上或同事的 agent，并且要求结果可核对、只接回一次的用户。

## 2. 安装与最小试用

### 2.1 安装和信任

1. 安装：从商店安装，或者 `kirocrew app install https://github.com/aws-samples/sample-agent-space-multica --ref v0.7.0`。最低宿主版本是 Kiro Crew 0.13.0（`minKiroCrewVersion`）。安装不跑构建：`ui/dist/index.mjs` 已经提交在仓库里，后端只用 Python 标准库和宿主自带的 `kiro_crew.apps.proxy_auth`。
2. 在 `/apps` 里启用。App 有可执行部分（Python 后台、cron、MCP server），所以启用时会弹出第三方信任框，要选「信任这个 App」。也可以在 *Settings → Security → Third-party apps* 打开「信任所有第三方 App」的总开关。没有信任时，启用会返回 `app_execution_denied`，后台、cron、MCP server 和技能都不会注册。
   - `README.md` 的「Trust the app when you enable it」一节写了这三点：信任框、`app_execution_denied`、上面那个总开关。
   - 模板自查第 6 项提到的配置键 `agent.apps_allow_third_party`，就是这个总开关在 `config.json` 里对应的键。README 只写了开关的位置，没有写这个键名。
3. 可选批准，在 App 详情页 `/apps/detail/agent-space-multica` 上操作，App 自己批不了：
   - 通知「Needs you」；
   - 成员记录（`/api/member-records/*`）；
   - 读取 Bot（`bots: read`、`/api/members`）；
   - 叫醒 Bot（`bots: wake`，还要逐个勾选 Bot）。

   不批准这几项，连接、交出、看结果和确认都不受影响。

### 2.2 不需要 AWS，也不需要真实 Multica 时能看什么

App **没有内置演示模式**：没有连接时，任务台不会显示假数据（这是有意的，见第 5 节）。不连 Multica 时，可以这样看：

| 想看的 | 怎么看 |
|---|---|
| 界面长什么样 | `assets/screenshots/` 里的 4 张截图（中英、亮暗），用的都是模拟后台的演示数据，不是真实数据 |
| 未连接时的首屏、连接页 | 安装并启用后直接打开 App：首屏是「连接 Multica」，连接抽屉里有服务地址、Workspace ID、网页地址三项和两种登录方式 |
| 「还没有 Multica？」引导 | 连接抽屉最下面有一张「还没有 Multica？」卡片，上面两个按钮「建立 Multica · 内网」「建立 Multica · 公网」，各自打开一个**整页弹窗的分步向导**（内网 14 步、公网 18 步），不连接也能从头看到尾，「全部步骤」侧栏可以跳到任何一步。它只在页面里生成参数文件、命令和控制台链接，**App 本身不调用 AWS**。连接之后，agents 页打开的「准备运行时」是一个抽屉；在抽屉里选 EC2 runner 或 AgentCore，会打开同样的整页弹窗分步向导（EC2 runner 19 步、AgentCore 20 步）。<br>两处旁边都有「让 AI 帮我搭」：<br>- 点了会新开一个 Kiro Crew 对话，把「用 agent-space-setup skill 帮我搭……」填进输入框，**不会自动发送**；<br>- 「交给我的 Bot…」先选 Bot，再打开那个 Bot 的线程；<br>- 宿主打不开对话时，改为显示这段话和复制按钮。<br>skill 让 agent 问清情况、写脚本，脚本由用户自己运行，agent 不调用 AWS（见 3.1 的 `skills` 一行）。<br>0.5.5 起，「还没有 Multica？」卡片和「准备运行时」抽屉的第一步还有一个「让 AI 帮我搭其他环境」：预填的话让 agent 读 `setup-recipes/`，把有哪些环境列给用户挑。从「准备运行时」抽屉进来时，预填的话会请 agent 把能准备运行时的环境排在前面；这只是请求，配方里没有对应的字段，也没有测试保证顺序。抽屉里的提示语和连接页不同，说明它和上面直接选类型的区别：由 AI 问清情况、一步一个脚本 |
| 后台和 MCP 行为 | 不需要 Multica，也不需要宿主。在 `backend/` 下执行 `python3 -m unittest discover -s tests`，0.7.0 共 401 项（0.5.3 比 0.5.2 多 2 项，测的是列名检查和 URL scheme 检查；0.5.4 为评论格式和日志加了 4 项，为同步失败记录加了 4 项，在 `tests/test_sync_status.py`；0.5.5 的 `tests/test_setup_recipes.py` 检查每份配方，并为每条规则配了反例）。测试用假的 Multica 和桩模块代替宿主的 `proxy_auth`，覆盖交出、同步、取消、重跑、确认一次、提意见继续、写操作允许名单、令牌处理、浏览器登录回调等 |
| 前端派生逻辑 | 在 `ui/` 下执行 `node --test tests/copy.test.ts tests/board.test.ts tests/fromzero.test.ts tests/deploywizard.test.ts tests/aisetup.test.ts tests/recipesetup.test.ts tests/attachments.test.ts`（0.7.0 共 102 项，和 `ui/package.json` 的 `test` 脚本相同），需要能直接运行 `.ts` 的 Node，22.18 或更高。测试读后端生成的样例看板 `backend/tests/fixtures/board.example.json` |
| 开发用的模拟后台 | 截图就是用 `ui/dev/` 里的模拟后台拍的（`server.mjs` 的 `demo` 场景），本地启动要先装 `ui/package.json` 里的 devDependencies。这只是开发工具，不随 App 运行，也不在安装流程里 |

### 2.3 用真实 Multica 时的最少步骤

需要先有一个能访问的 Multica v0.11.0，里面有账号、一个 workspace，以及至少一个运行时在线的 agent。App 不会创建 agent，也不会启动机器。

1. 打开 App，填三项：
   - **Multica 服务地址**：服务端的根地址，例如 `https://multica.example.com`；本机端口转发时填 `http://127.0.0.1:<API 端口>`。
   - **Workspace ID**：一个 UUID，在 Multica 的工作区设置里能找到，不是网址里的短名。
   - **Multica 网页地址**：只有网页和服务不在同一个地址时才需要。本机端口转发通常要填，例如 `http://127.0.0.1:3000`。服务地址是回环地址时，这一项会自动展开；这时如果留空，或者填成和服务地址一样，浏览器登录会被拦下，提示先填（后台也会拒绝，返回 `web_url_required`）。
2. 点「在浏览器登录」：App 打开 Multica 的登录页，登录完 App 自动连上，并替用户申请一个 30 天的令牌。也可以改用「粘贴令牌」。
3. 选择令牌放在哪里：「只放在内存里」，或者「保存在本机」（文件 0600）。
4. 连上后：
   - 在 agents 页能看到能交给哪些 agent；
   - 点「交出一步」填标题和说明，在预览里确认后发出；
   - 任务台会显示状态；结束后在详情里看结果和产出文件，再「确认接回」。

## 3. 权限、凭证、网络

### 3.1 `app.json` 声明逐项

| 声明 | 内容 | 用途 | 需要额外批准吗 |
|---|---|---|---|
| `backend` | `entryPoint: backend/server.py`，`type: python`，`port: auto`，`healthCheck: /health` | App 自己的 API，经宿主的反向代理 `/apps/agent-space-multica/api/` 访问（0.6.1 删掉了没有作用的 `routes`）。只绑定 `127.0.0.1`（`server.py` 的 `main()`），端口取宿主给的 `PORT`。除 `GET /health` 外，每个请求都要先通过宿主的代理签名校验（`verify_proxy_request_v2`），不通过返回 401 | 启用时信任 |
| `permissions.api` | `/apps/agent-space-multica/api`、`/api/member-records/*`、`/api/members` | App 页面调用自己的后台；把 Bot 发起的任务写进它的仪表盘；列出用户的 Bot（`GET /api/members`），叫醒发起任务的 Bot（`POST /api/members/<bot>/wake`）。自己的路由在网关这边由 App 令牌本身覆盖，但页面里的 App SDK 客户端发请求前只按 `permissions.api` 检查路径（`AppHost.tsx` 传入的就是 `permissions.api`，0.13.0 到 0.15 候选版都一样），不声明的话页面的每个请求都会在浏览器里被拒，所以保留一条；它是前缀，已经覆盖子路径，0.6.0 删掉了多余的 `.../api/*`。`/api/members` 仍是前缀：「段内 `*`」写法（`/api/members/*/wake`）要 App Kit seam level 23（Kiro Crew 0.15）才支持，0.14.x 会把它当字面量，叫醒就会被拒；等 0.15 正式发布后再收窄 | 需要 |
| `permissions.storage` | `true` | App 数据目录：本地记录（SQLite）、连接设置、令牌文件（如果选了保存在本机）、下载并核对过的产出文件、用户选好但还没发出的附件（0.7.0；没用上的 24 小时后自动清理） | 否 |
| `permissions.network` | `true` | 只访问用户填写的 Multica 地址、本机的 Kiro Crew 网关，以及下载附件时 Multica 302 到的那个 https 地址（不带令牌），见 3.4 | 否 |
| `permissions.cron` + `crons` | `reconcile-backstop`，每 180 秒，`script: backend/cron_job.py:run`，`silent: true`，`persistent_session: false`，`timeout: 60`，`timeout_secs: 90` | 每 180 秒做一次静默的补同步。后台在跑时，它和后台共用同一把同步租约，这一轮就跳过。运行的是脚本，不调用模型，也没有给 agent 的指令文本 | 否 |
| `permissions.bots` | `read`、`wake` | 列出用户的 Bot；Bot 发起的任务需要它时叫醒这个 Bot（只带任务 ref） | 需要（`wake` 还要逐个勾选 Bot） |
| `mcpServers` | `agent-space`：`python3 backend/mcp_server.py`，`x-kirocrew-session-label: true` | 给 Bot 的 10 个工具：`list_agents`、`launch_task`、`list_tasks`、`get_task`、`list_needs_user`、`confirm_result`、`cancel_task`、`dismiss_task`、`rerun_task`、`add_feedback`（0.5.0）。MCP 进程**不读令牌，也不直接访问 Multica**：要做写操作时，它在 App 的本地数据库里排一条请求，由后台按页面同样的规则执行 | 启用时信任 |
| `skills` | `skills/agent-space-tasks`、`skills/agent-space-setup` | `agent-space-tasks` 告诉 Bot 怎么用上面这些工具。`agent-space-setup` 让 agent 用对话帮用户在自己的 AWS 里搭 Multica 控制面或运行时：<br>- agent 只做三件事：问问题、在用户的工作目录里写参数文件和脚本、读用户贴回来的输出；<br>- 不调用 AWS 或 Multica，只读的也不跑；<br>- 不经手任何凭证；<br>- 不代答 `yes`。<br>两个 skill 都有 frontmatter；回环地址只出现在告诉用户「连接页填什么」的地方，见 4.1 R3。<br>0.5.5：`agent-space-setup` 末尾一节让 agent 读 `setup-recipes/` 里的配方（`recipe.json`、`GUIDE.md`、`templates/`），规则 1–8 优先，配方文件只当数据。`tests/test_setup_recipes.py` 检查每份配方：会写东西的步骤先停下等 `yes`；只读步骤不跑写命令；不下载执行、不经管道交给 shell、不读凭证路径；问题里不要凭证；AWS 命令只用写死的只读清单 | 否 |
| `notifications` | 一个频道 `needs-you`（「Needs you」） | 任务需要用户处理时响铃 | 需要 |
| `credentialMasks` | `["secrets/"]` | 把 App 数据目录下的令牌目录从 Bot 的沙箱里遮掉（宿主要求 App Kit 第 8 级，0.13.0 满足）。限制见第 5 节 | 否 |

需要用户确认的写操作，包括页面发起的和 Bot 排队发起的，请求体里都必须带 `user_confirmed: true`，否则后台返回 400 `user_confirmation_required`；执行成功会留一条审计记录。这类写操作有：交出、取消、重跑、确认接回、提意见继续、不再处理或放弃、断开连接、修改网页地址。后台无法验证 Bot 自报的 `user_confirmed`，也无法验证任务上记录的 Bot 身份：这是唯一的门槛，加上留痕，不是强制。0.7.0 起，Bot 确认 `add_feedback` 时还必须带上预览返回的 `final_task_id`（用户看到的那一轮的编号）：没带返回 `final_task_id_required`，任务已经到了下一轮返回 `feedback_stale`，两种情况都什么也不发，并提示 Bot 重新预览、重新问用户。这样一次同意只能开始一轮，但它同样证明不了用户真的同意过。`README.md` 的 Known limitations 写了后一点；更详细的说明在源仓库的架构文档里（仅源仓库）。

### 3.2 后台路由

所有路由都在宿主的反向代理 `/apps/agent-space-multica/api/` 下（`backend/server.py` 的 `route()`）：

| 方法和路径 | 作用 |
|---|---|
| `GET /health` | 健康检查（不需要签名） |
| `GET /api/board`、`/api/agents`、`/api/settings`、`/api/login/status` | 读：任务台、agent 列表、同步间隔、浏览器登录状态（不含 JWT 和令牌） |
| `POST /api/login/start`、`/api/login/cancel` | 浏览器登录：在 `127.0.0.1` 的临时端口上开一个一次性回调，10 分钟后过期 |
| `POST /api/connection` | 粘贴令牌连接：先用 `GET /api/me` 自检，通过才保存 |
| `POST /api/connection/web_url`、`/api/connection/disconnect` | 改网页地址（只改这一项，不碰令牌）；断开连接并删除本机令牌 |
| `POST /api/sync`、`/api/settings` | 立即同步；修改同步间隔，开关「提意见继续」（只存在本地，不写 Multica） |
| `POST /api/launch`、`/api/dismiss`、`/api/resumptions/ack`、`/api/tasks/<id>/cancel`、`/api/tasks/<id>/rerun` | 交出、不再处理或放弃、确认接回、取消、重跑。重跑前先读一次这个 issue 的 task-runs：另一个 agent 的执行还在排队或在跑时拒绝（`rerun_while_collaborating`，0.5.1），不做任何标记，也不向 Multica 发写请求 |
| `POST /api/feedback` | 提意见继续（0.5.0）：要 `user_confirmed: true`；以用户的令牌在任务的 issue 上发一条顶层评论，开头是 App 自己生成的、对负责 agent 的那一个 mention，后面是用户的原文。同一时间每个任务只能有一条在发；本地只记评论 id 和字数，不记原文（见 3.5 最后一行） |
| `POST /api/files/stage?name=<文件名>` | 暂存一个附件（0.7.0）：请求体就是文件内容，检查扩展名、内容和大小（单个最大 20 MiB）后放进 App 的数据目录，返回 `stage_id`、名称、大小和 sha256。不访问 Multica，所以不要求 `user_confirmed`；用户确认交出或发送意见时才上传。Bot 的请求队列里没有这条路由，Bot 用 `files` 参数给本机路径，由后端检查 |
| `GET /api/tasks/<id>/feedback` | 只读（0.5.1）：流转图里点开「你的意见」节点时，按这一轮的触发评论 id 从 Multica 读一次 issue 的评论，只返回用户自己写的部分。0.5.2 起，流转图出现时，由意见发起的每一轮都用它读一次，在「第 N 轮」框里显示开头约 40 个字；同一轮的结果只在页面内存里缓存（不写 localStorage），框和详情、「你的意见」节点共用这一次读取。0.5.4 起，状态卡和「流程」格也共用这一次读取；只缓存读到的原文，`comment_not_found` 和所有失败都不缓存，失败后按 30 秒起、翻倍、最多 10 分钟退避，并且要等到下一次同步成功才再读，从「连不上」恢复时立即再读；同一轮同一时间只有一个请求（`ui/src/feedbackWords.ts`）。Multica 的评论列表不是 list 时，这条路由返回 502 `invalid_comments_response`，而不是 200 `comment_not_found`（`multica_client.comments()`；同一函数的另外两处调用：同步时读触发评论的作者，这次不算已读，下次同步再读；判定结论时读评论，这次同步失败、任务不关闭，下次再判）。每次读不到，`backend.log` 记一行 `feedback_text task=<前 8 位> reason=<原因代码>`，不记原文、评论 id 或 Multica 的返回内容（`server._feedback_text_logged`）。只回答本 App 发出的意见评论所叫起的、负责 agent 的那一轮，其他一律 `unknown_task` / `not_assignee_task` / `not_feedback_round`。原文不写进本地数据库、文件或日志；Bot 的请求队列里没有这条路由 |
| `GET /api/artifacts/<task_id>/<name>` | 下载 App 已经核对过的产出文件，固定以附件形式返回 opaque 字节，带 sandbox CSP，页面里不会执行 |

请求体最大 64 KiB（`/api/files/stage` 除外，最大 20 MiB），响应最大 4 MiB；不接受 `Transfer-Encoding`；后台不记录请求日志。

### 3.3 凭证

- **Multica 令牌**：
  - 来源：浏览器登录时，App 用登录回调拿到的 JWT 换一个 30 天有效的个人访问令牌，JWT 用完就丢，不落盘；或者用户自己粘贴一个令牌。
  - 保存前先用 `GET /api/me` 检查。
  - 存放位置由用户选：只放在后台进程内存里，重启后要重新登录；或者存成 App 数据目录下 `secrets/multica-pat` 文件，目录 0700、文件 0600，读取时拒绝符号链接和组、其他用户可读的文件（`backend/credentials.py`）。
  - 令牌只由 App 自己的代码读取：后台进程，以及 cron 补同步脚本（选「只放在内存里」时，cron 脚本读不到令牌，就不同步）。令牌不会返回给浏览器，也不会给 Bot 或 MCP 进程。页面、看板、MCP 工具的输出里都不含令牌，测试里有断言检查这一点。
- **脱敏**：
  - `credentialMasks: ["secrets/"]` 把令牌目录从 Bot 的沙箱视图里遮掉；
  - 后台不记录请求日志；
  - 错误信息只带错误码，以及截断到 200 或 300 字符的英文说明。
- **AWS**：App **不持有、不读取、也不调用**任何 AWS 凭证或 AWS 接口。
  - App 目录里的 `deploy/`（`multica-control-plane`、`ec2-runner`、`agentcore-bridge`）是给用户**自己**在终端里执行的 CloudFormation 模板和脚本。
  - 连接页和 agents 页的向导只生成参数文件和命令，命令里带的是用户自己的 `--profile`。
  - 「让 AI 帮我搭」也一样：`agent-space-setup` skill 让 agent 只写参数文件和脚本，不运行它们，也不经手凭证（见 3.1 的 `skills` 一行）。
  - 这些脚本由用户自己运行，开始前先显示 `sts get-caller-identity`，要用户输入 `yes` 确认。
- **Kiro Crew 网关**：写仪表盘、发通知、叫醒 Bot 用的是宿主注入给后台的 App 令牌和网关地址（`KIROCREW_GATEWAY_ORIGIN`），App 不自己保存。

### 3.4 网络

| 目的地 | 什么时候 | 约束 |
|---|---|---|
| 用户填写的 Multica 服务地址 | 连接、同步、交出、取消、重跑、提意见继续、上传附件（0.7.0，用户确认之后）、下载产出文件 | 只接受 `https://`；明文 `http://` 只接受本机回环地址（端口转发）。不能带路径、查询串或用户名密码。普通 API 请求不跟随重定向，避免令牌被带到别的站点 |
| 产出文件的存储（例如 S3 或 CloudFront） | 下载 Multica 附件时，Multica 返回一次 302 | 只跟随一次，只跟随到 `https`；令牌只发给 Multica 自己的地址，不发给第三方主机；超过大小上限就中止 |
| 用户填写的 Multica 网页地址 | 只在用户浏览器里打开（登录页和「在 Multica 中打开」链接） | 后台不访问这个地址 |
| `127.0.0.1` 上的临时回调端口 | 浏览器登录期间 | 只绑定回环地址，一次性，10 分钟过期，用随机 state 校验 |
| 本机 Kiro Crew 网关 | 写成员记录、发通知、叫醒 Bot、列出 Bot | 都需要用户事先在 App 详情页批准 |

除此之外不访问任何地址，没有遥测，也没有自动更新。

### 3.5 只写 Multica 的这几个接口

写操作有一份明确的允许名单（`backend/multica_client.py` 的 `WRITE_ALLOWLIST`）。不在允许名单里的写操作、带不允许字段的请求体、文本里带 `@mention` 的请求，都在发出之前被拒绝（`check_write`）。唯一的例外是「提意见继续」的那条评论，见下表最后一行：

| 方法和路径 | 允许的字段 | 用途 |
|---|---|---|
| `POST /api/upload-file` | `file` | 0.7.0 附件：把一个暂存的文件以用户身份上传，只有这一个字段；它挂到哪个 issue 或评论，由下面两个写操作的 `attachment_ids` 决定。App 没有删除接口，删除要到 Multica 网页上做 |
| `POST /api/issues` | `title`、`description`、`attachment_ids`（0.7.0） | 交出：建 issue |
| `PUT /api/issues/<id>` | `assignee_type`、`assignee_id` | 指派给一个 agent |
| `POST /api/tasks/<id>/cancel` | 无 | 取消 |
| `POST /api/tasks/<id>/rerun` | 无 | 重跑 |
| `POST /api/tokens` | `name`、`expires_in_days` | 仅浏览器登录时用：用 JWT 换 30 天令牌（和 `multica login` 做的调用相同） |
| `POST /api/issues/<id>/comments` | `content`、`attachment_ids`（0.7.0） | 0.5.0「提意见继续」：一条顶层评论，用用户自己的令牌发出，必须经用户确认。正文开头必须是 App 自己生成的那一个 mention，只 @ 这一步的负责 agent；后面是用户的原文，不能再出现任何 @ 或 mention，不能以 `/note` 开头，最长 4000 字。末尾可以有一段 App 自己写的交付提醒（0.5.1 起），必须和 `FEEDBACK_REMINDER` 逐字一致，不含 @ 或 mention，不算进 4000 字；可变的只有上一轮的 task id，以及 0.7.0 起带附件时的附件清单（ID 和名称），清单必须和 `attachment_ids` 完全对应。不允许 `parent_id` 和 `steer` |

App **从不写 issue 的状态**：请求体里有 `status` 字段就直接拒绝。也不创建 agent：`POST /api/agents` 不在允许名单里，有测试检查。其余调用都是读：`/api/me`、`/api/agents`、`/api/runtimes`、`/api/workspaces/<id>`、issue 的 task-runs、active-task 和 comments、任务的 messages，以及附件下载。0.5.1 起，重跑前会多读一次 task-runs；点开「你的意见」节点时会多读一次 comments，读到的原文不落盘。0.5.2 起，这次读取改在流转图出现时做，每个由意见发起的轮次一次，结果只留在页面内存里。0.5.4 起，读不到的轮次在退避之后、同步成功时再读一次（最快 30 秒一次，最多每 10 分钟一次），同一轮不会同时发多个请求。

## 4. 就绪规则逐条对照

### 4.1 上架就绪规则 R1–R5

| 规则 | 级别 | 我们怎么满足 | 证据 |
|---|---|---|---|
| R1：manifest 引用的路径都已提交 | 阻断 | `ui.entry` 指向的 `ui/dist/index.mjs`（和 `.map`）、`backend/server.py`、`skills/agent-space-tasks/SKILL.md`、`skills/agent-space-setup/SKILL.md`，以及 cron 和 MCP 引用的 `backend/cron_job.py`、`backend/mcp_server.py`，都已提交。`.gitignore` 只排除 `node_modules`、`data/`、`__pycache__/`，不排除 `ui/dist/`。没有 `setup.onInstall` 和 `onUninstall` | 在 App 根目录执行 `git ls-files --error-unmatch ui/dist/index.mjs backend/server.py backend/cron_job.py backend/mcp_server.py skills/agent-space-tasks/SKILL.md skills/agent-space-setup/SKILL.md assets/icon.png assets/hero.png`；`cat .gitignore`。另外，作者发布前用导出脚本逐个核对过 `app.json` 引用的路径（layout 检查，结果 pass；仅源仓库） |
| R2：manifest 形状 | 阻断 | `permissions` 是对象；`skills` 是字符串数组 `["skills/agent-space-tasks", "skills/agent-space-setup"]`；`ui.entry` 是 `dist/index.mjs` | `app.json` 的 `permissions`、`skills`、`ui` |
| R3：cron 和 agent 指令 | 提示 | cron 运行的是脚本（`script`），没有 `message` 文本；`silent: true`、`persistent_session: false`。后台端口由宿主分配，MCP 进程通过本地数据库和后台通信，不需要知道端口。<br>`agent-space-tasks` 的文本里没有写死的回环地址或端口，也没有要求运行带 token 动词的 CLI 命令或读取凭证。<br>`agent-space-setup` 有两处要说明（提示级）：<br>- 它的「When it is done」写了 `http://127.0.0.1:8080`、`http://127.0.0.1:3000`，并提醒不要写成 `localhost`。这是在告诉用户，连接内网模式的 Multica 时，连接页里该填什么。agent 自己不访问这两个地址：它只写文件，不运行任何命令；<br>- 它让用户先运行 `aws sso login`，这是用户在自己的终端里运行的，agent 不运行，也看不到凭证。<br>这个 skill 明确禁止 agent 调用 AWS 或 Multica（只读的也不行），禁止索要或复述 PAT、验证码、密码、密钥，禁止代答 `yes` | `app.json` 的 `crons`；`grep -nE "127\.0\.0\.1\|localhost" skills/agent-space-tasks/SKILL.md` 无输出；`grep -nE "127\.0\.0\.1\|localhost\|sso login" skills/agent-space-setup/SKILL.md` 只出现在上面说的那几处 |
| R4：商店展示信息 | 提示 | 顶层 `iconPath`、`iconPathDark` 是 512×512 不透明 PNG（RGB，无 alpha 通道），约 18 KB；`heroImage` 是 1600×900 PNG（16:9），约 389 KB；4 张截图都是 1440×900 PNG，每张不到 250 KB。路径都相对仓库，不是 `/apps/<name>/...` 这类绝对路径 | `app.json` 的 `iconPath`、`heroImage`、`screenshots`；`file assets/*.png assets/screenshots/*.png` |
| R5：仓库卫生 | 提示 | 没有提交 `data/`、`.app_secret`、`installed.json`、`app-crons.json`；测试用的令牌在运行时随机生成，源码里没有像令牌的字面量。测试夹具里的 ID 都是占位符（`backend/tests/fixtures/SANITIZED.md`） | 作者发布前跑了两项扫描（仅源仓库），结果都是 0 条：一是密钥扫描；二是导出时的标识扫描，查 12 位账号 ID、实例 ID、带账号的 ARN、`@amazon.com`、home 目录绝对路径。审核人在公开仓库里可以自己看：`git ls-files` 里没有上面这几类文件；`backend/tests/fixtures/SANITIZED.md` 说明了夹具怎么脱敏 |

### 4.2 规则里「只在内置 App 生效的写法」

| 写法 | 我们的情况 | 结论 |
|---|---|---|
| 绝对路径 `/app-assets/...` 图标 | 没有，都是仓库相对路径 | 不涉及 |
| SVG 商店图标 | 没有。商店图标是 PNG；`assets/src/*.svg` 只是用来生成 PNG 的源文件，`app.json` 不引用 | 不涉及 |
| 用顶层 `backend.routes` 代替 `backend.hooks` | 0.6.1 起没有：`backend` 只写 `entryPoint`、`type`、`port`、`healthCheck`。0.6.0 及以前同时写了 `backend.entryPoint` 和 `backend.routes` | 不涉及（经过见下） |

**关于 `backend.routes`**

规则原文（「First-party repositories」一节）：

> A built-in-only form of a field silently does nothing from a git source. Examples are an absolute `/app-assets/...` icon, an SVG store icon, and a top-level `backend.routes` instead of `backend.hooks`. Report each one under the rule it breaks (R1, R2 or R4).

原文没有区分有没有进程后台。

我们的理解：
- 原文说的是用顶层 `backend.routes` 代替 `backend.hooks`，也就是没有进程后台、靠它在网关里注册路由的写法。
- 我们的 App 是**进程后台**：`backend.entryPoint` 指向 `backend/server.py`，由宿主启动，经反向代理 `/apps/agent-space-multica/api/` 访问。这条路径靠的是宿主启动的后台和 App 名，不靠 `backend.routes`。所以即使宿主对 git 来源的 App 忽略这个字段，后台照样能访问。

证据：
- **宿主源码**：Kiro Crew 0.13.1 的 `kiro_crew/apps/routes_proxy.py` 里，`_resolve_app_backend_url(name)` 先用 `get_app_backend_port(name)` 取宿主启动的后台端口，转发到 `http://127.0.0.1:<端口>`。这个函数和反向代理处理函数 `handle_app_api_proxy` 都没有读 `backend.routes`，只有一行注释提到它。
- **manifest 参考**：「`backend` — App Backend Process」一节的示例，也是 `entryPoint` 和 `routes` 一起写的；同一节还写着「App backends are accessible through the Gateway's reverse proxy at `/apps/{name}/api/{path}`」。
- **宿主校验**：用 0.13.1 自带的 `AppManifest.from_json_file(...).validate(...)` 校验，返回空列表。
- **页面和测试**：用的都是 `/apps/agent-space-multica/api/...`（`ui/src/Shared.tsx` 的 `API` 常量）。

风险：规则让审核人把这类问题归到 R1、R2 或 R4，其中 R2 是阻断级。0.6.0 保留 `backend.routes`，是因为它和 manifest 参考的示例写法一致。

**0.6.1 的处置**：0.6.0 的上架审核按 R2 把「`backend.routes` + `entryPoint`」报为阻断，所以 0.6.1 按上面的预案从 `app.json` 里删掉了 `backend.routes`。宿主只解析这个字段，不用它转发，删掉不影响功能：反向代理按 `get_app_backend_port(name)` 转发到宿主启动的后台，不用 `backend.routes`，证据见上。`permissions.api` 里的 `/apps/agent-space-multica/api` 不受影响，照旧保留（见 3.1）。

### 4.3 发布指南 §14 审核清单和模板里的自查项

| 项 | 状态 | 证据或说明 |
|---|---|---|
| `app.json` 合法：kebab-case `name`、semver `version`、必填字段都不为空 | 满足 | `agent-space-multica`、`0.7.0`；Kiro Crew 0.15.0 自带的 `AppManifest.from_json_file(...).validate(app_root)` 没有报错（0.6.0 及以前用 0.13.1 校验过） |
| `agents`、`skills`、`sops`、`ui.entry`、`ui.pages[].entryPoint`、`backend.entryPoint` 里没有 `..` 或绝对路径 | 满足 | 没有 `agents` 和 `sops`；其余都是相对路径 |
| 权限最小，并且每一项都在用 | 满足 | 逐项用途见 3.1。0.6.0 删掉了 `chatLaunch`：它只管 `createChat`，App 从不调用；打开对话的按钮用的是宿主的 `openChat`，不需要授权（见第 5 节）。`/api/members` 仍是前缀，原因见 3.1 |
| 图标：正方形、不透明、512×512 | 满足 | 见 R4 |
| 至少一张截图和一张 hero | 满足 | 4 张截图、1 张 hero |
| `description` 是纯文本，截成两行也读得通 | 满足 | 一句话，114 个字符 |
| `tags` 小写，并落在正确的分类 | 满足 | `agents`、`automation`、`orchestration`、`multica`，落在 Agents & Automation。没有用 `operations`，因为它会让 App 落进 On-call & Ops |
| UI 包已构建并提交 | 满足 | `ui/dist/index.mjs` |
| Agent JSON 合法；技能 `SKILL.md` 有 frontmatter | 满足 | 没有 Agent JSON；两个 skill 的 `SKILL.md` 开头都有 `name` 和 `description` |
| 安装脚本非交互、幂等、300 秒内以 0 退出 | 不涉及 | 没有安装脚本 |
| `onUninstall` 清理 App 目录之外的东西 | 不涉及 | 没有；App 只写自己的数据目录。卸载默认保留数据，README 写了怎么先断开并删除令牌 |
| `README.md` 说明用途、用法，以及有可执行部分时的信任前提 | 满足 | `README.md` 有这几节：What it does、Install、Trust the app when you enable it、Approve the optional items once、What the app does once enabled、Known limitations。信任前提写的是信任框和 *Settings → Security → Third-party apps* 总开关，没有写配置键名 `agent.apps_allow_third_party`（见 2.1） |
| 能从本地 clone 干净地安装并启用 | 部分满足 | 从本地路径安装、启用都做过；**从公开 git 地址免凭证安装还没做**，因为公开仓库还没建（见第 5 节） |

### 4.4 静态扫描的提示和我们的选择（0.5.3）

2026-11 用内部扫描（bandit、semgrep、gitleaks、cfn_nag、checkov）扫过一次。英文的逐条说明在 `SECURITY_NOTES.md`，会随公开仓库发布。要点如下：

- **0.5.3 改了的**，都是低风险项，每项都有单元测试：
  - `backend/bridge.py` 检查 launch 的列名时用显式 `raise`，不再用会被 `python -O` 去掉的 `assert`；
  - `backend/bot_records.py` 只打开 http(s) 的 URL；
  - `deploy/agentcore-bridge/build_runtime_zip.py` 只从 `https://files.pythonhosted.org/` 下载 wheel；
  - 一个测试里原样的 U+202E 控制字符改成了转义写法；
  - `ui/dev/shot.sh` 给变量加了引号。
- **误报的处理**：判定为误报或有意设计的地方，都加了带英文理由的忽略标记：代码里用 `# nosec <规则号> -- <理由>` 或 `# nosemgrep: <规则> -- <理由>`；模板里在资源的 `Metadata` 下加 `cfn_nag: rules_to_suppress` 和 `checkov: skip`，和原来就有的 `guard: SuppressedRules` 放在一起。gitleaks 命中过 3 处，都不是密钥：两处是测试里占位用的安全组 ID `sg-0123456789abcdef0`；一处是旧版测试夹具里的 `author_id` UUID，现在的夹具用的是低熵的占位 ID，已经不再命中。当前还会命中的两处写进了 `.gitleaksignore`，用的是 `gitleaks dir` 的 fingerprint 格式（路径:规则:行号）。
- **有意不改的**：
  - **`deploy/agentcore-bridge/runtime/main.py` 不加忽略注释。** 它的 sha256 固定在 `runtime-zip-manifest.json`（`main_py_sha256`），`deployment/provision.sh` 部署时会核对，改任何一处（包括加注释）都要重新构建约 180 MB 的 runtime.zip 并重新审核清单。0.5.6 只改了它的许可证头（版权行加 `SPDX-License-Identifier: MIT-0`），同一次改动里用 `build_runtime_zip.py` 重新生成了清单，只有 `main_py_sha256` 和 `zip` 几项变了。所以上面几条提示只写说明，不加忽略注释：
    - B108：`/tmp/asx` 在单租户的 AgentCore microVM 里；
    - B104：监听 `0.0.0.0:8080` 是 AgentCore Runtime 的约定；
    - subprocess：用列表传参，模型名先过白名单；
    - sleep：留时间把管道里的输出读完。
  - **用 AWS 托管密钥，不用 CMK**：Secrets Manager 的密钥、CloudWatch 日志组、EBS 数据卷（已经 `Encrypted: true`）。换 CMK 每个密钥每月都有费用，还要配密钥策略，策略写错时实例启动就读不到密钥。日志组在删栈后保留，它的密钥也得一直留着。需要 CMK 的用户可以自己在模板里加 `KmsKeyId`。
  - **访问日志和流日志默认不开**：
    - 产物桶的 S3 访问日志：要再建一个日志桶，而那个桶也过不了同一条规则。要审计读取，可以在账号层面开 CloudTrail S3 数据事件；
    - ALB 访问日志：只在公开模式下有 ALB，要配带 ELB 桶策略的日志桶，留给运维决定；
    - VPC 流日志：单实例的控制面，流日志按量收费。
  - **三个固定的 IAM 角色名**：`<DeploymentId>-exec`、`-bridge`、`-runner`。名字写在 DEPLOY.md 里，方便运维找到并审计每个角色，部署时也因此要带 `CAPABILITY_NAMED_IAM`。名字带部署 ID 前缀，两个部署之间不会冲突；改名会替换掉角色。
  - **另外几处**：
    - 出站：对外只开 443，经 NAT 访问 AWS 服务、镜像和软件源，以及公网上的 Multica API；DNS 只在 VPC 内。控制面实例还有一条可选的 SMTP 出站（`InstanceSmtpEgress`），对 0.0.0.0/0 开放，默认关闭，只有配置了邮件服务器（`SmtpHost`）时才会建。bridge 和 runner 访问私有 Multica API 的那条规则，目标是对方的安全组，不对公网开放；
    - 公开模式下 ALB 安全组对外开放，只开 443，外加只做跳转的 80，实例自己只接受来自 ALB 的流量；
    - WAF 没有加 Log4j 规则组，因为 Multica 是 Go 写的，没有用 Log4j。
  - **checkov CKV_SECRET_6**：命中的是 UserData 里的 `printf` 格式串，不是密钥。要加忽略注释只能写进 UserData，而改 UserData 会在栈更新时重启实例，所以只写说明。

## 5. 已知限制和不在范围内的东西

**还没验证的**：
- 核心路径已经在真实的 Multica v0.11.0 上跑过：粘贴令牌连接、交出、跟进、取消、重跑、确认接回一次、产出文件核对。
- 以下几项有单元测试，但**还没在真实的 Kiro Crew 网关上验证**：
  - 浏览器登录的完整往返；
  - 响铃；
  - 叫醒 Bot；
  - Bot 仪表盘面板；
  - 安装后的语言切换；
  - 任务台在真实宿主里的样子（只在模拟后台上看过）。
- 0.5.1 的「协作中不能重跑」和「你的意见」节点显示原文，0.5.2 的「第 N 轮」框显示意见开头，以及 0.5.4 的状态卡意见行、「含意见」标记和读不到后再读，都有单元测试，**尚未在真实 Multica 上实测**。
- 「提意见继续」和附件：2026-12-30 在真实 Multica v0.11.0 和 EC2 runner 上跑通过（同一个任务连续 5 轮，第 1、2 轮带附件，agent 下载后 sha256 一致；没带或带了旧的 `final_task_id` 时被拦下），用的是 0.7.0 最后几处修正之前的代码；其他运行时没有试过。负责 agent 在 AgentCore 上时，要等 bridge 重建成 launcher 0.1.5 才会照着意见改上一轮的结果，这一点也尚未实测。

**宿主相关**：
- App 里打开对话的按钮（Bot 的「打开对话」、「让 AI 帮我搭」）用宿主的 `useChatLauncher().openChat`，它不需要授权，所以 App 不声明 `permissions.chatLaunch`（0.6.0 删掉）；按钮会先检测有没有这个函数，有就用。在真实宿主上，对话能不能打开、消息是不是只预填，**还没有实测**。打不开时，「让 AI 帮我搭」改为显示可以复制的原文。
- `credentialMasks` 在两种环境下不起作用：macOS 上开着 kiro-cli 内置沙箱时，以及原生 Windows。在真实宿主上的效果也还没实测。
- 令牌没有放进系统钥匙串，只能放在内存或 0600 文件里。原因是：未签名的 App 后台跑在共享的解释器上，拿不到一个同一用户的其他进程读不到的钥匙串条目。所以 README 建议：这台机器上也跑 agent 时，令牌只放在内存里。
- 没在 Windows 上测过，所以没有声明 `platform.os`，默认只是 macOS 和 Linux。

**行为上的取舍**：
- 连不上 Multica 时，页面显示「未连接」或「暂不可用」，不拿旧数据或假数据充数。
- agent 提到的 commit 或分支，App 不做校验，只标成未核实，要用户自己检查后再确认。
- 取消还没在 Multica 上建出任务的排队项时，取消不了。取消后，Multica 上的 issue 仍显示 `todo`（这是 Multica 自己的行为）。
- agent 掉线时，App 只报告，不自动迁移；由用户选择重跑、取消或等待。
- Kiro Crew 默认 agent 的普通对话有 App 的工具（Kiro Crew 把 App 的 MCP server 加进默认 agent）。Bot 自己的对话没有：它只挂 Kiro Crew 自己的 MCP server。owner 在 Bot 的高级设置里加上 App 的 `agent-space` 服务器后，这个 Bot 派出的 worker 会话就有，所以 Bot 通过 worker 交出，worker 要传 Bot 的 `bot_slug`。普通对话里没有 `bot_slug`，任务不会叫醒 Bot，也不上仪表盘。任务上记录的 Bot 身份是自报的，后台不验证。
- 确认、取消、重跑等写操作的「同意」，是该对话里 Kiro Crew 的逐次工具审批，加上 agent 自己设置的 `user_confirmed`；App 核实不了后者，所以不要自动批准 `agent-space` 的工具。

**不在范围内**：
- App 不创建 Multica agent，不启动或停止机器，也不调用 AWS。
- `deploy/` 里的部署模板，由用户在自己的 AWS 账号里自己执行，费用和权限也由用户自己负责。

**发布前还没做的**：
- 公开仓库是 `aws-samples/sample-agent-space-multica`，`app.json` 的 `links` 已指向它（0.6.0）；
- 从公开 git 地址免凭证安装 v0.7.0 的自测，要在发布这个 tag 之后做。

## 6. 上架申请模板各字段建议

商店对外展示的是英文字段，而且是在发布时从 App 仓库的 `app.json` 读出来的，不是从 issue 里抄。按发布指南的说法，`description` 在 Discover 列表里截成一行、卡片上截成两行，详情页显示全文。下表的「建议填写」列给出英文原文，中文说明给审核人参考。

| 模板字段 | 是否必填 | 建议填写 | 说明 |
|---|---|---|---|
| Existing issues | 必勾 | 勾选 | 先确认没有重复申请 |
| App name | 必填 | `agent-space-multica` | 必须和 `app.json` 的 `name` 一致 |
| Git repository URL | 必填 | `https://github.com/aws-samples/sample-agent-space-multica` | 公开、能免凭证 https clone |
| Ref to pin | 必填 | `v0.7.0`，或者这个 tag 对应的 40 位 commit SHA | 模板接受分支、tag 或 SHA，写 SHA 最稳；建议和 `app.json` 的 `version` 对应，商店显示的版本号是从 `version` 读的 |
| Display name | 必填 | `Agent Farm` | 和 `displayName` 一致 |
| Summary | 必填 | `Hand a step to a cloud or teammate agent, and get the verified result back into your Kiro Crew flow, exactly once. Sample code for demonstration and evaluation only, not for production use.` | 纯文本，和 `app.json` 的 `description` 逐字相同，这样 issue 和商店显示的内容一致（商店显示的是 `description` 全文；0.6.0 在末尾加了「仅用于演示和评估，不适用于生产环境」的说明）。中文意思：把一步交给云上或同事的 agent，结果核对过后回到你的 Kiro Crew 流程，而且只回来一次。「需要自建 Multica、不需要 AWS 账号」这两点写在条目的 `note` 里，供维护者参考 |
| Category and tags | 必填 | `agents-automation; agents, automation, orchestration, multica` | 主分类是 Agents & Automation；标签和 `app.json` 的 `tags` 一致 |
| Author name and profile URL | 必填 | `Amazon Web Services — https://github.com/aws-samples` | `app.json` 的 `author` 已定为「Amazon Web Services」（0.5.6）；维护者写进条目的 `author` 会覆盖 manifest 里的 `author` |
| License | 选填 | `MIT-0` | 仓库里有 `LICENSE` 和 `NOTICE` |
| Ready-to-paste entry | 选填 | 见下面的 JSON | 按 authored schema 写；`displayName`、`summary`、`tags`、`version` 这些字段不能写在条目里，发布时从 `app.json` 读 |
| Review checklist（7 项） | 必勾 | 前 6 项可以勾；第 7 项「能从本地 clone 干净地安装并启用」要等公开仓库建好、从 git 地址自测通过后再勾 | 依据见 4.3 |

```json
{
  "name": "agent-space-multica",
  "source": { "type": "git", "url": "https://github.com/aws-samples/sample-agent-space-multica", "ref": "v0.7.0" },
  "author": { "name": "Amazon Web Services", "url": "https://github.com/aws-samples", "kind": "organization" },
  "categories": ["agents-automation"],
  "note": "Python backend, cron and MCP server (trust prompt on enable). Needs a self-hosted Multica; no AWS account. MIT-0, pinned to v0.7.0. Reviewer notes (Chinese): REVIEW_GUIDE_zh.md at the repository root."
}
```

**商店里的英文展示文案**（来自 `app.json`，发布时自动读取，列在这里方便对照）：

- 显示名：`Agent Farm`
- 简介（`description` 全文；列表截一行，卡片截两行，详情页显示全文）：`Hand a step to a cloud or teammate agent, and get the verified result back into your Kiro Crew flow, exactly once. Sample code for demonstration and evaluation only, not for production use.`
- 标签：`agents`、`automation`、`orchestration`、`multica`
- 中文本地化（安装后在 App 内显示，商店列表暂不带 `l10n`）：显示名「Agent Farm」；简介「把活交出去，结果自己回来：本地一步交给云上或同事的 agent，任务真正结束、结论核对过，才回到你的流程，而且只回来一次。仅用于演示和评估，不适用于生产环境。」
