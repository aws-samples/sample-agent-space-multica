# AgentCore 运行时部署说明（参考实现，V1–V8）

中文 · [English](DEPLOY.en.md)

> **仅用于演示和评估，不适用于生产环境。** 这里的模板和脚本是示例代码，使用前请自行审阅、测试并按需修改。在你账号里运行的资源由你负责，见 [AWS 责任共担模型](https://aws.amazon.com/compliance/shared-responsibility-model/)。

> **费用。** 下面这些资源存在期间都会计入你的 AWS 账单：bridge EC2 实例和它的 EBS 卷、它所在子网用的 NAT 网关（如果是为它新建的）、执行任务时的 AgentCore Runtime、这些任务调用的 Bedrock 模型、S3 制品桶、Secrets Manager secret 和 CloudWatch 日志。内部 ALB，以及下面 HTTPS 监听要用的 AWS Private CA，另有费用。请按你所在区域查看 AWS 价格页面，用完后运行 `cleanup`（见「回滚和删除」）。

**App 自带 CloudFormation 参考模板（在 App 目录的 `deploy/` 下），按自己的需求修改即可。** 下面的步骤是参考流程：平台 owner 在自己的终端、用自己的 AWS 凭证，开通一个 AgentCore 运行时，让它出现在 Multica 里。账号、网络、命名、模型这些都按你自己的环境来定，文中的 `<...>` 都是占位符。App 不参与开通：它只在「准备运行时 → AgentCore」向导里说明这些步骤，并在运行时在线后发现它（`kind=agentcore`）。

所有命令都由你来跑。参考脚本 `provision.sh` 部署 stack 时，先建一个**只用来预览的 change set**（不建也不改任何资源），列出变更，等你输入 `yes` 才执行。答其他任何内容，脚本都会删掉这个预览 change set，什么也不执行；如果是新 stack，它会留在 `REVIEW_IN_PROGRESS` 状态，里面没有资源，再跑一次这一步会接着用它，脚本也会打印清理命令。上传对象和写 secret 之前同样要输入 `yes`。脚本不用 SSM，不读凭证文件，也不打印 PAT。

工作原理（任务怎么从 Multica 到 AgentCore 再回来、模型允许清单、哪些配置会转发、凭证边界、代码导读）见 [`HOW_IT_WORKS.md`](HOW_IT_WORKS.md)。代码以 MIT-0 提供，见 [`LICENSE`](LICENSE)。

## 组成

| 部分 | 文件 | 建什么 |
|---|---|---|
| stack A | `deployment/stack-a-artifacts.yaml` | 私有、开版本、SSE-S3、只允许 TLS 的制品桶，存放 `runtime.zip` 和 `bridge-bundle.tgz` |
| stack B | `deployment/stack-b-runtime.yaml` | AgentCore 执行角色 + `AWS::BedrockAgentCore::Runtime`（里面是通用的 Claude Code）。bridge 用 stack C 时 `BridgeRoleName` 留空，**不往任何现有实例角色上挂策略** |
| stack C（新增） | `deployment/stack-c-bridge.yaml` | 一台单独的 bridge EC2。UserData 装 bridge，用 systemd 启动 `multica daemon`，设备名 `agentcore-<部署名>-rt-<用途>` |
| bridge bundle | `build_bridge_bundle.py` 打包 `launcher/` 和 `deployment/bridge-host/` | `install.sh`（装包、建用户、装 launcher 和 venv、写 unit）、`asx_acb_host.py`（取 PAT、注册后共享）、两个 systemd unit |
| 开通脚本 | `deployment/provision.sh` + `provision.env.example` | 按顺序执行 check → a → b3 → b → b4 → c → net → verify |
| 离线检查 | `lint.sh` | 什么也不建：一条命令跑完「部署前检查」的前三项 |

**为什么另建 stack C，而不是扩展 stack B：** bridge 主机和 Runtime 的生命周期不同。换 bridge 的实例类型、子网或重装主机时，不应该牵动 Runtime 和它的执行角色；反过来，换模型清单需要改 Runtime，也不必重建主机。拆开后，bridge 的调用权限挂在 stack C 自己的角色上，stack B 不再需要知道 bridge 在哪台机器上。

**为什么 bridge bundle 放在 S3：** EC2 的 UserData 上限是 16 KB，而 launcher 一个文件就有 32 KB。所以 UserData 只负责下载 bundle、核对 sha256、执行 `install.sh`。bundle 不含任何 secret，存放在 stack A 的私有桶里，实例角色只能读这一个对象。

## 前提条件

1. **AWS**：一个能建 CloudFormation、IAM 角色、EC2、Secrets Manager secret 的 profile（`aws sso login` 之后在 `AWS_PROFILE` 里填它的名字）。本机要有 AWS CLI v2 和 python3。角色名是固定的（`<DEPLOYMENT_ID>-exec`、`-bridge`、`-runner`），所以每个 change set 都带 `CAPABILITY_NAMED_IAM`。这个身份需要哪些权限（包括 `iam:CreatePolicy`），见下文「部署前检查」第 0 项。
2. **区域**：所在区域要支持 Bedrock AgentCore，并且能调用 `MODEL_ID` 这个推理配置文件。
3. **网络**：
   - **主机（bridge EC2 或 EC2 runner）要用它自己能访问到的地址连 Multica API，不能是 `127.0.0.1` 或 `localhost`**，脚本会拒绝这类回环地址。有两种常见做法：
     - 用 App 的 Connect 页「还没有 Multica？」引导建的控制面（App 自带的 `deploy/multica-control-plane`），选**公网模式**：`MULTICA_SERVER_URL=https://<DomainName>`，`MULTICA_API_SG_ID` 留空，走 443，不用加入站规则。控制面开了 WAF 白名单时，要把主机子网 NAT 网关的公网 IP（`/32`）加进它的 `AllowedCidrs`：`net` 会只读地查出这个 IP 并打印出来；把它写进 `~/multica-control-plane/multica-params.json` 的 `AllowedCidrs`（多个用逗号分隔），再在那里运行一次控制面的 `deploy`（它会先等你输入 yes 再更新）。主机放在控制面自己的 VPC 里（它的 `VpcId` / `PrivateSubnetId` 输出）时，出口是控制面的 NAT 网关，要加的是它的 `NatPublicIp` 输出。控制面的内网模式只有开着 SSM 端口转发的那一台电脑能连上，云上运行时接不进来；
     - 走内部 ALB（见下文「网络」）。ALB 安全组的入站规则请按自己的网络审阅后添加；
   - 主机放在一个**带 NAT 路由的私有子网**（`<subnet-id>`），经 NAT 出网；
   - 需要准备的值：Multica API 地址（`<multica-url>`）、内部 ALB 时还有它前面的安全组（`<alb-security-group-id>`）、VPC 和私有子网（`<vpc-id>`、`<subnet-id>`）；
   - 参考模板不修改 Multica 主机和它前面入口的任何配置。
4. **Multica**：
   - workspace id；
   - **一个专用的低权限 member 账号**（V1），用来当这个运行时的 owner。不要用 workspace owner，也不要复用别的运行时的令牌；
   - 用这个账号在 Multica 网页上生成一个 PAT（`mul_…`）。b3 会把它存进 Secrets Manager；
   - 要共享给哪些成员（V2）：他们的 Multica user id，多个用逗号分隔；不共享就填 `none`。
5. **部署文件**：模板和脚本随 App 一起安装，在 App 目录的 `deploy/` 下，不需要 clone 仓库。先把它们复制到你自己的目录 `~/agent-space-deploy`，之后的命令都在那里执行，这样 App 更新时不会动到你的参数文件和状态文件。AgentCore 只需要 `agentcore-bridge`；EC2 runner 还要 `ec2-runner`（`provision.sh` 和 stack A 在 `agentcore-bridge` 里）：

   ```
   mkdir -p ~/agent-space-deploy && cp -R "${KIROCREW_HOME:-$HOME/.kiro/crew}/apps/agent-space-multica/deploy/agentcore-bridge" "${KIROCREW_HOME:-$HOME/.kiro/crew}/apps/agent-space-multica/deploy/ec2-runner" ~/agent-space-deploy/ && cd ~/agent-space-deploy
   ```

   App 的向导第 2 步给出的是同一条命令（AgentCore 那一版只复制 `agentcore-bridge`）。以后再复制一次，会更新模板和脚本，但保留 `my-deploy.json` 和 `agentcore-bridge/deployment/live/` 下的状态文件。

   没装 App，或者 App 版本低于 0.4.7（那时还没有 `deploy/`）时，其他获取方式、每个目录的必需文件，统一见 App 文档 `USER_GUIDE.md` §3.6「获取部署文件」。

## 参数

两种写法任选其一，键名完全相同，都作为第一个参数传给脚本：

- App 的「准备运行时」向导生成的 JSON 文件（`my-deploy.json`）；
- 复制 `deployment/provision.env.example`，自己填。

文件里没有 secret。值里还留着 `<...>` 占位符时，脚本在调用 AWS 之前就会停下；JSON 里出现脚本不认识的键名（例如拼错了），也会停下。

| 参数 | 用途 | stack C / runner stack 参数 |
|---|---|---|
| `PLATFORM` | `agentcore`（stack A、B、C）或 `ec2`（stack A + EC2 runner stack，见 `ec2-runner/README.md`） | — |
| `AWS_PROFILE` | 你自己 `~/.aws/config` 里的 profile 名；脚本的所有 AWS 调用都只用它，不读凭证文件 | — |
| `REGION` | Runtime 和主机所在区域 | `Region` |
| `EXPECTED_ACCOUNT`、`EXPECTED_CALLER_ARN` | 每次写之前核对调用者：账号必须一致；ARN 可选，设置了就必须完全一致 | — |
| `OWNER_TAG` | 每个 stack 的 `Owner` 标签 | — |
| `DEPLOYMENT_NAME`、`PURPOSE` | 设备名 `agentcore-<DEPLOYMENT_NAME>-rt-<PURPOSE>`（EC2 runner 是 `ec2-…`），例如 `agentcore-demo-rt-main` | `DeploymentName`、`Purpose` |
| `EXPIRES_DAYS` | 只用来设 `ExpiresAt` 标签，不会自动删除任何东西 | `ExpiresAt` |
| `MULTICA_SERVER_URL`、`MULTICA_APP_URL` | 从主机子网看到的 Multica 地址。不能是回环地址（`127.0.0.1`、`localhost`、`[::1]`、`0.0.0.0`）：脚本和 App 都会拒绝 | `MulticaServerUrl`、`MulticaAppUrl` |
| `MULTICA_WORKSPACE_ID` | workspace | `MulticaWorkspaceId` |
| `PAT_SECRET_NAME`、`PAT_SECRET_ARN` | 专用 owner PAT 所在的 secret：b3 按名字新建，或者用已有的 ARN 轮换。模板只拿到 ARN，拿不到值 | `OwnerPatSecretArn` |
| `SHARED_WITH` | 注册后要加进 `shared_with` 的成员 | `SharedWith` |
| `MODEL_ID` | 运行时唯一能调用的推理配置文件：AgentCore 是 stack B 的执行角色和 bridge 的允许清单（V5）；EC2 runner 是实例角色 | `AllowedModels`（stack C）/ `ModelId`（runner） |
| `FOUNDATION_MODEL_ID` | 推理配置文件背后的基础模型。角色在任何区域都放行它，但只能经由 `MODEL_ID` 这个推理配置文件调用（`bedrock:InferenceProfileArn` 条件）。所以不管推理配置文件路由到两个、三个还是更多区域，都能用；`check` 会打印它路由到哪些区域，只作参考 | stack B / runner 的 `FoundationModelId` |
| `VPC_ID`、`SUBNET_ID`、`VPC_DNS_CIDR` | 主机放在哪里 | `VpcId`、`SubnetId`、`VpcDnsCidr` |
| `MULTICA_API_SG_ID`、`MULTICA_API_PORT` | Multica API 前面的安全组和端口。模板只在主机自己的 SG 上加一条到它的出站规则 | `MulticaApiSecurityGroupId`、`MulticaApiPort` |
| `INSTANCE_TYPE` | bridge 默认 `t3.small`；EC2 runner 默认 `t3.medium`。不限于固定名单，任何 x86_64 机型都可以（格式如 `t3.large`、`m6i.xlarge`），建议至少 2 GiB 内存；格式不对时 CloudFormation 在建 stack 之前就拒绝。填 ARM（Graviton，`t4g`、`m7g`、`c7g` 等）机型时，和 x86_64 镜像不匹配，EC2 会拒绝启动，stack 回滚。`mac*.metal` 等需要专用主机的机型格式能通过，但部署会失败 | `InstanceType` |
| `STATE_FILE` | 可选：各步之间传递的事实（不含 secret）写在哪里，默认 `deployment/live/<PLATFORM>-<部署名>-<用途>.env` | — |

stack C 还有几个参数由脚本自动填写：`RuntimeArn`（stack B 的输出）、`ArtifactBucket`、`BridgeBundleKey`、`BridgeBundleVersionId`、`BridgeBundleSha256`（a 步骤的产物），以及 `MulticaCliUrl`、`MulticaCliSha256`（默认是 Multica CLI v0.11.0 linux-amd64 的发布包和它的 sha256）。

## 网络

**参考做法：经内部 ALB 访问 Multica。** bridge EC2 放在带 NAT 路由的私有子网，经 NAT 出网；经内部 ALB 的 80 端口访问 Multica API。ALB 安全组的入站规则请按自己的网络审阅后添加。

> **80 端口是明文 HTTP，没有 TLS。** 走这条路时，daemon 发给 ALB 的 owner PAT 和每个任务的令牌在 VPC 里不加密传输。建议改用 HTTPS 443：给内部 ALB 加 HTTPS 监听（用 ACM 私有证书），`MULTICA_SERVER_URL` 写 `https://…`、`MULTICA_API_PORT` 写 `443`；或者用下面的方案 (c)。另见「安全」一节的「已知限制」。

**把这条路径改成 HTTPS 443（推荐）。** 模板的 `MulticaApiPort` 默认仍是 `80`：内部 ALB 是你自己的，不归模板管；在它上面开 HTTPS 要一张只有你能签发的私有证书，而且主机还得信任它。参考模板不会在主机上安装 CA 证书。步骤：

1. 用 ACM 和 AWS Private CA，为主机要访问的名字（ALB 的 DNS 名，或者你指向它的私有 DNS 名）签发证书。AWS Private CA 按每个 CA 每月计费，见它的价格页面。
2. 在内部 ALB 上加一个 443 的 HTTPS 监听，用这张证书，转发到和 80 监听相同的目标。
3. 让主机信任你的私有 CA：把 CA 证书加进主机的系统信任库（例如在你自己构建的 AMI 里，或者在你自己改的 UserData 里）。不做这一步，Multica CLI 会拒绝这张证书，daemon 连不上。
4. 把 `MULTICA_SERVER_URL` 设为 `https://<这个名字>`、`MULTICA_API_PORT` 设为 `443`，再跑一次 `c`（change set 会把 bridge 唯一的出站规则改成 443），然后跑 `net`，按它打印的命令加 443 的入站规则。
5. 运行时显示在线后，从 ALB 安全组删掉 80 的入站规则；没有别的用途时，也删掉 80 的监听。

签发不了私有证书时，方案 (c) 用公有证书同样能走 TLS。

bridge EC2 的安全组**没有任何入站规则**，也不分配公网 IP。出站只有三类：

- 443 到 `0.0.0.0/0`，经 NAT 出去：AgentCore、Secrets Manager、CloudWatch Logs、S3、dnf 软件源、PyPI、GitHub 发布页；
- 53 到 VPC DNS（`<vpc-dns-ip>/32`，即 VPC CIDR 的基地址 + 2）；
- 80 到 ALB 的安全组（`MULTICA_API_SG_ID`，`MULTICA_API_PORT=80`）。这是 bridge 自己 SG 上的出站规则，模板只加这一条。

**为什么用内部 ALB**：Multica 后端常见的做法是只监听本机回环地址（例如 Docker Compose 端口绑在 `127.0.0.1:8080`），单独的 bridge EC2 不能直连。内部 ALB 也是给同 VPC 的 EC2 runner 用的入口（`ARCHITECTURE.md`「runner 在同一个 VPC 里」），bridge 用同一个入口，和 runner 同构，不用改 Multica 主机。

| 参数 | 参考做法的值 |
|---|---|
| `VPC_ID`、`SUBNET_ID` | `<vpc-id>`、`<subnet-id>`：带 NAT 路由的私有子网（`check` 会核对子网有 `0.0.0.0/0 → nat-…` 的路由） |
| `MULTICA_SERVER_URL` | `http://<internal-alb-dns-name>` |
| `MULTICA_API_SG_ID` | `<alb-security-group-id>` |
| `MULTICA_API_PORT` | `80` |
| `VPC_DNS_CIDR` | `<vpc-dns-ip>/32` |

### 备选

| 方案 | 要做什么 | 好处 | 坏处 |
|---|---|---|---|
| (b) 直连 Multica 主机的私网地址 | 让 Multica 后端监听私网地址（例如改 compose 的端口绑定）；在 Multica 主机的 SG 上加一条来自 bridge SG 的入站规则；`MULTICA_API_SG_ID` 填 Multica 主机的 SG，`MULTICA_API_PORT` 填后端端口 | 不需要 ALB，少一跳，也没有 ALB 的费用 | 要改控制面本身（监听地址和 SG）；后端直接暴露在 VPC 里，没有 ALB 的路径分流，也没有 break-glass 规则可以一起切断；和 runner 的入口不一致 |
| (c) 公网 HTTPS 入口，443（例如 App 自带的 `deploy/multica-control-plane` 公网模式的 ALB） | `MULTICA_SERVER_URL` 填 `https://<DomainName>`，`MULTICA_API_SG_ID` 留空（443 出站已经覆盖），不用加入站规则，也不用重启；入口有 WAF 白名单（`AllowedCidrs`）时，把主机子网 NAT 网关的公网 IP 写成 `/32` 加进去，`net` 会打印这个 IP 和控制面的更新命令（见「前提条件」第 3 条） | 全程 TLS；bridge 可以放在任何能出网的地方，不必和 Multica 在同一个 VPC | VPC 内的流量绕到公网再回来；要维护 WAF 白名单；令牌经过公网入口，攻击面更大 |

### Multica 侧的入站规则（审阅后由你手动添加）

参考模板**不会修改** ALB、Multica 主机或其他任何 Multica 一侧的安全组。stack C 建好以后，`provision.sh <params> net` 会打印出 ALB SG 上需要的那一条入站规则，你确认无误后自己执行：

```
aws ec2 authorize-security-group-ingress --group-id <MULTICA_API_SG_ID> \
  --ip-permissions 'IpProtocol=tcp,FromPort=80,ToPort=80,UserIdGroupPairs=[{GroupId=<stack C 输出的 BridgeSecurityGroupId>,Description=asx-agentcore-<部署名>-<用途>}]'
```

来源只有 bridge 的 SG，端口只有 `MULTICA_API_PORT`。撤销时把命令换成 `revoke-security-group-ingress`，参数相同。

**加这条规则之前**，daemon 连不上 Multica，每 60 秒重启一次，失败 10 次后就不再重试，unit 进入 failed。也就是说，大约在实例开机 10 分钟后就停了；share 等 15 分钟后也会失败。实例上没有 SSM，也不能登录，所以如果规则是在这之后才加的，加好后要**重启一次实例**，两个 unit 会重新启动。`net` 和 `verify` 都会打印带实例 ID 的完整命令：

```
aws ec2 reboot-instances --profile <你的 profile> --region <region> --instance-ids <HOST_INSTANCE_ID>
```

走 HTTPS 443（`MULTICA_API_SG_ID` 留空）时，不需要这条规则，也不需要重启。

## 要跑的命令

在 `~/agent-space-deploy`（见「前提条件」第 5 条）里运行。`P=my-agentcore.env`：

| 步 | 命令 | 写 AWS？ | 做什么 | 怎么判断成功 |
|---|---|---|---|---|
| 0 | `bash agentcore-bridge/deployment/provision.sh $P check` | 否 | 打印 `sts get-caller-identity` 并核对账号；检查 Multica 地址不是回环地址；检查子网和 VPC、路由；按 VPC 的 CIDR 算出 VPC DNS 解析器；检查 Multica SG、secret 的元数据；打印模型路由到哪些区域（任何分区：`aws`、`aws-cn`、`aws-us-gov`）；列出各 stack 的状态。`check` 是只读的，不会定下 `DEPLOYMENT_ID`，还没部署时只提示「no deployment yet」 | 身份正确；子网有 `0.0.0.0/0 → nat-…`；没有 `WARN: VPC_DNS_CIDR should be …`（如果有，就改成它给出的值） |
| 0a | 确认主机子网能访问 Multica API | 否 | 前提条件：公网模式的控制面（`https://<DomainName>`），或者一个内部 ALB（可以参考 asx-addon 模板）；不能是回环地址 | 拿到 Multica API 地址（内部 ALB 时还有它前面的安全组 id），填进参数文件 |
| 0b | 下文「部署前检查」的四项：cfn-lint、cfn-guard、shellcheck、`validate-template`。前三项可以用 `bash agentcore-bridge/lint.sh` 一次跑完 | 否（前三项是本地检查；`validate-template` 是只读调用） | 检查四份模板和四个脚本 | 都满足下文各项的判据 |
| A | `… $P a` | 是，3 次 yes | 第一次运行时定下 `DEPLOYMENT_ID`、`RUNTIME_NAME` 和 `EXPIRES_AT`（当天加 `EXPIRES_DAYS` 天），写进状态文件；后面的 b3、b、c、net、verify、cleanup 都要先有它，没有时会停下，提示先跑 a（或 deploy）。然后建 stack A；上传 `runtime.zip`（先和评审过的清单 `runtime-zip-manifest.json` 核对 sha256，对不上就停下：请重新评审并重新生成清单，或者显式设 `SKIP_RUNTIME_MANIFEST_CHECK=yes` 跳过）和 `bridge-bundle.tgz` | 打印出桶名和两个 VersionId |
| B3 | `… $P b3` | 是，1 次 yes | 必须在 a 之后跑：新建 secret 时，它的 `DeploymentId` 标签用的是 a 定下的 `DEPLOYMENT_ID`；还没跑 a 时这一步会停下，提示先跑 a。隐藏输入专用 owner 的 PAT，存进 Secrets Manager（默认 `aws/secretsmanager` 密钥）。PAT 只经过一个 0600 临时文件，不进命令行参数、shell 历史，也不显示在屏幕上 | 打印出 secret ARN。把它填进参数文件的 `PAT_SECRET_ARN` |
| B | `… $P b` | 是，1 次 yes | 建 stack B：执行角色和 Runtime。`BridgeRoleName` 为空 | Runtime `READY` |
| B4 | `… $P b4` | 否 | 只是说明：B4 原来要在 bridge 主机上手动装 python3 的 venv 和 pip，现在由 stack C 的 `install.sh` 来装 | — |
| C | `… $P c` | 是，1 次 yes | 建 stack C：bridge EC2 | `CREATE_COMPLETE`（意思是主机装好了，`install.sh` 返回 0），打印出 InstanceId 和 SG |
| N | `… $P net` | 否（只读） | 走内部 ALB 时，打印 Multica 侧要加的那一条入站规则，以及带实例 ID 的重启命令；走 HTTPS 443 时，说明不用加规则，并只读地查出主机子网 NAT 网关的公网 IP，打印要加进控制面 `AllowedCidrs` 的 `/32` 和控制面的更新命令 | 你审阅规则后自己执行；如果是在实例开机大约 10 分钟之后才加的，再重启一次实例 |
| V | `… $P verify` | 否 | 读实例状态，以及 CloudWatch 里 bootstrap、share、daemon 三个日志流；最后打印两条排查命令：读开机控制台输出（`get-console-output`），以及重启实例 | 见下文「成功判据」 |
| 一次跑完 | `… $P deploy` | 是 | 先在调用 AWS 之前，把 a、b3、b、c 要用到的参数全部检查一遍（缺哪个、或者 Multica 地址是回环地址，就在这里停下，不会建出一半资源）；再打印 `aws sts get-caller-identity` 的结果，等你确认账号；然后依次执行 a、b3（还没有 `PAT_SECRET_ARN` 时）、b（只有 AgentCore）、c、net，每次写之前照样要输入 yes。它和逐步执行是同一件事，两种方式选一种即可 | 和逐步执行的判据相同 |
| 清理 | `… $P cleanup` | 是 | 先打印身份，等你确认；列出本脚本为这个 `DEPLOYMENT_ID` 建的 stack（带 `CreatedBy=asx-provision` 和 `DeploymentId` 标签的才算），**以及每个 stack 里的全部资源**（逻辑 ID、类型、物理 ID：实例、角色、托管策略、安全组等），还有删不掉、要你自己处理的东西（保留的桶、日志组、secret、你手动加的入站规则）；输入 yes 后按 C → B → A 的顺序删除 | 每个 stack 都打印 `deleted` |

`P` 也可以是 App 生成的 `my-deploy.json`。`PLATFORM=ec2` 时没有 b 这一步，c 部署的是 EC2 runner stack，见 `ec2-runner/README.md`。

需要轮换 PAT 时：在 Multica 网页生成新 PAT，执行 `… $P b3`（参数文件已有 `PAT_SECRET_ARN` 时，这一步是写入新版本），然后重启实例。daemon 每次启动都会重新读取 secret。

### 部署前检查（由你执行）

`agentcore-bridge/tests/` 下有一组离线检查（`test_bridge_host.py`、`test_runner_and_params.py`，见「测试」），但**它们代替不了下面四项**。部署前请你在自己的终端里，在 `~/agent-space-deploy` 里把四项都跑一遍。前三项是本地检查，不调用 AWS。先把四份模板设成位置参数（bash 和 zsh 都适用）：

```
set -- agentcore-bridge/deployment/stack-a-artifacts.yaml agentcore-bridge/deployment/stack-b-runtime.yaml agentcore-bridge/deployment/stack-c-bridge.yaml ec2-runner/stack-runner.yaml
```

维护者用下面三种工具的这些版本跑过前三项，结果都写在了判据里：cfn-lint 1.61.0、shellcheck 0.11.0（这两个用 `pip install cfn-lint==1.61.0 shellcheck-py==0.11.0.1` 装在一个 venv 里）、cfn-guard 3.4.0。

**前三项可以一条命令跑完**：`agentcore-bridge/lint.sh`，用法和控制面的 `multica-control-plane/lint.sh` 相同。三种工具按下文第 1、2 项装好，规则文件按第 2 项下载并核对 sha256，然后在 `~/agent-space-deploy` 里运行（工具不在 `PATH` 里时，把变量设成它的完整路径）：

```
CFN_LINT=cfn-lint CFN_GUARD=cfn-guard GUARD_RULES=output/wa-Security-Pillar.guard SHELLCHECK=shellcheck bash agentcore-bridge/lint.sh
```

- 它检查的就是第 1～3 项里的四份模板和四个脚本，所以 `agentcore-bridge` 旁边要有 `ec2-runner`（第 5 条前提条件里的复制命令会把两个目录都复制过来）。
- 它不调用 AWS，也不下载任何东西。找不到工具、没设 `GUARD_RULES`、规则文件不存在，或者旁边没有 `ec2-runner`，都会直接报出缺什么，以 exit 2 退出，一项也不检查。
- 判据：
  - 打印 cfn-lint、cfn-guard、shellcheck 的版本，以及规则文件的 sha256。1.0.2 版的 `wa-Security-Pillar.guard` 是 `61a3ec20378293c9531edc00cfbc96b5b4c761d92d1ed3f14685e6e1cb402302`；不是这一版时会打印 `WARN`，这时下面的判据不一定适用；
  - 四份模板各有一行 `Status = PASS`；
  - 最后一行是 `lint: all checks passed`，exit 0。
- 任何一项失败都是 exit 1。cfn-guard 失败时，四份模板都会检查完，再列出失败的模板和失败的规则。
- 第 4 项 `validate-template` 要调用 AWS，不在这个命令里，还是按下文单独跑。

0. **部署人的权限**：先确认 `AWS_PROFILE` 这个身份有下面这些权限。这份清单是按模板和脚本推出来的参考，没有在账号里逐条验证过；缺了哪一项，change set 或 stack 会在对应的资源上失败，错误信息里会写出缺的 action。
   - 通用：`sts:GetCallerIdentity`，以及 `cloudformation:CreateChangeSet`、`DescribeChangeSet`、`ExecuteChangeSet`、`DeleteChangeSet`、`DescribeStacks`、`DescribeStackEvents`、`DescribeStackResources`、`DeleteStack`。
   - IAM：
     - 角色名是固定的，所以要 `CAPABILITY_NAMED_IAM`；
     - **`iam:CreatePolicy`**：stack B、C 和 runner stack 的角色权限，都是本 stack 自己建的一个客户托管策略；
     - 托管策略：`DeletePolicy`、`GetPolicy`、`CreatePolicyVersion`、`DeletePolicyVersion`、`ListPolicyVersions`、`AttachRolePolicy`、`DetachRolePolicy`；
     - 角色：`CreateRole`、`DeleteRole`、`GetRole`、`TagRole`、`UntagRole`；
     - 实例配置文件：`CreateInstanceProfile`、`DeleteInstanceProfile`、`AddRoleToInstanceProfile`、`RemoveRoleFromInstanceProfile`；
     - 对这几个角色的 `iam:PassRole`（传给 EC2 和 AgentCore）。
   - stack A：`s3:CreateBucket`，以及桶的版本、加密、公共访问阻止、所有权、桶策略、标签的 `s3:Put*` 和 `s3:Get*`；上传时还要 `s3:PutObject`。
   - b3：`secretsmanager:CreateSecret`、`PutSecretValue`、`DescribeSecret`、`TagResource`。
   - stack B：`bedrock-agentcore` 的 Runtime 增删改查。
   - stack C 和 runner stack：
     - EC2：`ec2:RunInstances`、`TerminateInstances`、`CreateSecurityGroup`、`DeleteSecurityGroup`、`AuthorizeSecurityGroupEgress`、`RevokeSecurityGroupEgress`、`CreateTags`、`Describe*`；
     - AMI 参数：`ssm:GetParameters`；
     - 日志组：`logs:CreateLogGroup`、`DeleteLogGroup`、`PutRetentionPolicy`、`TagResource`。
   - `check`、`net`、`verify`、`cleanup`（只读部分）：
     - EC2：`ec2:DescribeSubnets`、`DescribeVpcs`、`DescribeRouteTables`、`DescribeNatGateways`、`DescribeSecurityGroups`、`DescribeInstanceStatus`、`GetConsoleOutput`；
     - Bedrock：`bedrock:GetInferenceProfile`；
     - 日志：`logs:FilterLogEvents`、`DescribeLogStreams`。

1. **cfn-lint**（没装的话先在你自己的环境里装好，例如 `pip install cfn-lint==1.61.0`）：

   ```
   cfn-lint "$@"
   ```

   判据：没有任何输出（没有 error、warning 或 info）。

2. **cfn-guard**，规则用 AWS 官方 [guard rules registry](https://github.com/aws-cloudformation/aws-guard-rules-registry) 1.0.2 版里的通用规则集 `wa-Security-Pillar.guard`（Well-Architected 安全支柱，45 条规则）。cfn-guard 本身从 [cloudformation-guard 的 3.4.0 发布页](https://github.com/aws-cloudformation/cloudformation-guard/releases/tag/3.4.0) 下载你平台的二进制，并核对页面上给出的 sha256（例如 macOS arm64 的 `cfn-guard-v3-aarch64-macos-latest.tar.gz` 是 `57c5e97c7305aaaa89f070b526f75e7cdce28d012ef21f1007014e3f53e154c0`）。然后：

   ```
   curl -fsSLO https://github.com/aws-cloudformation/aws-guard-rules-registry/releases/download/1.0.2/ruleset-build-v1.0.2.zip
   echo "dc21aaad601c673843c299191d864cd9b9db32475b1937d930d6069ddde73296  ruleset-build-v1.0.2.zip" | shasum -a 256 -c -
   unzip -o ruleset-build-v1.0.2.zip output/wa-Security-Pillar.guard
   for f in "$@"; do cfn-guard validate --data "$f" --rules output/wa-Security-Pillar.guard --show-summary fail; done
   ```

   判据：四份模板都是 `Status = PASS`。有 5 条规则在具体资源上用 `Metadata.guard.SuppressedRules` 抑制了，每处都在模板注释里写了理由：
   - stack A 的桶：`S3_BUCKET_LOGGING_ENABLED`。桶里只放本次部署的安装包；开访问日志要再建一个桶，而那个桶又会触发同一条规则。需要审计对象读取时，在账号层面开 CloudTrail 的 S3 数据事件。
   - stack A 的桶策略：`S3_BUCKET_SSL_REQUESTS_ONLY`，属于误报。这条策略拒绝一切非 TLS 请求，但规则只认逐字节相同的写法（没有 Sid，`Resource: "*"`）。
   - stack C 和 runner stack 的实例：`EC2_INSTANCES_IN_VPC`，属于误报。子网写在 `NetworkInterfaces[0].SubnetId` 里，规则只看顶层的 `SubnetId`；而顶层 `SubnetId` 不能和 `NetworkInterfaces` 同时使用，不分配公网 IP 又要靠网卡上的设置。
   - stack C 和 runner stack 的日志组：
     - `CW_LOGGROUP_RETENTION_PERIOD_CHECK`：保留期来自参数 `LogRetentionDays`，只允许 7、14、30、90 天，这些都是有效值，但 Guard 解析不了 `Ref`。
     - `CLOUDWATCH_LOG_GROUP_ENCRYPTED`：参考模板的日志组继续用 CloudWatch Logs 默认的服务端加密（服务密钥），不用客户自管的 KMS 密钥。像令牌的行在写进日志之前就丢掉了。**需要自管密钥的客户**，可以自己在两份模板的 `LogGroup` 上加 `KmsKeyId`（KMS 密钥的 ARN），同时去掉这条抑制。这时要注意：
       - 密钥的生命周期必须比日志组长。日志组是 `DeletionPolicy: Retain`，删除 stack 后还会保留；密钥一旦被禁用或删除，日志组里已有的日志就再也读不出来了，新日志也写不进去。所以密钥不能放在同一个 stack 里随 stack 一起删除，计划删除密钥之前，要先删掉或导出这些日志组；
       - 密钥策略要允许 `logs.<region>.amazonaws.com` 使用这个密钥（`kms:Encrypt*`、`kms:Decrypt*`、`kms:ReEncrypt*`、`kms:GenerateDataKey*`、`kms:Describe*`），并用 `kms:EncryptionContext:aws:logs:arn` 条件限定到这个日志组；
       - KMS 密钥按个按月收费。

   出现其他失败时，先别往下执行。

3. **shellcheck**：

   ```
   shellcheck agentcore-bridge/deployment/provision.sh agentcore-bridge/deployment/bridge-host/install.sh ec2-runner/install-runner.sh ec2-runner/start-runner-daemon.sh
   ```

   判据：没有任何输出。

4. **validate-template**（只读调用，用你的 profile）：

   ```
   for f in "$@"; do aws cloudformation validate-template --profile <你的 profile> --template-body "file://$f"; done
   ```

   判据：每条都返回 `Parameters`（stack B、C 和 runner stack 还会返回 `CAPABILITY_NAMED_IAM`），没有报错。

任何一项报错，都先别往下执行，把输出交给维护者。

## 成功判据

全部满足才算开通完成：

1. `verify` 的 bootstrap 流里有 `install: done` 和 `bootstrap done`。
2. daemon 流（`daemon.log`、`multica-daemon`）里有注册成功的记录，并且没有持续的 `401` 或连接错误。
3. share 流里有 `shared runtime <id>: visibility=private shared_with=[…]`；如果 `SHARED_WITH=none`，或者成员已经在名单里，会是 `nothing to change (…)`。
4. 在 Multica 网页的运行时页里能看到 `Claude (agentcore-<部署名>-rt-<用途>)`，状态 online，owner 是那个专用账号，访问范围里有你列出的成员。
5. 在 App 的「准备运行时 → AgentCore」向导最后一步里，这个运行时显示为已发现（`kind=agentcore`）。
6. 被共享的成员在 Multica 网页「新建 agent」时能选到这个运行时。

失败时：

- **share 失败**：日志里有 `FAILED: …`，unit 状态是 failed，`/var/lib/asx-acb/share-status.json` 里是 `"state": "failed"`。常见原因：daemon 还没注册（网络规则没加）、PAT 不是运行时 owner（`HTTP 403`）。修好后重启实例。
- **daemon 失败**：daemon 流里有原因。10 次失败后 unit 进入 failed，重启实例会再试。
- **stack C 回滚**：`install.sh` 出错，或者 25 分钟内没收到信号。日志组设成了保留，回滚后 bootstrap 流还在。日志组名由 CloudFormation 自动生成（形如 `<stack>-LogGroup-<后缀>`），可以在该 stack 的「资源」页（逻辑 ID `LogGroup`）里查到，然后用 `aws logs tail <查到的日志组名>` 读。回滚后的 stack 要先删除，才能重新执行 `c`。

## 回滚和删除

参考脚本的 `cleanup` 一步会按下面的顺序删除本脚本建的 stack，并列出保留下来的资源（删除前要输入 yes）。用控制台或 CLI 手动删除时，按创建的反方向删除。每条都是破坏性操作，请先确认是目标部署：

1. 在 Multica 网页上把绑在这个运行时上的 agent 换到别的运行时或归档。运行时本身随 daemon 停止变为 offline。
2. 撤销 Multica 侧的入站规则（`net` 打印的那条命令，把 `authorize` 换成 `revoke`）。
3. `aws cloudformation delete-stack --stack-name <DEPLOYMENT_ID>-bridge`：删除 EC2、角色和 SG。日志组名由 CloudFormation 自动生成（形如 `<stack>-LogGroup-<后缀>`），可以在 stack C 的「资源」页（逻辑 ID `LogGroup`）或输出 `LogGroupName` 里查到。它设为保留，到保留期后过期；想立刻删除，就用查到的名字执行 `aws logs delete-log-group --log-group-name <查到的日志组名>`。
4. `aws cloudformation delete-stack --stack-name <DEPLOYMENT_ID>-rt`：删除 Runtime 和执行角色。
5. 桶设为保留（`DeletionPolicy: Retain`）。先清空所有版本，再删除 `<DEPLOYMENT_ID>-art` stack 和桶。
6. secret：`aws secretsmanager delete-secret --secret-id <PAT_SECRET_ARN>`（默认有 30 天恢复期）。同时在 Multica 网页上吊销这个 PAT。因为它是专用账号的 PAT，吊销不会影响别的运行时。

**只回滚 bridge（例如换子网）**：删 stack C 后改参数再执行 `c`，Runtime 不受影响。设备名不变，但新主机上的 daemon id 是新的，所以 Multica 里会出现一个新的运行时 id。旧的那个 offline 以后，要手动把绑在上面的 agent 换过来。

## 安全要点

- **PAT**：只放在 Secrets Manager。模板参数里只有 secret 的 ARN；UserData、参数默认值和 stack 输出里都没有 PAT。实例上，`asx_acb_host.py write-profile`（以 root 身份运行的 `ExecStartPre`）每次启动时读取 PAT，写进 daemon 用户主目录（`/srv/asx-acb/home`）下的 `.multica/profiles/agentcore/config.json`（0600，属主 `mbridge`），日志里只记它的 sha256 前缀。share 只在内存里持有 PAT。CloudWatch Agent 的过滤规则会丢掉所有看起来像令牌的行（`mul_`、`mat_`、`mdt_`、`Bearer …`）。
- **实例角色**：只能读这一个 secret；只能对这一个 Runtime ARN 调 `InvokeAgentRuntime`、`StopRuntimeSession`；只能写自己的日志组；只能读 bundle 这一个对象。没有 `AmazonSSMManagedInstanceCore`，所以不能用 SSM 登录或执行命令。
- **主机**：IMDSv2 必选，hop limit 1；EBS 加密；没有 SSH 密钥；daemon 以 `mbridge` 用户运行，unit 开了 `ProtectSystem=strict` 等沙箱选项。
- **已知限制**：路径 (a) 下 bridge 到 ALB 是 VPC 内的 HTTP（与 runner 相同，ARCHITECTURE.md R13），PAT 以明文经过 VPC 内网。**推荐做法**：给内部 ALB 加一个 HTTPS 监听（用 ACM 私有证书），`MULTICA_SERVER_URL` 用 `https://`，`MULTICA_API_PORT` 填 `443`。主机上任何进程都能经 IMDS 拿到实例角色的临时凭证；这台主机只跑 bridge，所以把它当作一个整体来防护。
- **agent 能访问外网**：AgentCore 里的 Claude Code 以 `bypassPermissions` 模式运行（工具调用不再逐个询问），Runtime 的网络模式是 `PUBLIC`（`stack-b-runtime.yaml`），所以任务（或混进任务内容里的提示注入）可以访问任意外网地址。执行角色只能调用你选的那一个模型，microVM 里没有 Multica 令牌。只交给它你能接受走这条路的工作和数据。另外请保持 Kiro Crew 对 App MCP 工具的逐次审批开启：确认、取消、重跑等操作要求 `user_confirmed: true`，这个标记由 Bot 自己填，App 核实不了你是否真的同意（见 App 目录的 `SECURITY_NOTES.md` 1.2）。

## 试点阶段不支持（V6）

AgentCore 运行时只使用 Multica agent 的**指令**（`CLAUDE.md` / `AGENTS.md`）和**模型**：

- 模型必须在允许清单里，否则任务会直接失败，并写明「这个运行时只允许 …」（V5，launcher 0.1.4）；
- agent 的 **MCP 配置、skills、`custom_env`、`custom_args` 都不会到达 AgentCore**。要支持它们，需要把配置（可能还有 secret）送进 AgentCore，这要单独评审。

## 测试

```
cd deploy/agentcore-bridge && python3 -m unittest tests.test_bridge tests.test_bridge_host tests.test_lint tests.test_provision tests.test_runner_and_params
```

`test_lint.py` 用假的 cfn-lint、cfn-guard 和 shellcheck 运行 `lint.sh`，核对三件事：
- 检查的正好是那四份模板和四个脚本；
- 任何一份模板 cfn-guard 失败，结果都是失败；
- 缺工具、缺规则文件或缺 `ec2-runner` 时，一项也不检查，直接退出。

`test_runner_and_params.py` 覆盖三件事：

- EC2 runner 模板的离线检查：没有入站规则；最小权限；PAT 不在模板里；设备名由参数生成；
- 这几处的参数名一致：脚本的 `PARAM_KEYS`、`provision.env.example`、本文和 App 的生成器（`ui/src/cfnGuide.ts`）；
- App 生成的参数文件按脚本的映射转成 stack 参数后，能被 stack C 和 runner stack 接受：键名都存在，必填项都有，`AllowedPattern`、`AllowedValues` 和数值范围都满足。

`test_bridge_host.py` 覆盖：取 PAT、写 profile（0600、合并已有字段、不打印 PAT）、按设备名找到运行时、只增不减的共享计划、幂等（第二次运行不发 PATCH）、注册超时和 401/403 时明确失败、bundle 可复现。还有 stack B / C 的离线模板检查：引用都能解析；没有入站规则；角色只有上面列出的 8 个 action；PAT 不在模板里；设备名由参数生成；UserData 小于 16 KB。模板检查用 cfn-lint 自带的 YAML 解析器读模板（`tests/cfn_template.py`）。装了 cfn-lint（`pip install cfn-lint==1.61.0`，也就是「部署前检查」第 1 项要装的那个），在你复制出来的目录里也能跑。没装 cfn-lint，模板检查就会跳过，跳过原因会写明缺什么。安全自查引用的就是这些用例，所以请装好 cfn-lint 再跑：

```
python3 -m pip install cfn-lint==1.61.0
cd agentcore-bridge && python3 -m unittest tests.test_bridge_host tests.test_runner_and_params
```

判据：`OK`，没有 `skipped`（没装 node 时，「生成的参数文件能被模板接受」那 3 个用例会跳过）。

验证范围是**离线模板检查 + 单元测试**。`dnf` 的包名、CloudWatch Agent 的配置、`cfn-signal` 这些和主机环境有关的部分，请在你自己的环境里按「成功判据」核对。
