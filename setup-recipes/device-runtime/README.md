# 配方 `device-runtime`：把这台电脑接成运行时

中文 · [English](README.en.md)

> **仅用于演示和评估，不适用于生产环境。** 使用前请自行审阅、测试 agent 写的脚本。

> **开始之前**：这份配方把你自己的电脑变成 Multica 运行时。指派到它上面的 agent 会按 issue 里的文字行事，用的是你在这台电脑上的本地权限。所以只接你自己掌控的 workspace，并让这个运行时的 `shared_with` 保持为空（不要在 Multica 里把它共享给别人）。

- **做什么**：用这台电脑上的 Multica CLI（v0.11.0）登录到你的 Multica，再用 `device-<短名>` 这个设备名启动 daemon，让 agent 能在这台电脑上跑。脚本只运行你自己装好的 CLI，不下载任何东西。
- **前提**：
  - CLI v0.11.0 由你自己按用户指南 §3.2 装好：从发布页下载，并按 `checksums.txt` 核对过；
  - 这台电脑能打开 Multica 的 API 地址；
  - 你能在这台电脑的浏览器里登录 Multica。
- **只做这台电脑**：同事的电脑不在这份配方里。
- **大约要多久**：装好 CLI 后约 10 分钟。
- **哪些步骤要你输入 `yes`**：
  - `setup`：配置 CLI、在浏览器里登录，并启动 daemon。它会在 Multica 里登记这台电脑；
  - `daemon`：按设备名重启 daemon。
- **验收**：
  1. 状态脚本显示 daemon 在运行；
  2. Agent Space 的 Agents 页上，`device-<短名>` 显示在线；
  3. 在 Multica 里给它建一个 agent，交一个小任务，结果回来一次。
- **清理**：停掉 daemon，要输入 `yes` 才执行。运行时在 Multica 里保留、显示离线。
- **状态**：试点，还没有从头实测过。
