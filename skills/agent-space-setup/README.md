# agent-space-setup：让 AI 帮你搭

中文 · [English](README.en.md)

> **仅用于演示和评估，不适用于生产环境。** 它搭出来的是示例环境，请在非生产账号里使用，使用前自行审阅、测试生成的脚本。

这个 skill 随 Agent Space 一起安装。它让 Kiro Crew 里的 agent 用对话帮你在**你自己的 AWS 账号**里搭好 Agent Space 需要的东西：

| 流程 | 建出什么 |
|---|---|
| `private` | Multica 控制面，内网模式：只能从这台电脑经两个 SSM 端口转发打开，云上运行时接不进来 |
| `public` | Multica 控制面，公网模式：在你自己的域名上走 HTTPS，同事和云上运行时都能连 |
| `ec2` | 云上 runner：你账号里的一台 EC2，注册成 Multica 运行时，用 Bedrock 跑 Claude Code |
| `agentcore` | AgentCore 运行时（试点）：AgentCore Runtime，加一台小的 bridge EC2 |

## 怎么用

- 在 Agent Space 里点「让 AI 帮我搭」：
  - 连接页「还没有 Multica？」卡片上有这个按钮；
  - Agents 页「准备运行时」里，选了云上 runner 或 AgentCore 之后也有。
- 点了之后会新开一个 Kiro Crew 对话，消息已经填好，你自己按发送。
- 也可以在任何对话里直接说「用 agent-space-setup skill 帮我搭 Multica（内网）」。

agent 会这样做：
1. 先问你的情况：用哪个 AWS profile 和区域、是不是生产账号、部署名、机型、域名和证书、网络、模型等；
2. 把参数文件写在工作目录里，把每一步写成一个脚本，放在 `bot-setup/` 下：
   - Multica：工作目录 `~/multica-control-plane`，参数文件 `multica-params.json`；
   - 运行时：工作目录 `~/agent-space-deploy`，参数文件 `my-deploy.json`；
3. 每次只给你一行命令，例如 `bash ~/multica-control-plane/bot-setup/03-private-deploy.sh`，由你在自己的终端里运行；
4. 你把输出贴回对话，它判断成了没有、出错了下一步怎么做。

这两个工作目录和参数文件，和 App 里的分步向导用的是同一套，所以随时可以在 agent 和向导之间切换。

## 它不会做的事

- **不调用 AWS，也不调用 Multica**，只读的命令也不跑。所有命令都由你自己运行，核对状态也是写成脚本给你跑。
- **不碰任何凭证**：不要 PAT、验证码、密码、AWS 密钥。运行时 owner 的 PAT 在 `b3` 那一步由你在终端里输入，输入时不显示；SMTP 密码放在 Secrets Manager 里，agent 只看到它的 ARN。
- **写 AWS 之前一定停下来**，等你输入 `yes`。脚本自己会问一次，里面调用的部署脚本还会再问一次。agent 不会替你回答。
- **清理只给命令，不代跑**：会删掉什么，脚本会先列出来，再等你输入 `yes`。

## 依据

- 参数名和步骤只来自 App 里的 `deploy/`：
  - `multica-control-plane/template.yaml` 和 `multica-cp.sh`；
  - `ec2-runner/stack-runner.yaml`；
  - `agentcore-bridge/deployment/stack-c-bridge.yaml` 和 `provision.sh`。
- `backend/tests/test_setup_skill.py` 检查 `SKILL.md` 列出的参数和三份模板的 Parameters、`provision.sh` 的参数键完全一致，并且它让 agent 运行的每一步都是脚本里真实存在的步骤。
- 以后 Multica 控制面会尽量改为指向 Multica 官方的安装方式，我们只保留 EC2 runner、AgentCore bridge 和连接 App 要用的参数。到时这个 skill 跟着改。
