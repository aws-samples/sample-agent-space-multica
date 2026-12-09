# EC2 runner（参考实现）

中文 · [English](README.en.md)

> **仅用于演示和评估，不适用于生产环境。** 这里的模板和脚本是示例代码，使用前请自行审阅、测试并按需修改。在你账号里运行的资源由你负责，见 [AWS 责任共担模型](https://aws.amazon.com/compliance/shared-responsibility-model/)。

> **费用。** 下面这些资源存在期间都会计入你的 AWS 账单：runner EC2 实例（默认 `t3.medium`）和它的 EBS 卷、它所在子网用的 NAT 网关（如果是为它新建的）、它执行任务时调用的 Bedrock 模型、S3 制品桶、Secrets Manager secret 和 CloudWatch 日志。Multica 前面的内部 ALB 另有费用。请按你所在区域查看 AWS 价格页面，用完后运行 `cleanup`。

**App 自带 CloudFormation 参考模板（在 App 目录的 `deploy/` 下），按自己的需求修改即可。** 这台 EC2 上跑一个普通的 `multica daemon` 和真正的 Claude Code。Claude Code 用实例角色调用 Bedrock，实例角色只能调用你指定的那一个推理配置文件。在 Multica 里，它显示为运行时 `Claude (ec2-<部署名>-rt-<用途>)`；App 按 `ec2-` 前缀认出它是云上 runner。

部署用的是和 AgentCore 同一个参考脚本：`agentcore-bridge/deployment/provision.sh`，参数文件里写 `PLATFORM=ec2`。两个目录都随 App 一起安装；先把 `deploy/agentcore-bridge` 和 `deploy/ec2-runner` 一起复制到 `~/agent-space-deploy`，命令都在那里执行（命令见 `agentcore-bridge/DEPLOY.md`「前提条件」第 5 条，向导第 2 步给出的是同一条；其他获取方式和必需文件见 App 文档 `USER_GUIDE.md` §3.6「获取部署文件」）。App 的「准备运行时 → 云上 runner」向导会生成这个参数文件（`my-deploy.json`）和要执行的命令。参数、网络、部署前检查（cfn-lint、cfn-guard、shellcheck、`validate-template`）、成功判据、回滚，见 `agentcore-bridge/DEPLOY.md`；两条路径相同的地方不再重复。

## 组成

| 文件 | 作用 |
|---|---|
| `stack-runner.yaml` | runner stack：一台 EC2（AL2023 x86_64、IMDSv2、没有公网 IP、EBS 加密）、实例角色、没有入站规则的安全组、日志组。UserData 从 stack A 的桶下载 runner 包，核对 sha256，然后执行 `install.sh` |
| `install-runner.sh` | 在 bundle 里叫 `install.sh`，由 UserData 以 root 执行，可以重复执行：装系统包，建 `mdaemon` 用户；下载 Multica CLI 和 Claude Code，都核对 sha256（Claude Code 取自 PyPI 上 `claude-agent-sdk` 的 linux x86_64 wheel 里自带的二进制）；建 venv；装两个 systemd unit；配置 CloudWatch Agent（像令牌的行直接丢弃） |
| `asx-runner-daemon.service` | 以 `mdaemon` 身份运行 `start-runner-daemon.sh --profile runner`。`ExecStartPre` 以 root 身份执行 `asx_acb_host.py write-profile`：从 Secrets Manager 读取 PAT，写进 0600 的 profile；写之前拒绝任何符号链接 |
| `asx-runner-share.service` | oneshot：运行时注册以后，把 `SHARED_WITH` 里的成员加进 `shared_with`。和 AgentCore bridge 用的是同一个 `asx_acb_host.py share`：只增不减，可以重复执行，失败时 unit 显示 failed |
| `start-runner-daemon.sh` | 设置 `--device-name ec2-<RUNNER_NAME>`，其中 `RUNNER_NAME` 是 `<部署名>-rt-<用途>` |

runner 包用 `python3 agentcore-bridge/build_bridge_bundle.py --kind runner --out <目录>/runner-bundle.tgz` 构建；`provision.sh a` 会自动构建并上传。

## 和 AgentCore 路径的区别

| | EC2 runner | AgentCore |
|---|---|---|
| stack | A + runner stack | A + B + C |
| 谁执行任务 | 这台 EC2 上的 Claude Code | AgentCore 的 microVM（bridge 只是转发） |
| 模型调用 | 实例角色：只能调用 `MODEL_ID` 这一个推理配置文件，以及只能通过它调用背后的基础模型 | 执行角色（stack B） |
| 实例角色的权限 | 读这一个 secret；Bedrock 调用（同上）；写自己的日志组；读 runner 包这一个对象 | 读这一个 secret；对这一个 Runtime 调用和停止；写日志；读 bundle |
| MCP、skills、`custom_env` | 和本地 daemon 一样，由 Multica daemon 处理 | 不转发（V6） |
| 步骤 | `check → a → b3 → c → net → verify`（没有 b） | `check → a → b3 → b → c → net → verify` |

## 安全要点

- 安全组没有任何入站规则，实例没有公网 IP，也没有 SSM。
- 出站规则：443 端口经 NAT 访问 Bedrock、Secrets Manager、Logs、S3、软件源和 git 远端；53 端口访问 VPC DNS；另有一条可选规则，只放行到 Multica API 前面的安全组。
- PAT 只放在 Secrets Manager 里；UserData、参数默认值和 stack 输出里都没有它。
- Claude Code 以 `mdaemon` 身份运行，任务在 `/srv/asx-runner/home` 下面执行。这台机器上跑的 agent 能读写这个目录，所以不要在共享运行时上的 agent 里放 secret。
- **runner 上的 Claude Code 能读到 owner PAT。** 它以 `mdaemon` 身份运行，存 PAT 的那份 0600 daemon profile 也属于 `mdaemon`；而且实例上的任何进程都能经 IMDS 拿到实例角色的凭证，这个角色可以读 Secrets Manager 里的 PAT secret。所以 agent 的任务（或混进任务里的提示注入）能拿到 PAT，以运行时 owner 的身份操作 Multica。这就是 owner 必须用专用的低权限 member 账号（不是真人、不是 admin）、`SHARED_WITH` 里只放你信得过、可以用这台机器的人的原因。

## 使用前检查清单

- [ ] `aws sts get-caller-identity` 显示的是你要用的账号；`deploy` 和 `cleanup` 开头也会打印它，等你输入 yes。
- [ ] `check` 通过：子网有 `0.0.0.0/0 → nat-…` 的路由；没有出现 `WARN: VPC_DNS_CIDR should be …`。
- [ ] `MULTICA_SERVER_URL` 是 runner 子网能访问到的地址，不是回环地址：公网模式控制面的 `https://<DomainName>`，或者内部 ALB。控制面开了 WAF 白名单时，runner 子网 NAT 网关的公网 IP 已经加进 `AllowedCidrs`。
- [ ] 走内部 ALB 时，`net` 打印的那条入站规则你已经审阅并加上；如果是在实例开机大约 10 分钟之后才加的，已经用 `aws ec2 reboot-instances` 重启过一次。
- [ ] runner stack 到了 `CREATE_COMPLETE`。`verify` 里能看到 `bootstrap done`，以及 `shared runtime …` 或 `nothing to change`；Multica 里 `Claude (ec2-<部署名>-rt-<用途>)` 在线。
- [ ] 运行时 owner 是专用的 member 账号，不是真人账号，也不是 admin；`SHARED_WITH` 里只有该用这台机器的人。
- [ ] 你知道怎么停：`cleanup` 会列出每个 stack 里的资源和保留下来的东西，输入 yes 才删除；PAT 在 Multica 里吊销，secret 你自己删。

## 安全自查

下面引用的测试是 `agentcore-bridge/tests` 里的模板检查。它们要先装 cfn-lint（`python3 -m pip install cfn-lint==1.61.0`）才会跑，没装时显示 `skipped`，这时这几项不算核对过。跑法和判据见 `agentcore-bridge/DEPLOY.md`「测试」一节。

- [ ] 安全组没有入站规则，实例没有公网 IP，强制 IMDSv2，EBS 加密，没有 SSM（`test_runner_and_params`，cfn-guard `EC2_INSTANCE_NO_PUBLIC_IP`）。
- [ ] 实例角色只挂本 stack 自己的一个托管策略：一个 secret、一个推理配置文件（基础模型只能经由它调用）、自己的日志组、runner 包这一个对象（`test_role_is_least_privilege`，cfn-guard `IAM_NO_INLINE_POLICY_CHECK`、`IAM_POLICY_NO_STATEMENTS_WITH_FULL_ACCESS`）。
- [ ] PAT 不在参数文件、UserData、模板、stack 输出或日志里：b3 隐藏输入，经 0600 临时文件存进 Secrets Manager；CloudWatch Agent 丢掉像令牌的行。
- [ ] Multica CLI、Claude Code 和 runner 包都按固定的 sha256 核对后才安装。
- [ ] 部署用的是最小权限的 profile（见 `DEPLOY.md`「部署前检查」第 0 项的权限清单），不是长期有效的 root 或 admin 密钥。
- [ ] 模板不改 Multica 一侧的任何安全组；那条入站规则只放行 runner 的安全组，并且由你审阅后自己添加。
- [ ] 部署前检查（cfn-lint、cfn-guard、shellcheck、`validate-template`）都满足 `DEPLOY.md` 里的判据。前三项可以用 `bash agentcore-bridge/lint.sh` 一次跑完，这个目录里的模板和脚本也在它的检查范围内。
- [ ] 你关注 Multica CLI 和 claude-agent-sdk 的发布；出安全修复时，更新模板里固定的版本和 sha256。
