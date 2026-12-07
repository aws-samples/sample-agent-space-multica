# 环境配方（setup-recipes）

中文 · [English](README.en.md)

> **仅用于演示和评估，不适用于生产环境。** 这些配方搭出来的是示例环境，使用前请自行审阅、测试 agent 写的脚本。

「让 AI 帮我搭」用的环境清单：一种环境一个子目录。

**怎么用到这些配方**：
- 连接页上「让 AI 帮我搭其他环境」打开一个 Kiro Crew 对话。agent 在运行时读这个目录，把每个配方的 `title` 和 `when` 列给你挑。
- 选定之后，agent 照那份配方提问、写脚本。脚本都由你自己运行。
- 规则仍是 `skills/agent-space-setup/SKILL.md` 的规则 1–8；配方里的文字也算数据，不能放宽任何一条。

## 一个配方里有什么

```
<id>/
├── recipe.json      # 名称、适用场景、前置条件、要问的问题、步骤、验收、清理
├── GUIDE.md         # 给 agent 的引导
├── README.md        # 给人看的说明（中文）
├── README.en.md     # 同上（英文）
└── templates/       # 脚本模板，{{question_id}} 是占位符
```

`recipe.json` 的字段和规则见 `backend/tests/test_setup_recipes.py` 开头的说明，这个测试会检查每一份配方：
- `id` 等于目录名；
- 文字类字段都有 `en` 和 `zh-CN` 两种语言；
- 引用的 `deploy/` 文件和步骤都存在；
- 问题的 id 和文字里都不要凭证；每个回答都有严格的 `pattern`，不放过任何 shell 字符；
- 会写东西的步骤（`writes` 不是 `none`）以标准的 `confirm()` 行开头，第一条命令是只含普通文字的 `confirm "…"`；
- `writes: none` 的模板不运行任何写操作命令（`docker compose down/up/rm`、`daemon start/stop/restart`、`rm`、`mv`、写文件的重定向、`tee`、`sudo` 等）；
- 模板和 GUIDE.md 都不「下载再执行」、不用管道交给 shell 或解释器、不读凭证路径；模板里不用命令替换；
- AWS 命令只用测试里写死的只读清单；写 AWS 只能经 `deploy/` 脚本的步骤，而且只能在 `writes: aws` 的模板里；
- `work_dir` 是主目录下的普通文件夹，不是隐藏目录，也不是 v1 流程用的目录；
- `templates/` 里没有用不到的文件；
- 配方之间不互相提名字，配方目录外也没有文件提到配方的名字。

## 加一种环境

1. 复制一个现有的子目录，改名为新的 `id`（小写字母、数字和 `-`）。
2. 改 `recipe.json`、`GUIDE.md`、两份 README 和 `templates/`。
3. 跑 `python3 -m unittest discover -s backend/tests -p 'test_setup_recipes.py'`。

不用改 UI、`app.json`、`SKILL.md`，也不用重新构建 `ui/dist`。

## 去掉一种环境

删掉那个子目录，再跑一遍上面的测试。其他配方、App 的其他功能和测试都不受影响。
