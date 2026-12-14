# dsh-research-preset — 科研模式

**skill 装到几十个以后，agent 反而更不知道该用哪个**：技能目录每次请求都跟着发过去，候选越多、能力越重叠，它越容易随手挑一个不对的，或者干脆不挑、自己现编。

这个包给 DeepSeek Harness 加一个 agent 预设——**科研模式**（`id: research`）——做的事就一件：把科研活需要的 skill 收进一个根目录，再配一张**路由表**写进人物设定，让 agent 按「现在要干哪一步」去选，而不是在一堆长得差不多的描述里瞎猜。

工具集、子代理路由、压缩设置与出厂 `standard` 预设完全一致，一个不多一个不少。三处不同：人物设定多了研究身份和路由表；技能根多挂一个 `<dshHome>/skills-research`；多四个预设内专属命令。别的预设（`standard` / `ptc` / `minimal` / `cordis`）一点不受影响——那个技能根只在本预设里声明，科研 skill 也只会出现在科研模式的会话里。

## 装完你会得到

- **59 个科研 skill**，一层目录一个（`<root>/<name>/SKILL.md`，官方 skill 提供方只认这个深度）。57 个来自 20 多个上游仓库，2 个是本预设自建（`research-workspace` 目录约定、`research-env-check` 环境自检）。全部记录在 `manifest.json` 里：仓库、上游路径、档位、star 数、pin 住的 commit。
- **一张 14 行的路由表**：文献检索、单篇精读、综述开题、写稿、润色去 AI 味、数据图、幻灯、实验、统计、审稿、引文、投稿前、落盘、环境——每一步指向该用哪个 skill，链式的地方连顺序一起写（`labrat-setup → launch → debug → compare`）。
- **四个命令**，只在这个预设的会话里存在，不会跟 `/compact`、`/goal` 撞名：

| 命令 | 做什么 | 需要什么 |
|---|---|---|
| `/env` | 跑 `research-env-check/scripts/probe.mjs`，打印环境就绪矩阵 | 无 |
| `/api-check` | 探 21 个学术接口，判定看返回内容而不是 HTTP 状态码 | 网络，约 5 秒 |
| `/paper-status [dir]` | 盘点一个科研工作区（`papers/` `refs/` `data/` `figures/` `drafts/`…），给文件数与体积 | 无 |
| `/bib-check [path]` | 投稿前引文审计，写成 `.research/bib-report.md` | 能解析到 `@deepseek-ai/dsh-llm`（解析不到会给出可复制的降级提示） |

## 安装

```powershell
git clone https://github.com/Gavin-aa/dsh-research-preset
cd dsh-research-preset
node scripts/sync-skills.mjs          # 按 manifest 拉 skill 到 <dshHome>/skills-research
node scripts/validate-skills.mjs      # 59/59 全过再往下走
```

`sync-skills.mjs` 会为每个上游仓库建一个浅克隆缓存（`~/.dsh/.research-skill-cache`），按 `path` 把目录摊平复制到技能根，包内自带的两个 skill 直接从 `skills/` 复过去。它还会把每个上游实际用到的 commit 写回 `manifest.json`——下次同步就是可复现的。

然后在 DSH 里 **插件 → 添加插件** 选这个目录，或者：

```
plugin_manager  action=install_bundle  target=<克隆下来的目录>
plugin_manager  action=set_bundle      target=dsh-research-preset  enabled=true
```

**重启 DSH**，然后在预设下拉里选「科研模式」。改这个预设只影响此后新开的会话，已开的不会变。

## skill 从哪来

来源是一篇 2026-11 的横评《科研 Skill 从夯到拉》：56 个候选、32 个实测，最终只取 57 个进这套目录。摘要表（完整记录看 `manifest.json`）：

| 档位 | 仓库 | 收了几个 |
|---|---|---|
| 🏆 夯爆了 | `917Dhj/DeepPaperNote` / `zsyggg/paper-craft-skills` / `Imbad0202/academic-research-skills` / `K-Dense-AI/scientific-agent-skills` | 4 / 3 / 1 / 15 |
| 🥇 顶级 | `ShZhao27208/Aut_Sci_Write` / `AIScientists-Dev/academic-humanizer` / `Haojae/scipilot-figure-skill` / `fcakyon/labrat` / `appautomaton/latex-arxiv-SKILL` / `lingzhi227/agent-research-skills` / `Spark-To-Paper-Skills/paperjury` / `xf686/Meet-Reviewer-2` | 9 / 1 / 1 / 6 / 2 / 9 / 1 / 1 |
| 🥈 人上人 | `yilunzhao/bib-audit` / `dougwyu/claude-zotero-skills` / `Faust-Donf/beamer-academic` | 1 / 2 / 1 |
| 自建 | 本预设 | 2 |

**上游 skill 本体不进这个仓库**：它们各有各的作者和许可（其中 `academic-research-skills` 上游是 CC BY-NC 4.0，`video-*` 类里有 PolyForm Noncommercial，本包不转分发授权不同的内容），而且 13 MB 的体积放进 git 只会让 clone 变慢、让许可责任变糊。这里放的是**清单 + 同步脚本**：你拉你自己那份，责任和授权都清楚。本仓库自身是 MIT。

有意没装的：两个巨型套件（177 个、80 个 skill）只取了科研核心——全装会让技能目录再涨 250 条、每条都跟着每次请求发出去；和 `~/.dsh/skills` 里已有的同名 skill 会被跳过而不是覆盖（`custom` 根排在用户根前面，覆盖等于静默改掉你自己的）；`manuscript-audit-skill` 硬依赖 Claude Code 的 `uv run litmap`，在 DSH 里跑不通。

## 边界

- **环境是前提，不是插件的一部分**：LaTeX（MiKTeX 或 TeX Live，中文要 `xelatex` + `ctex`，不是 `pdflatex`）、pandoc、Zotero（本地 API 要开）都得你自己装。`/env` 就是查这个的，装完不用猜。
- **Zotero 库是空的就等于没有**：import 一个 `.bib`/RIS 或拖 PDF 进去之后，`zotero`、`bib-audit` 才有东西可用。Zotero 正在运行时直接读 `zotero.sqlite` 会 `database is locked`，走本地 API。
- **改 PATH、加新凭据之后要重启 DSH**：宿主进程启动时就抓住了自己的环境，`/env` 会一直报 MISS，直到你重启。
- **`/api-check` 会把网络抖动当网络抖动**：单个接口失败会重试一次，再用系统 `curl` 复核一遍；`api.crossref.org` 在 Node 的 fetch 里失败、curl 却正常，这是已知现象，不代表接口挂了。
- **skill 只认一层目录**，`<root>/<name>/SKILL.md`。深一层就发现不了，`validate-skills.mjs` 就是查这个（它还查 kebab-case、`name` 与目录名一致、描述非空且 ≤500 字符、跨根重名——两个上游 skill 的 YAML frontmatter 本来是错的，会被静默丢掉）。
- **只有科研模式看得到这些 skill**。想让标准模式也用，得自己往 `~/.dsh/skills` 里放或者改这个预设。

## 脚本

```bash
node scripts/validate-skills.mjs                      # 发现规则 + 目录开销，有问题退出 1
node scripts/validate-skills.mjs --also ~/.dsh/skills # 跨根重名检查
node scripts/sync-skills.mjs --dry-run                # 只看会做什么
node scripts/sync-skills.mjs --only bib-audit         # 只同步一个
node scripts/sync-skills.mjs --root <dir>             # 装到别处
```

## 许可

MIT（本仓库）。上游 skill 的授权见 `manifest.json` 与各仓库；本包不转分发它们。
