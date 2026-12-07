# Agent Space 0.4.5 变更记录

- 工作项：it_0aca26a3。依据：`docs/agent-space-multica/REVIEW_0.4.3.md` §5 末尾「之后再排」：D-3 到 D-8、K-7、K-8、U-7、U-8、F-4、PX-6、PX-9、PX-12。每一条的问题、位置和建议改法按评审原文；PX-6、PX-9、PX-12 的原文在 `docs/agent-space-multica/REVIEW_0.4.2.md`（REVIEW_0.4.3 的 U-11 和 §1.1 只引用了它们）。
- 先对照 `archive/agent-space-multica/changes/CHANGES_0.4.4.md` 核对过现状：只有 D-8 是 0.4.4 已经修好的，F-4 在 0.4.4 里没有改。
- 本文路径都相对 `apps/agent-space-multica/`，另有说明的除外。
- 没有 commit，没有 push；没碰 AWS，没调 Multica 或 agent-space 的 MCP 工具，没读凭据。没有重建 `docs/site/`。
- 版本统一为 0.4.5：`app.json` 的 `version`、`ui/package.json`、`backend/mcp_server.py` 的 `SERVER_INFO`、`backend/server.py` 的 HTTP `Server` 头（`backend/tests/test_http.py` 里的断言跟着改）。`app.json` 的 `backend.entryPoint`（`backend/server.py`）和 MCP 入口（`backend/mcp_server.py`）没变，有测试。
- 面向用户的更新说明是新加的 `CHANGELOG.md`（D-7，见 §8）。

## 0. 一览

| 条目 | 结论 | 改了什么 | 测试 |
|---|---|---|---|
| K-8 | 已修 | 看板只按选中的 launch 查询其他表；没处理完的任务不受 100 条上限；每个 task 只留最新 50 条消息；旁路一轮只读一次看板 | `Fixes045` 4 项 |
| K-7 | 已修 | `backend/agent_tools.py` 拆成包 `backend/agent_tools/`（6 个模块）；`ui/src/App.tsx` 拆出 5 个文件。只动结构，不改行为 | `Fixes045.test_agent_tools_is_a_package_with_the_same_names`；原有 161 项后台、43 项 UI 测试全过 |
| F-4 | 已修（0.4.4 没改） | 兜底原因码改成中性的 `result_unverified`；默认说明不再提提交号 | `Fixes045.test_a_result_without_a_commit_never_mentions_one`，UI `0.4.5: …` |
| U-7 | 已修 | AgentCore 试点说明去掉「w2 实测」「REPORT-2」「LIVE-44」 | UI `0.4.5: …`，`0.4.3 docs fixes` 一条改了断言 |
| U-8 | 已修 | 「准备运行环境」向导的两个设置表单上方写明「仅预览，不会保存」 | UI `0.4.5: …` |
| PX-6 | 已修 | 未连接时引导卡收成一行；页签徽标不计 `reconnect` | UI `0.4.5: …` |
| PX-9 | 已修 | 「跑在 Claude (p0-control-plane)」改成「Claude · 在 p0-control-plane 上」 | UI `0.4.5: …` |
| PX-12 | 已修 | 「等你处理」超过 4 条时，其余折叠成「还有 N 条」 | UI `0.4.5: …` |
| D-3 | 已修 | `BOT_INTEGRATION_0.4.0.md` 抬头标成 0.4.0 设计记录，写明现行说明在哪、本文缺哪些 | — |
| D-4 | 已修 | ARCHITECTURE §3 补模块表、16 张表的清单、Bot → MCP → 请求队列 → 后台时序图；新增 §4.6 | 站点构建到 scratch 做链接检查，0 个问题 |
| D-5 | 已修 | UX_REDESIGN §11 工具补到 9 个，注明 `launch_again` 不是工具 | — |
| D-6 | 已修 | DEPLOYMENT_GUIDE_CN 顶部补注、锚点；ARCHITECTURE 脚本路径；ARTIFACT_FLOW_RESEARCH 抬头；`web_login.py` docstring | — |
| D-7 | 部分修 | 新增用户向 `CHANGELOG.md`；README 导航分成两组并补齐漏掉的文档。历史 CHANGES 没有移走，原因见 §8 | — |
| D-8 | **0.4.4 已修** | 不用改：那段注释随 `requeue_unacked` 一起删了（`archive/agent-space-multica/changes/CHANGES_0.4.4.md` §8 K-1），`backend/bridge.py` 里已经没有「V17 unproven」 | `grep` 无结果 |

测试数字：
- 后台 `python3 -m unittest discover -s tests`：167 项全过。0.4.4 是 161 项，新增 `Fixes045` 6 项。
- UI `npm test`：44 项全过。0.4.4 是 43 项，新增 1 项。
- `npx tsc --noEmit` 通过；`ui/dist` 已重新构建（`npm run build`）。
- 宿主内存紧张，以上都是串行跑的。

## 1. K-8：看板查询

- **问题**（评审原文）：
  - 每次生成看板都全表读 tasks、messages、resumptions、artifacts，再做嵌套过滤。页面最快每 10 秒读一次；每轮同步后 `follow_up` 和 `push_all` 各算一遍；每处理完一个 Bot 请求又算一遍。
  - `launches` 有 `LIMIT 100`，第 101 个以前的任务从看板和 MCP 的 `find` 里消失，它们还没确认的结果也就没法经 MCP 确认。
- **改法**：
  - `backend/bridge.py` 的 `snapshot`：
    - 先选 launch：最新 `SNAPSHOT_LAUNCHES`（100）个，加上所有没处理完的。没处理完指没被「不再处理 / 放弃」，而且没关闭或者有结论待确认（`resumptions.local_ref IS NULL`）。这些不管多老都在。
    - 其余 9 张表只按选中的 id 查：`… IN (SELECT value FROM json_each(?))`，id 列表作为一个 JSON 参数传入，没有参数个数上限。`local_marks` 和 `messages` 按这些 launch 的 task id 查。
    - 查出来以后一次性按 launch 和 task 分组，不再对每个 launch 扫一遍全部 tasks、resumptions、messages。
    - messages 用窗口函数只取每个 task 最新 50 条，而且只在 `include_multica` 时才查（原来不管用不用都全表读）。
    - `runtimes` 仍然全读：这是目录，量小，卡片要按 runtime_id 查。
  - 消息上限：`_pull_messages` 写入后删掉同一个 task 里比最新 `MESSAGES_KEPT`（50）条更老的。下次拉取的游标 `MAX(seq)` 总在保留的那 50 条里。卡片仍显示最后 20 条（`ATTEMPT_MESSAGES`），不受影响。
  - 同一轮共用一次看板：`backend/bot_records.py` 新增 `pass_view(bridge)`，第一次用时读 `(connection, snapshot, catalog)`，之后复用。`BotRecords.run` 把它交给 `push_all` 和 `follow_up`。两个方法单独调用时（测试里就是这样）自己读一次，参数可选，签名兼容。
  - `run` 现在自己给每一步命名（`push_all`、`follow_up`、`refresh_crew_bots`），不再用 `step.__name__`。真实运行时三个名字和原来一样；只有测试里把某一步换成 lambda 时，记下的名字从 `<lambda>` 变成了那一步本来的名字。`Fixes043.test_bot_records_failure_does_not_hide_the_board` 跟着改了断言。
- **没做**：
  - 评审说的「audit 设上限」没做。0.4.4 起（K-2）看板已经不读 audit，它不影响看板开销；删审计记录是留存策略，需要另行决定。
  - 已经结束的老任务超过 100 个后仍不上看板，本机记录还在。这个上限写进了 ARCHITECTURE §4.6 和 `CHANGELOG.md`。
- **行为变化**：
  - 以前：一个待确认的任务排到第 101 个以后，会从看板和 MCP 里消失。现在它一直在，确认以后才按 100 条的规则退出看板。
  - 以前每个 task 的消息摘要在本地无限增长，现在只留 50 条。看板本来就只用最新 50 条。
- **涉及文件**：`backend/bridge.py`、`backend/bot_records.py`、`backend/tests/test_mcp.py`。
- **测试**（`Fixes045`）：
  - `test_an_unfinished_task_stays_on_the_board_past_the_newest_100`：一个待确认的任务排到 100 个更新的任务之后，仍在看板上，`get_task` 能读，`confirm_result` 返回 `continue_step: true`。确认以后它退出看板。同样老的已结束任务不在看板上。
  - `test_the_snapshot_reads_only_the_chosen_launches_rows`：插入一条不属于任何看板任务的 resumption，snapshot 不变。
  - `test_each_task_keeps_its_newest_50_messages`：拉 120 条只留 71–120；再来 1 条，留 72–121。
  - `test_one_side_path_pass_reads_the_board_once`：有 Bot 主人时，`run` 一轮只调一次 `snapshot`，没有旁路错误。

## 2. K-7：拆文件（只动结构）

- **问题**（评审原文）：`agent_tools.py`（0.4.4 时 969 行）和 `App.tsx`（1176 行）文件过大，职责混杂。
- **后台**：`backend/agent_tools.py` 换成包 `backend/agent_tools/`。

  | 模块 | 行数 | 内容 |
  |---|---|---|
  | `__init__.py` | 30 | 把下面各模块的名字全部转出来；调用方仍然 `import agent_tools`，用法不变 |
  | `common.py` | 30 | `_now_iso`、`_age_s`、`_iso`、`SLUG_RE`、`APP_ROUTE`、`task_link` |
  | `queue.py` | 131 | 请求队列（`OPS`、`enqueue`、`drain`、`wait_request` 等）；`set_owner`、`set_app_launch`、`owners` |
  | `connection.py` | 114 | 同步档位、后台心跳、`connection_view`、`board_connection`、`integrations_view` |
  | `catalog.py` | 211 | runtime 类型、Multica 链接、`runtime_entry`、`agent_entry`、`model_of`、`capacity_of`、`directory`、Crew Bot |
  | `status.py` | 493 | 状态码、结果、按钮、`timeline_of`、`task_card`、`board`、`next_step`、`find` |
  | `records.py` | 30 | `bot_record` 和记录大小上限 |

  - 核对方法：拆分前后逐个顶层定义比较 AST（`ast.dump`），96 个名字一一对应、内容完全相同，没有多出或少掉的。拆分前的原文件备份在会话 scratch，没进仓库。
  - 模块之间没有循环 import：`status` 依赖 `catalog`、`connection`、`common`；`records` 依赖 `status`。
  - `queue.py` 在包里，`import queue` 仍然拿到标准库的 queue，不会被它顶掉。
  - 有两条测试按文件名读源码，改成读整个包：
    - `Protocol.test_mcp_server_never_touches_credentials_or_network`：MCP 进程不 import `credentials` 和 `runtime`，不联网。现在检查 `mcp_server.py` 加上 `agent_tools/*.py` 全部 7 个文件。
    - `BoardStatusCodes.test_no_aws_or_cloudformation_anywhere_in_the_backend`：检查范围加上 `agent_tools/*.py`。
  - 从 App 目录直接起 `python3 backend/mcp_server.py` 做过冒烟：`initialize` 返回 `agent-space 0.4.5`，`tools/list` 是原来的 9 个工具。
- **界面**：`ui/src/App.tsx` 从 1176 行降到 361 行，只留任务台和根组件。拆出 5 个文件：

  | 文件 | 行数 | 内容 |
  |---|---|---|
  | `Shared.tsx` | 137 | `API`、`backendDiagnosis`、`friendlyError`、`Drawer`、`ConfirmDialog`、`isOnline`、`kindWord`、`ModelLine`、`HowToCheck`、`RuntimeCheck`、`NoLinkNote`、`syncAgo` |
  | `Connect.tsx` | 235 | 连接表单和抽屉、连接药丸、未连接首屏、首次引导、集成状态、同步条 |
  | `Launch.tsx` | 72 | 交出表单 |
  | `Wizards.tsx` | 310 | 「准备运行环境」和「新建 agent」两个向导 |
  | `Agents.tsx` | 123 | Agents 页签 |

  - 核对方法：拆分前后除 import 行以外逐行比较，原文件的每一行都在拆分后的文件里，只是有的前面多了 `export`。
  - vite 入口仍是 `src/App.tsx`，没改。
  - `test_bridge.UiBackendRouteContract` 原来只在 `App.tsx` 里找 `${API}/…` 调用，现在读 `ui/src/*.tsx` 全部文件。拆分后 `/connection`、`/login/*`、`/launch` 这几个调用在 `Connect.tsx`、`Launch.tsx` 里。
- **没做**：`ui/src/copy.ts`（1483 行）没拆，评审只点名了 `agent_tools.py` 和 `App.tsx`。`bridge.py` 也没拆。

## 3. F-4：「待你确认」的兜底说法

- **核对**：0.4.4 没改这一条。`agent_tools.confirm_reason` 最后一行仍是 `return "commit_unverified"`，中文默认说明仍是「提交号还需要你确认」。
- **问题**（评审原文）：0.4.1 起交付说明写明不需要提交 commit。只要 `confirm_reason` 前几种都不命中，就会落到兜底的 `commit_unverified`，用户读到的是一个根本不存在的提交号。
- **改法**：
  - 后台 `agent_tools/status.py` 的 `confirm_reason`：只有结论里真带了 `commit_sha`，原因码才是 `commit_unverified`，这条原来就是这样。最后的兜底改成中性的 `result_unverified`。
  - 界面 `copy.ts`：
    - 状态表里 `needs_confirm` 的默认说明改成「结论已回，归属已核对，看过再确认。」，英文是「The result is back and matched to this task. Read it, then confirm.」。
    - `confirmMeaning` 新增 `commit_unverified` 一条：「结论已回，归属已核对；agent 报了一个提交号，App 没有核对，请先看一眼再确认。」原来提交号的说法只用在这里。
    - `result_unverified` 和其他不认识的码，用状态表的默认说明。
  - `Detail.tsx` 只改了一句注释。
  - MCP `next_step` 对这个码走的是原来的通用分支（「the commit is NOT verified」，指 `result.artifacts` 里可能有的 commit），没改。
- **涉及文件**：`backend/agent_tools/status.py`、`ui/src/copy.ts`、`ui/src/Detail.tsx`；文档 `BOT_INTEGRATION_0.4.0.md` 抬头、ARCHITECTURE §4.6、USER_GUIDE §5.5 的例句。
- **测试**：
  - `Fixes045.test_a_result_without_a_commit_never_mentions_one`：空记录给 `result_unverified`，有 `commit_sha` 给 `commit_unverified`，v2 给 `text_only`。
  - UI `0.4.5: …`：两种语言的默认说明里都没有「提交号 / commit」；`commit_unverified` 的说明里有。
  - 示例数据 `board.example.json` 没有变：里面那条 `commit_unverified` 的任务真带了提交号。重新生成后和原文件逐项比较，除了时间戳没有差别，所以保留了原文件。

## 4. U-7、U-8：文案

- **U-7**（评审原文：用户能看到的 AgentCore 文案里带着内部证据名「w2 实测」「REPORT-2」「LIVE-44」）：
  - `flowA.agentcoreSoon` 两种语言都改成只写结论：
    - 已实测验证：经 Multica 单次派发、长任务（约 3 分钟）、取消、结论接回 App 看板。
    - 还没验证：长时间运行（无进展看门狗和时长上限）。
  - 原来关于取消后 issue 仍显示 todo 的说明保留。证据名留在文档里（README、ARCHITECTURE §10.7）。
  - `0.4.3 docs fixes` 那条测试原来断言文案里有 `LIVE-44`，改成断言有「已实测验证 / Verified live」。新测试断言没有 `w2`、`REPORT-<n>`、`LIVE-<n>`。
- **U-8**（评审原文：向导让用户填机型、模型、认证方式、Secret ARN、并发、时段，但 A4 是占位，这些值不保存也不使用）：
  - 按评审建议的第二种做：在表单上方写明「仅预览，不会保存」。
  - A3（名称、机型、并发、时段）和 A3b（模型、调用方式、Secret ARN）两个表单上方，各加一条提示：「仅预览，不会保存：这些设置不会发到任何地方，关掉或完成向导之后就没了。这里先展示将来「在 AWS 创建」做好以后会问哪些设置。」
  - 提示用 `aria-describedby` 关联到表单。字段本身没改成只读：A3 的名称还用于「个人电脑」那条路给出的 `multica daemon start --device-name …` 命令。
- **涉及文件**：`ui/src/copy.ts`、`ui/src/Wizards.tsx`、`ui/tests/board.test.ts`。

## 5. PX-6、PX-9、PX-12（原文在 REVIEW_0.4.2）

- **PX-6**（未连接时有两个「第一步」，页签徽标数里含 reconnect）：
  - `Connect.tsx` 的 `PermissionGuide` 加 `compact`。未连接时不再显示大卡片，只显示一行「连上之后还要在 App 详情页批准 N 项（可以稍后）。」N 是引导本来要列的项数。
  - 未连接首屏用 compact。有任务但没连接时（「等你处理」第一条是重新连接），也用 compact。
  - 本来什么都不用批准时，这一行也不出现。
  - 「任务台」页签的徽标改用 `board.ts` 的 `badgeCount`，不计 `reconnect`：没连接这件事首屏的标题已经说了。「等你处理」列表里仍有那一条，标题旁的计数也不变。
- **PX-9**（agent 下面写「跑在 Claude (p0-control-plane)」，读起来像跑在 Claude 上）：
  - 交出表单里，agent 选项下面那一行和「交出后会发生什么」，都用 `lanes.ts` 已有的 `splitRuntime` 把 Multica 的「执行端 (设备名)」拆开。
  - 拆开后写成「Claude · 在 p0-control-plane 上」，英文是「Claude · on p0-control-plane」。
  - 名字不是这种格式时，仍写「跑在 <名字> 上」。
  - `launch.runsOn` 的参数改成 `(device, executor)`；`launch.preview` 不再自己加「跑在」。
- **PX-12**（「等你处理」超过 5 条时把五列看板挤到第一屏以下）：
  - `board.ts` 新增 `NEEDS_SHOWN = 4` 和 `splitNeeds`。
  - 前 4 条照常显示，其余收进 `<details>`「还有 N 条」，点开后显示。按钮、顺序和每一行的内容都不变。
  - 新增一条 CSS `.ms-needs__more`。
- **涉及文件**：`ui/src/App.tsx`、`ui/src/Connect.tsx`、`ui/src/Launch.tsx`、`ui/src/board.ts`、`ui/src/copy.ts`、`ui/src/styles.css`、`ui/tests/board.test.ts`。
- **没核实**：三处都没有截图走查，只有单测和类型检查。

## 6. D-3、D-5、D-8

- **D-3**（`BOT_INTEGRATION_0.4.0.md` 停在 0.4.0）：
  - 按评审推荐的第二种做：抬头加一段，标成「0.4.0 设计记录，不再随版本更新」，现行说明以 ARCHITECTURE §4.4、§4.5 和 `skills/agent-space-tasks/SKILL.md` 为准。
  - 列出本文没写的：`dismiss_task`；`abandon`、`launch_again` 两种动作；`buttons`、`card_action`、`bot_pickup`；`launch_failed`、`assign_<码>`；`result_unverified`；「`user_confirmed` 只是 Bot 的声明」。
  - 注明 §3.10 的失败原因表仍是现行的，UI 测试直接读它。所以这个文件没改名，也没移走。
- **D-5**（`UX_REDESIGN_0.4.md` §11 只列 8 个 MCP 工具）：补上 `dismiss_task`，写明共 9 个，注明 `launch_again` 不是工具。`dismiss_task` 是 0.4.0 定稿时加的（`archive/agent-space-multica/changes/CHANGES_0.4.0.md`）。
- **D-8**：**0.4.4 已修**，见 §0。

## 7. D-4、D-6：一行修改和架构说明

- **D-4**（ARCHITECTURE 没有 0.4 的模块表、表清单和 MCP 时序图）：
  - 抬头版本改成 0.4.5，说明改写成这次补了什么。
  - §3 组件表第 3 行：版本和测试数字改成 0.4.5、167 项、44 项。
  - §3「App 内部」模块表补 `runtime.py`、`artifacts.py`、`mcp_server.py`、`agent_tools/`（6 个模块各写一句）、`bot_records.py`，界面一行补上拆分后的文件。
  - 表清单从 8 张补到 16 张，每张一句说明，和 `bridge.py` 的 `SCHEMA` 一致。没写每张表是哪一版加的，因为不是每一张都能从变更记录里核实。
  - 新增图 1b「Bot 经 MCP 交出和确认（请求队列）」（mermaid 时序图）。它在 §3 里，位于 §4 的图 2 之前，所以编号叫 1b。
  - 新增 §4.6「看板读取和待确认原因（0.4.5）」，写 K-8 和 F-4。
- **D-6**（四处一行修改）：
  - D-12：仓库根下 `docs/DEPLOYMENT_GUIDE_CN.md` 顶部加醒目补注：基线 11-19，早于 P1 边界改写；`cp-sidecar` 已删除；「统一看板尚未实现」已过时，App 用法见 USER_GUIDE。评审说的 §6.3、§7 可移到 archive，这次没动。
  - D-21：同一文件的锚点 `#78-撤销级联60-sd13` 改成 `#78-撤销级联-60-sd13`。按 GitHub 的规则，从标题「7.8 撤销级联（≤ 60 s，D13）」推算出来的，没在渲染器里点过。
  - D-22：ARCHITECTURE 里 `scripts/run-F-evidence.sh` 改成全路径 `pilot/evidence/P3b/agentcore-dispatch/scripts/run-F-evidence.sh`，这个路径确实存在。按 REVIEW_0.4.2 D-22 的原文，`ARTIFACT_FLOW_RESEARCH.md` 抬头也加了一句：「调研于 0.4.0 之前，『App 侧要改』已由 0.4.1 实现，行号已偏移」。
  - D-18：`backend/web_login.py` 的 docstring 里「5 min deadline」改成「10 min deadline (LOGIN_TIMEOUT_S)」，常量本来就是 600。
- 这次改了 `server.py`（版本字符串）和 `web_login.py`（docstring），都是对外提供网络服务的代码，但只改了字符串，绑定地址、路由和鉴权都没动。

## 8. D-7：发布说明和导航

- **评审原文**：
  - 没有面向用户的 0.4.3 发布说明。
  - App 目录根下有 11 份 `CHANGES_*`、`IMPLEMENTATION_REPORT`、`FIX_BACKEND_NOT_READY`，会随 App 一起发给用户。
  - README 导航漏了 UX_REDESIGN、BOT_INTEGRATION、SKILL.md、TEST_MANUAL_LIVE。
- **做了**：
  - 新增 `CHANGELOG.md`：写给用户的滚动更新说明，覆盖 0.4.3、0.4.4、0.4.5，新版本在上面。评审给了两种办法，这里选了滚动 CHANGELOG，没有再加一份 `RELEASE_0.4.3.md`。
  - `docs/agent-space-multica/README.md`：
    - 「现在能做什么」的版本号改成 0.4.5。
    - 文档导航分成「用户文档」和「设计、架构与变更记录」两组。补上 CHANGELOG、SKILL.md、TEST_MANUAL_LIVE、UX_REDESIGN、BOT_INTEGRATION（注明是设计记录）、三份评审和 CHANGES_0.4.5。
  - `docs/agent-space-multica/USER_GUIDE.md`：只改了版本号（3 处）和 §5.5 状态框例句（F-4）。
- **跳过：历史 CHANGES 移到 `docs/…/history/`**。原因：
  1. 这些文件被很多文档按路径引用，包括同事 chat-158 正在改的 `docs/agent-space-multica/PUBLISHING.md`。移走就得改那份文件，这次不能碰。
  2. 本工作项的验收要求 `CHANGES_0.4.5.md` 留在 App 目录根下，和现有的放法一致。
  3. 移走以后，`docs/site/` 里对应的链接要重建才对得上，而重建由你统一做。
  - 建议和 K-11（`.archive/`、截图移出 App 目录）一起做，并先定好存放位置。
- **链接检查**：把站点构建到会话 scratch（`scripts/build_docs_site.py --out <scratch>`），`link_problems` 为空。`docs/site/` 本身没动。

## 9. 没碰的文件

- `docs/agent-space-multica/PUBLISHING.md`、`TEST_MANUAL_LIVE.md`、`tests/test_build_docs_site.py`、`docs/site/`（chat-158 负责）：没改。D-3 到 D-8 都不需要改这两份文档。README 导航只是链接到它们。
- 架构图脚本和 `.kiro/specs/.../rendered-diagrams/`（chat-159 负责）：没改。

## 10. 没做、没核实与风险

- 没在真实 Kiro Crew 宿主和真实 Multica 上走查，也没有截图走查。PX-6、PX-9、PX-12、U-8 的页面效果只有单测、类型检查和构建。
- K-8：
  - audit 没设上限（见 §1）。
  - 「没处理完的任务不受 100 条上限」本身没有上限。如果有人攒了很多从不处理的待确认任务，看板会跟着变大。
  - SQLite 的 `json_each` 和窗口函数要 3.25 以上的版本。本机是 3.50.1，宿主自带的 Python 一般都满足，但没在别的机器上验证。
- K-7：只动了结构。测试覆盖不到的界面路径（向导各步、Agents 页）靠逐行核对保证没变，没有点过。
- F-4：旧库里已经存下的结论不受影响，原因码每次都重新推导。外部有没有按 `commit_unverified` 做判断的调用方没查到（仓库里没有），Bot 侧的 SKILL.md 没有列这个码。
- `ui/package-lock.json` 的版本仍是 0.1.0，0.4.2 起就是这样，这次没动。

自检：本文只用仓库相对路径，没有家目录绝对路径，没有令牌、账号 ID 或实例 ID。
